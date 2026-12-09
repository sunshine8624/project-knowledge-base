import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'

globalThis.crypto ??= webcrypto
const source = readFileSync(new URL('../src/api/ragApi.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
})
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const flush = async () => { await Promise.resolve(); await Promise.resolve() }
const options = { chunk_mode: 'sliding', chunk_size: 500, overlap: 100 }
const file = () => new Blob(['文档正文'], { type: 'text/plain' })

function load(api) {
  const compiled = { exports: {} }
  new Function('module', 'exports', 'require', outputText)(compiled, compiled.exports, () => ({ default: { create: () => api } }))
  return compiled.exports.uploadDocument
}

test('processing updates arrive before upload completes and use the same ID without overriding provider', async () => {
  const post = deferred()
  const updates = []
  let submitted, polled, signal
  const upload = load({
    get: async (url, config) => { polled = url; signal = config.signal; return { data: { stage: 'embedding', completed: 20, total: 100 } } },
    post: (_url, form, config) => {
      submitted = form
      config.onUploadProgress({ loaded: 12, total: 12, progress: 1 })
      return post.promise
    },
  })
  const transfers = []
  const request = upload(file(), options, value => transfers.push(value), value => updates.push(value))
  await flush()
  assert.equal(updates[0].completed, 20)
  assert.equal(transfers[0].complete, true)
  assert.equal(polled, `/document/upload-progress/${submitted.get('upload_id')}`)
  assert.equal(submitted.has('model_provider'), false)
  assert.equal(signal.aborted, false)
  post.resolve({ data: { chunk_count: 100 } })
  assert.deepEqual(await request, { chunk_count: 100 })
  assert.equal(signal.aborted, true)
})

test('a pending progress response cannot update the view after the main request finishes', async () => {
  const progress = deferred()
  const updates = []
  let signal
  const upload = load({
    get: (_url, config) => { signal = config.signal; return progress.promise },
    post: async () => ({ data: { chunk_count: 1 } }),
  })
  await upload(file(), options, undefined, value => updates.push(value))
  assert.equal(signal.aborted, true)
  progress.resolve({ data: { stage: 'embedding', completed: 0, total: 1 } })
  await flush()
  assert.deepEqual(updates, [])
})

test('progress failures do not hide the upload error and polling stops on failure', async () => {
  const post = deferred()
  let signal
  const upload = load({
    get: async (_url, config) => { signal = config.signal; throw new Error('progress unavailable') },
    post: () => post.promise,
  })
  const request = upload(file(), options, undefined, () => assert.fail('no progress available'))
  await flush()
  post.reject(new Error('向量接口超时'))
  await assert.rejects(request, /向量接口超时/)
  assert.equal(signal.aborted, true)
})
