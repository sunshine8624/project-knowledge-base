import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { beforeEach, test } from 'node:test'
import ts from 'typescript'

const values = new Map()
globalThis.localStorage = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: key => values.delete(key),
}

// Use the installed TypeScript compiler so these tests also run on Node 18/20.
const source = readFileSync(new URL('../src/store/appStore.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
})
const compiled = { exports: {} }
new Function('module', 'exports', 'require', outputText)(compiled, compiled.exports, createRequire(import.meta.url))
const store = compiled.exports.useAppStore
const initial = store.getState()
const session = id => store.getState().chatSessions.find(item => item.id === id)
const exchange = question => [
  { role: 'user', content: question },
  { role: 'assistant', content: '已找到相关资料。', status: 'completed' },
]

beforeEach(() => {
  store.setState(initial, true)
  values.clear()
})

test('new chats keep existing messages and each chat restores its own draft', () => {
  const first = store.getState().activeChatId
  store.getState().setChatMessages(first, exchange('如何重置密码？'))
  store.getState().setChatDraft(first, '还有哪些验证方式？')
  const second = store.getState().createChat()
  assert.notEqual(second, first)
  assert.equal(store.getState().activeChatId, second)
  assert.deepEqual(session(second).messages, [])
  assert.equal(session(second).draft, '')
  store.getState().setChatDraft(second, '退款流程是什么？')
  store.getState().selectChat(first)
  assert.equal(store.getState().activeChatId, first)
  assert.equal(session(first).messages[0].content, '如何重置密码？')
  assert.equal(session(first).draft, '还有哪些验证方式？')
  assert.equal(session(second).draft, '退款流程是什么？')
})

test('titles use the first question and normalize whitespace', () => {
  const id = store.getState().activeChatId
  store.getState().setChatMessages(id, exchange('  如何\n  重置密码？  '))
  assert.equal(session(id).title, '如何 重置密码？')
  store.getState().setChatMessages(id, [...session(id).messages, ...exchange('第二个问题')])
  assert.equal(session(id).title, '如何 重置密码？')
})

test('stream updates target their original chat after the selection changes', () => {
  const first = store.getState().activeChatId
  store.getState().setChatMessages(first, [{ role: 'user', content: '问题 A' }, { role: 'assistant', content: '', status: 'retrieving' }])
  const second = store.getState().createChat()
  store.getState().setChatMessages(second, exchange('问题 B'))
  store.getState().updateLastMessage(first, { status: 'generating', retrieval: [{ content: '资料 A', score: 0.9, rerank_score: null }] })
  store.getState().appendToLastMessage(first, '回答 A')
  store.getState().updateLastMessage(first, { status: 'stopped' })
  assert.equal(session(first).messages[1].content, '回答 A')
  assert.equal(session(first).messages[1].status, 'stopped')
  assert.equal(session(first).messages[1].retrieval[0].content, '资料 A')
  assert.deepEqual(session(second).messages, exchange('问题 B'))
  assert.equal(store.getState().activeChatId, second)
})

test('deleting an inactive chat preserves the current chat and survives a reload', async () => {
  const first = store.getState().activeChatId
  store.getState().setChatMessages(first, exchange('旧问题'))
  const second = store.getState().createChat()
  store.getState().setChatMessages(second, exchange('当前问题'))
  store.getState().deleteChat(first)
  assert.equal(session(first), undefined)
  assert.equal(store.getState().activeChatId, second)
  await store.persist.rehydrate()
  assert.equal(session(first), undefined)
  assert.deepEqual(session(second).messages, exchange('当前问题'))
  assert.equal(store.getState().activeChatId, second)
})

test('deleting the active chat selects the most recently updated remaining chat', () => {
  const first = store.getState().activeChatId
  const second = store.getState().createChat()
  const third = store.getState().createChat()
  store.setState({ chatSessions: store.getState().chatSessions.map(item => ({ ...item, updatedAt: item.id === first ? 200 : 100 })) })
  store.getState().deleteChat(third)
  assert.equal(store.getState().activeChatId, first)
  assert.equal(session(third), undefined)
  assert.ok(session(second))
})

