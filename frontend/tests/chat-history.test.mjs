import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { afterEach, beforeEach, test } from 'node:test'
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
const require = createRequire(import.meta.url)
const requests = []
const queryKnowledgeStream = (question, options, callbacks, signal) => new Promise((resolve, reject) => {
  requests.push({ question, options, callbacks, signal, resolve, reject })
})
new Function('module', 'exports', 'require', outputText)(compiled, compiled.exports, id => id === '../api/ragApi' ? { queryKnowledgeStream } : require(id))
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
  requests.length = 0
})

afterEach(() => {
  for (const id of Object.keys(store.getState().chatRequests)) store.getState().stopChatResponse(id)
  for (const request of requests) request.resolve()
})

const lastMessage = id => session(id).messages.at(-1)
const metadata = label => ({ retrieval: [{ content: label, score: 0.9, rerank_score: null }], contexts: [label], use_rerank: true, prompt: label })
const complete = (request, content) => {
  request.callbacks.onDelta(content)
  request.callbacks.onDone()
  request.resolve()
}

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

test('switching away from a chat and unsubscribing its view keeps retrieval and generation alive', async () => {
  const first = store.getState().activeChatId
  store.getState().setChatDraft(first, '问题 A')
  const unsubscribe = store.subscribe(() => {})
  const pending = store.getState().sendChatMessage(first)
  const startedAt = store.getState().chatRequests[first].startedAt
  assert.equal(lastMessage(first).status, 'retrieving')
  assert.equal(session(first).draft, '')
  const second = store.getState().createChat()
  store.getState().setChatDraft(second, '独立草稿')
  unsubscribe()

  const [request] = requests
  assert.equal(request.signal.aborted, false)
  request.callbacks.onMetadata(metadata('资料 A'))
  request.callbacks.onDelta('前半段')
  assert.equal(lastMessage(first).status, 'generating')
  assert.equal(lastMessage(first).content, '前半段')
  store.getState().selectChat(first)
  assert.equal(store.getState().chatRequests[first].startedAt, startedAt)
  assert.equal(requests.length, 1)
  assert.equal(session(second).draft, '独立草稿')
  complete(request, '后半段')
  await pending
  assert.equal(lastMessage(first).content, '前半段后半段')
  assert.equal(lastMessage(first).status, 'completed')
  assert.deepEqual(lastMessage(first).retrieval, metadata('资料 A').retrieval)
  assert.equal(store.getState().chatRequests[first], undefined)
})

test('multiple chats stream concurrently with independent models, settings, evidence and completion', async () => {
  const first = store.getState().activeChatId
  store.getState().setChatModel(first, { provider: 'openai', model: 'model-a' })
  store.getState().setTopK(3)
  const pendingA = store.getState().sendChatMessage(first, '问题 A')
  const second = store.getState().createChat()
  store.getState().setChatModel(second, { provider: 'bailian', model: 'model-b' })
  store.getState().setTopK(8)
  store.getState().setUseRerank(false)
  const pendingB = store.getState().sendChatMessage(second, '问题 B')
  const [a, b] = requests
  assert.equal(Object.keys(store.getState().chatRequests).length, 2)
  assert.deepEqual(a.options, { chat_model_provider: 'openai', chat_model: 'model-a', top_k: 3, use_rerank: true })
  assert.deepEqual(b.options, { chat_model_provider: 'bailian', chat_model: 'model-b', top_k: 8, use_rerank: false })
  a.callbacks.onMetadata(metadata('资料 A'))
  b.callbacks.onMetadata(metadata('资料 B'))
  a.callbacks.onDelta('A1')
  b.callbacks.onDelta('B1')
  complete(b, 'B2')
  await pendingB
  assert.equal(lastMessage(second).content, 'B1B2')
  assert.equal(lastMessage(second).status, 'completed')
  assert.ok(store.getState().chatRequests[first])
  assert.equal(store.getState().chatRequests[second], undefined)
  complete(a, 'A2')
  await pendingA
  assert.equal(lastMessage(first).content, 'A1A2')
  assert.equal(lastMessage(first).status, 'completed')
  assert.deepEqual(lastMessage(first).contexts, ['资料 A'])
  assert.deepEqual(lastMessage(second).contexts, ['资料 B'])
  assert.equal(store.getState().activeChatId, second)
})

