import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import ts from 'typescript'

const { outputText } = ts.transpileModule(readFileSync(new URL('../src/api/ragApi.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
})
const encoder = new TextEncoder()
const options = { top_k: 5, use_rerank: true }
const metadata = { retrieval: [], contexts: [], use_rerank: true, prompt: '' }
const settle = () => new Promise(resolve => setImmediate(resolve))

function harness(fetch) {
  const timers = new Map()
  let nextId = 0
  let now = 0
  const compiled = { exports: {} }
  const schedule = (callback, delay) => {
    const id = ++nextId
    timers.set(id, { callback, at: now + delay })
    return id
  }
  new Function('module', 'exports', 'require', 'fetch', 'setTimeout', 'clearTimeout', outputText)(
    compiled, compiled.exports, createRequire(import.meta.url), fetch, schedule, id => timers.delete(id),
  )
  const events = []
  const callbacks = {
    onMetadata: data => events.push(['metadata', data]),
    onDelta: text => events.push(['delta', text]),
    onDone: () => events.push(['done']),
    onError: error => events.push(['error', error.message]),
  }
  return {
    events, timers,
    run: signal => compiled.exports.queryKnowledgeStream('问题', options, callbacks, signal),
    advance(milliseconds) {
      const target = now + milliseconds
      while (true) {
        const next = [...timers].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0]
        if (!next) break
        const [id, timer] = next
        now = timer.at
        timers.delete(id)
        timer.callback()
      }
      now = target
    },
  }
}

function openStream() {
  let controller
  let cancelled = false
  const body = new ReadableStream({
    start(value) { controller = value },
    cancel() { cancelled = true },
  })
  return {
    response: new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }),
    send: text => controller.enqueue(encoder.encode(text)),
    close: () => controller.close(),
    get cancelled() { return cancelled },
  }
}

test('fragmented UTF-8 and CRLF events deliver the answer and finish without waiting for EOF', async () => {
  const wire = encoder.encode(`event: metadata\r\ndata: ${JSON.stringify(metadata)}\r\n\r\nevent: delta\r\ndata: {"content":"关羽"}\r\n\r\nevent: done\r\ndata: {}\r\n\r\n`)
  // Split inside event names, delimiters, and Chinese characters, as a real fetch reader can.
  let byteController
  let cancelled = false
  const bytes = new ReadableStream({ start(value) { byteController = value }, cancel() { cancelled = true } })
  const byteApp = harness(async () => new Response(bytes))
  const byteRequest = byteApp.run()
  for (let index = 0; index < wire.length; index += 2) byteController.enqueue(wire.slice(index, index + 2))
  await byteRequest
  assert.deepEqual(byteApp.events, [['metadata', metadata], ['delta', '关羽'], ['done']])
  assert.equal(cancelled, true)
  assert.equal(byteApp.timers.size, 0)
})

test('a stalled response after retrieval fails at 45 seconds and cancels the stream', async () => {
  const stream = openStream()
  const app = harness(async () => stream.response)
  const request = app.run()
  stream.send(`event: metadata\ndata: ${JSON.stringify(metadata)}\n\n`)
  await settle()
  assert.deepEqual(app.events, [['metadata', metadata]])
  app.advance(45_000)
  await request
  assert.match(app.events[1][1], /45 秒.*重新提问/)
  assert.equal(app.events[1][0], 'error')
  assert.equal(stream.cancelled, true)
  assert.equal(app.timers.size, 0)
})

test('a fetch that never resolves still exits at the client timeout', async () => {
  let requestSignal
  const app = harness((_, init) => {
    requestSignal = init.signal
    return new Promise(() => {})
  })
  const request = app.run()
  app.advance(45_000)
  await request
  assert.match(app.events[0][1], /连接超时/)
  assert.equal(requestSignal.aborted, true)
  assert.equal(app.timers.size, 0)
})

test('heartbeats cannot keep an unanswered request alive past 120 seconds', async () => {
  const stream = openStream()
  const app = harness(async () => stream.response)
  const request = app.run()
  await settle()
  for (let index = 0; index < 3; index++) {
    app.advance(30_000)
    stream.send(': heartbeat\n\n')
    await settle()
  }
  app.advance(30_000)
  await request
  assert.deepEqual(app.events.map(event => event[0]), ['error'])
  assert.match(app.events[0][1], /120 秒/)
  assert.equal(stream.cancelled, true)
  assert.equal(app.timers.size, 0)
})

test('an abruptly closed response preserves partial text and reports failure once', async () => {
  const stream = openStream()
  const app = harness(async () => stream.response)
  const request = app.run()
  stream.send('event: delta\ndata: {"content":"部分回答"}\n\n')
  stream.close()
  await request
  assert.deepEqual(app.events.map(event => event[0]), ['delta', 'error'])
  assert.equal(app.events[0][1], '部分回答')
  assert.match(app.events[1][1], /提前结束/)
  assert.equal(app.timers.size, 0)
})

test('a final done event without a trailing newline completes successfully', async () => {
  const app = harness(async () => new Response('event: delta\ndata: {"content":"回答"}\n\nevent: done\ndata: {}'))
  await app.run()
  assert.deepEqual(app.events, [['delta', '回答'], ['done']])
  assert.equal(app.timers.size, 0)
})

test('a streamed model error stops reading and reports the upstream reason', async () => {
  const stream = openStream()
  const app = harness(async () => stream.response)
  const request = app.run()
  stream.send('event: error\ndata: {"detail":"模型不可用"}\n\n')
  await request
  assert.deepEqual(app.events, [['error', '模型不可用']])
  assert.equal(stream.cancelled, true)
  assert.equal(app.timers.size, 0)
})

test('manual stop exits even when fetch ignores abort, without showing a request failure', async () => {
  const app = harness(() => new Promise(() => {}))
  const controller = new AbortController()
  const request = app.run(controller.signal)
  controller.abort()
  await request
  assert.deepEqual(app.events, [])
  assert.equal(app.timers.size, 0)
})