test('deleting the last chat creates a blank chat and late callbacks cannot restore deleted messages', () => {
  const deleted = store.getState().activeChatId
  store.getState().setChatMessages(deleted, exchange('将要删除的问题'))
  store.getState().deleteChat(deleted)
  const replacement = store.getState().activeChatId
  assert.notEqual(replacement, deleted)
  assert.equal(store.getState().chatSessions.length, 1)
  store.getState().appendToLastMessage(deleted, '迟到的流式内容')
  store.getState().updateLastMessage(deleted, { status: 'completed' })
  store.getState().setChatMessages(deleted, exchange('迟到的消息'))
  assert.equal(session(deleted), undefined)
  assert.deepEqual(session(replacement).messages, [])
})

test('clearing messages affects only the requested chat', () => {
  const first = store.getState().activeChatId
  store.getState().setChatMessages(first, exchange('问题 A'))
  const second = store.getState().createChat()
  store.getState().setChatMessages(second, exchange('问题 B'))
  store.getState().clearChatMessages(first)
  assert.deepEqual(session(first).messages, [])
  assert.equal(session(first).title, '新对话')
  assert.deepEqual(session(second).messages, exchange('问题 B'))
  assert.equal(store.getState().activeChatId, second)
})

test('legacy browser history migrates to a chat without losing answers or retrieval evidence', async () => {
  const messages = exchange('原来的问题')
  messages[1].retrieval = [{ content: '原始依据', score: 0.8, rerank_score: null }]
  values.set('rag-knowledgebase-store', JSON.stringify({ state: { chatMessages: messages }, version: 0 }))
  await store.persist.rehydrate()
  assert.equal(store.getState().chatSessions.length, 1)
  const restored = session(store.getState().activeChatId)
  assert.equal(restored.title, '原来的问题')
  assert.deepEqual(restored.messages, messages)
  assert.equal(JSON.parse(values.get('rag-knowledgebase-store')).version, 1)
})

test('reload restores selected chat and drafts, and marks interrupted streams as stopped', async () => {
  const first = store.getState().activeChatId
  store.getState().setChatMessages(first, exchange('问题 A'))
  const second = store.getState().createChat()
  store.getState().setChatMessages(second, [{ role: 'user', content: '问题 B' }, { role: 'assistant', content: '已生成一部分', status: 'generating' }])
  store.getState().setChatDraft(first, '尚未发送的问题')
  await store.persist.rehydrate()
  assert.equal(store.getState().activeChatId, second)
  assert.equal(session(first).draft, '尚未发送的问题')
  assert.equal(session(second).messages[1].content, '已生成一部分')
  assert.equal(session(second).messages[1].status, 'stopped')
})

test('invalid selection and deleted IDs do not change the current chat', () => {
  const id = store.getState().activeChatId
  store.getState().selectChat('missing')
  store.getState().deleteChat('missing')
  assert.equal(store.getState().activeChatId, id)
  assert.equal(store.getState().chatSessions.length, 1)
})

test('new chats follow API defaults while a manual answer model belongs to its own chat', async () => {
  const first = store.getState().activeChatId
  assert.equal(session(first).chatModel, undefined)
  store.getState().setChatModel(first, { provider: 'bailian', model: 'chosen-answer' })
  const second = store.getState().createChat()
  assert.equal(session(second).chatModel, undefined)
  store.getState().selectChat(first)
  await store.persist.rehydrate()
  assert.deepEqual(session(first).chatModel, { provider: 'bailian', model: 'chosen-answer' })
  assert.equal(session(second).chatModel, undefined)
})

test('choosing the API default again clears the manual answer model override', () => {
  const id = store.getState().activeChatId
  store.getState().setChatModel(id, { provider: 'openai', model: 'temporary-answer' })
  store.getState().setChatModel(id, undefined)
  assert.equal(session(id).chatModel, undefined)
})