test('same-chat duplicate sends and invalid questions cannot start another request or consume a draft', async () => {
  const first = store.getState().activeChatId
  await store.getState().sendChatMessage(first, '   ')
  await store.getState().sendChatMessage('missing', '问题')
  assert.equal(requests.length, 0)
  const pending = store.getState().sendChatMessage(first, '问题 A')
  store.getState().setChatDraft(first, '下一条问题')
  await store.getState().sendChatMessage(first)
  store.getState().selectChat(first)
  await store.getState().sendChatMessage(first, '重复问题')
  assert.equal(requests.length, 1)
  assert.equal(session(first).messages.length, 2)
  assert.equal(session(first).draft, '下一条问题')
  complete(requests[0], '回答')
  await pending
})

test('stopping one chat preserves partial text and leaves other chats running; old callbacks cannot affect a new request', async () => {
  const first = store.getState().activeChatId
  const pendingOld = store.getState().sendChatMessage(first, '旧问题')
  const second = store.getState().createChat()
  const pendingB = store.getState().sendChatMessage(second, '问题 B')
  const [old, b] = requests
  old.callbacks.onDelta('已生成内容')
  store.getState().stopChatResponse(first)
  assert.equal(old.signal.aborted, true)
  assert.equal(b.signal.aborted, false)
  assert.equal(lastMessage(first).status, 'stopped')
  assert.equal(lastMessage(first).content, '已生成内容')
  assert.ok(store.getState().chatRequests[second])

  const pendingNew = store.getState().sendChatMessage(first, '新问题')
  const current = store.getState().chatRequests[first]
  old.callbacks.onMetadata(metadata('过期依据'))
  old.callbacks.onDelta('不该出现的内容')
  old.callbacks.onError(new Error('过期错误'))
  old.callbacks.onDone()
  old.resolve()
  await pendingOld
  assert.equal(store.getState().chatRequests[first], current)
  assert.deepEqual(lastMessage(first), { role: 'assistant', content: '', status: 'retrieving' })
  complete(requests[2], '新回答')
  complete(b, '回答 B')
  await Promise.all([pendingNew, pendingB])
  assert.equal(lastMessage(first).content, '新回答')
  assert.equal(lastMessage(second).content, '回答 B')
})

test('deleting a running background chat cancels only its request and ignores late stream events', async () => {
  const first = store.getState().activeChatId
  const pendingA = store.getState().sendChatMessage(first, '问题 A')
  const second = store.getState().createChat()
  const pendingB = store.getState().sendChatMessage(second, '问题 B')
  const [a, b] = requests
  store.getState().deleteChat(first)
  assert.equal(a.signal.aborted, true)
  assert.equal(b.signal.aborted, false)
  assert.equal(store.getState().chatRequests[first], undefined)
  a.callbacks.onMetadata(metadata('过期资料'))
  complete(a, '删除后的内容')
  await pendingA
  assert.equal(session(first), undefined)
  assert.equal(store.getState().activeChatId, second)
  assert.equal(lastMessage(second).content, '')
  complete(b, '回答 B')
  await pendingB
})

test('clearing a running chat cancels it and late cleanup cannot unlock its next request', async () => {
  const id = store.getState().activeChatId
  const pendingOld = store.getState().sendChatMessage(id, '旧问题')
  const [old] = requests
  old.callbacks.onDelta('旧内容')
  store.getState().clearChatMessages(id)
  assert.equal(old.signal.aborted, true)
  assert.deepEqual(session(id).messages, [])
  const pendingNew = store.getState().sendChatMessage(id, '新问题')
  complete(old, '迟到的旧内容')
  await pendingOld
  assert.ok(store.getState().chatRequests[id])
  assert.equal(session(id).messages.length, 2)
  assert.equal(lastMessage(id).content, '')
  complete(requests[1], '新内容')
  await pendingNew
  assert.equal(lastMessage(id).content, '新内容')
})

test('background failure preserves partial text and retry replaces only the failed answer', async () => {
  const first = store.getState().activeChatId
  const pendingA = store.getState().sendChatMessage(first, '问题 A')
  const second = store.getState().createChat()
  const pendingB = store.getState().sendChatMessage(second, '问题 B')
  const [a, b] = requests
  a.callbacks.onMetadata(metadata('旧依据'))
  a.callbacks.onDelta('部分回答')
  a.callbacks.onError(new Error('连接超时'))
  a.resolve()
  await pendingA
  assert.equal(lastMessage(first).status, 'error')
  assert.equal(lastMessage(first).content, '部分回答')
  assert.equal(lastMessage(first).error, '连接超时')
  assert.equal(store.getState().chatRequests[first], undefined)
  assert.ok(store.getState().chatRequests[second])
  store.getState().setChatDraft(first, '尚未发送的草稿')
  const retry = store.getState().sendChatMessage(first, '问题 A', 1)
  assert.equal(session(first).messages.length, 2)
  assert.equal(session(first).draft, '尚未发送的草稿')
  assert.deepEqual(lastMessage(first), { role: 'assistant', content: '', status: 'retrieving' })
  complete(requests[2], '重试后的回答')
  complete(b, '回答 B')
  await Promise.all([retry, pendingB])
})

test('empty knowledge, empty completion and thrown stream failures all release their chat request', async () => {
  const id = store.getState().activeChatId
  const empty = store.getState().sendChatMessage(id, '空库问题')
  requests[0].callbacks.onMetadata({ ...metadata(''), status: 'empty_knowledge_base', retrieval: [], contexts: [] })
  complete(requests[0], '请先上传文档')
  await empty
  assert.equal(lastMessage(id).status, 'empty')
  assert.equal(store.getState().chatRequests[id], undefined)

  const noAnswer = store.getState().sendChatMessage(id, '没有回答的问题')
  complete(requests[1], ' ')
  await noAnswer
  assert.equal(lastMessage(id).status, 'error')
  assert.match(lastMessage(id).error, /没有返回回答内容/)
  assert.equal(store.getState().chatRequests[id], undefined)

  const failure = store.getState().sendChatMessage(id, '异常问题')
  requests[2].reject(new Error('服务不可用'))
  await failure
  assert.equal(lastMessage(id).status, 'error')
  assert.equal(lastMessage(id).error, '服务不可用')
  assert.equal(store.getState().chatRequests[id], undefined)
})

test('a stream that exits without a terminal event cannot leave its chat busy', async () => {
  const id = store.getState().activeChatId
  const pending = store.getState().sendChatMessage(id, '问题')
  requests[0].callbacks.onDelta('部分内容')
  requests[0].resolve()
  await pending
  assert.equal(lastMessage(id).status, 'error')
  assert.match(lastMessage(id).error, /提前结束/)
  assert.equal(lastMessage(id).content, '部分内容')
  assert.equal(store.getState().chatRequests[id], undefined)
})

test('only chat history is persisted, and a reload keeps partial answers without restoring live requests', async () => {
  const id = store.getState().activeChatId
  const pending = store.getState().sendChatMessage(id, '问题')
  requests[0].callbacks.onDelta('部分内容')
  const saved = JSON.parse(values.get('rag-knowledgebase-store'))
  assert.equal(saved.state.chatRequests, undefined)
  assert.deepEqual(Object.keys(saved.state).sort(), ['activeChatId', 'chatSessions'])
  store.getState().stopChatResponse(id)
  requests[0].resolve()
  await pending
  values.set('rag-knowledgebase-store', JSON.stringify(saved))
  await store.persist.rehydrate()
  assert.equal(lastMessage(id).content, '部分内容')
  assert.equal(lastMessage(id).status, 'stopped')
  assert.deepEqual(store.getState().chatRequests, {})
})
