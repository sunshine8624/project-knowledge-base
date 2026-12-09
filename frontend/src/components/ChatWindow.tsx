import { useState, useRef, useEffect, type CSSProperties } from 'react'
import { ArrowDownIcon, ArrowPathIcon, ArrowRightIcon, ArrowUpIcon, BookOpenIcon, CheckIcon, ChevronDownIcon, ClipboardDocumentIcon, Cog6ToothIcon, CommandLineIcon, DocumentMagnifyingGlassIcon, ExclamationTriangleIcon, LightBulbIcon, AssistantIcon, StopIcon, TrashIcon } from './icons'
import { Link } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { queryKnowledgeStream, type RetrievalHit } from '../api/ragApi'
import { useAppStore } from '../store/appStore'
import ModelSelector from './ModelSelector'
import { useReducedMotion } from '../hooks/useMotionPlayback'
import '../styles/chat-interactions.css'

const suggestions = [
  { icon: BookOpenIcon, title: '快速理解资料', detail: '梳理核心内容与关键结论', question: '请根据已上传的资料，概括主要内容，并列出最重要的结论。' },
  { icon: DocumentMagnifyingGlassIcon, title: '查找具体规则', detail: '从文档里寻找问题的依据', question: '请帮我查找资料中关于退款的规则，说明适用条件和处理流程。' },
  { icon: LightBulbIcon, title: '拆解操作流程', detail: '把复杂说明整理成可执行步骤', question: '请根据资料整理一份操作步骤清单，并说明每个步骤需要注意的事项。' },
]

function failureInfo(error: string) {
  if (/embedding|向量模型|向量接口/i.test(error) && /not available|模型不可用|not found|does not exist|无权限|不支持/i.test(error)) return {
    title: '向量模型暂不可用',
    description: '检索资料需要独立的 Embedding 模型。请检查 API 地址与密钥分组是否支持接口返回的模型；更换回答模型不会改变检索使用的向量模型。',
  }
  if (/401|403|api.?key|密钥|权限|authentication/i.test(error)) return { title: '模型接口验证未通过', description: '请检查当前服务商的 API 地址、密钥及模型访问权限，保存后重新提问。' }
  if (/timeout|超时|network|fetch|连接|Failed to fetch/i.test(error)) return { title: '连接暂时中断', description: '请检查服务或网络状态。已生成的内容会保留，可以重新提问。' }
  return { title: '这次请求未能完成', description: '已保留你的问题。可以重试，或查看接口返回详情后调整配置。' }
}

function RequestActivity({ phase, seconds, count, characters }: { phase: 'retrieving' | 'generating'; seconds: number; count?: number; characters: number }) {
  return <div className="knowledge-request-activity" role="status" aria-label={phase === 'retrieving' ? '正在连接并检索资料' : '已收到检索结果，正在生成回答'}>
    <div className="knowledge-request-steps"><span className={phase === 'retrieving' ? 'is-active' : 'is-complete'}><i />连接与检索</span><b aria-hidden="true" /><span className={phase === 'generating' ? 'is-active' : ''}><i />流式生成</span></div>
    <small aria-hidden="true">{phase === 'generating' && count !== undefined ? `${count} 个片段 · ` : ''}{characters > 0 ? `已接收 ${characters} 字 · ` : ''}{seconds} 秒</small>
  </div>
}

function RetrievalScores({ hits, messageIndex }: { hits: RetrievalHit[]; messageIndex: number }) {
  const reduced = useReducedMotion()
  return <div className="knowledge-evidence-chart" aria-label="召回片段的余弦相似度"><div className="knowledge-evidence-chart-title"><span>召回相似度</span><small>点击条形定位原文</small></div>{hits.map((hit, index) => <button type="button" key={index} aria-label={`查看片段 ${index + 1}，余弦相似度 ${hit.score.toFixed(4)}`} onClick={() => {
    const target = document.getElementById(`chat-evidence-${messageIndex}-${index}`) as HTMLDetailsElement | null
    if (target) { target.open = true; target.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' }); target.querySelector('summary')?.focus() }
  }}><span>片段 {String(index + 1).padStart(2, '0')}</span><span className="knowledge-evidence-track"><i style={{ '--evidence-ratio': Math.max(0, Math.min(1, hit.score)), '--evidence-delay': `${index * 65}ms` } as CSSProperties} /></span><strong>{hit.score.toFixed(4)}</strong></button>)}</div>
}

export default function ChatWindow({ sessionId: requestedSessionId }: { sessionId?: string }) {
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState<number | null>(null)
  const [copyError, setCopyError] = useState('')
  const [responsePhase, setResponsePhase] = useState<'retrieving' | 'generating'>('retrieving')
  const [elapsed, setElapsed] = useState(0)
  const [followTail, setFollowTail] = useState(true)
  const [selectedSuggestion, setSelectedSuggestion] = useState('')
  const store = useAppStore()
  const sessions = Array.isArray(store.chatSessions) ? store.chatSessions : []
  const session = sessions.find(item => item.id === (requestedSessionId || store.activeChatId)) || sessions[0]
  const sessionId = session?.id || requestedSessionId || store.activeChatId
  const messages = Array.isArray(session?.messages) ? session.messages : []
  const input = typeof session?.draft === 'string' ? session.draft : ''
  const setInput = (value: string) => store.setChatDraft(sessionId, value)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const conversationRef = useRef<HTMLDivElement>(null)
  const followTailRef = useRef(true)
  const abortRef = useRef<AbortController | null>(null)
  const busyRef = useRef(false)
  const mountedRef = useRef(true)
  const reducedMotion = useReducedMotion()

  const stopResponse = () => {
    const controller = abortRef.current
    if (!controller || controller.signal.aborted) return
    controller.abort()
    const state = useAppStore.getState()
    const currentSession = state.chatSessions.find(item => item.id === sessionId)
    const currentMessages = Array.isArray(currentSession?.messages) ? currentSession.messages : []
    const last = currentMessages[currentMessages.length - 1]
    if (last && ['retrieving', 'generating'].includes(last.status ?? '')) state.updateLastMessage(sessionId, { status: 'stopped' })
  }

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false; stopResponse() }
  }, [sessionId])
  useEffect(() => {
    if (!messages.length || !followTailRef.current) return
    const frame = requestAnimationFrame(() => {
      const conversation = conversationRef.current
      if (conversation) conversation.scrollTo({ top: conversation.scrollHeight, behavior: loading || reducedMotion ? 'auto' : 'smooth' })
    })
    return () => cancelAnimationFrame(frame)
  }, [messages, loading, reducedMotion])
  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${Math.min(190, Math.max(64, input.scrollHeight))}px`
  }, [input])
  useEffect(() => {
    if (!loading) return
    const started = Date.now()
    setElapsed(0)
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [loading])
  useEffect(() => {
    if (copied === null && !copyError) return
    const timer = window.setTimeout(() => { setCopied(null); setCopyError('') }, 2200)
    return () => window.clearTimeout(timer)
  }, [copied, copyError])

  const handleSend = async (questionOverride?: string, retryIndex?: number) => {
    const question = (questionOverride ?? input).trim()
    if (!question || busyRef.current) return
    const current = useAppStore.getState()
    const currentSession = current.chatSessions.find(item => item.id === sessionId)
    if (!currentSession) return
    const currentMessages = Array.isArray(currentSession.messages) ? currentSession.messages : []
    busyRef.current = true
    const controller = new AbortController()
    abortRef.current = controller
    if (retryIndex === currentMessages.length - 1 && currentMessages[retryIndex]?.role === 'assistant') {
      current.updateLastMessage(sessionId, { content: '', status: 'retrieving', error: undefined, retrieval: undefined, contexts: undefined, prompt: undefined, useRerank: undefined })
    } else current.setChatMessages(sessionId, [...currentMessages, { role: 'user', content: question }, { role: 'assistant', content: '', status: 'retrieving' }])
    if (questionOverride === undefined) { setInput(''); setSelectedSuggestion('') }
    followTailRef.current = true
    setFollowTail(true)
    setResponsePhase('retrieving')
    setLoading(true)
    try {
      await queryKnowledgeStream(question, {
        chat_model_provider: currentSession.chatModel?.provider,
        chat_model: currentSession.chatModel?.model,
        top_k: current.topK,
        use_rerank: current.useRerank,
      }, {
        onMetadata: data => {
          if (!controller.signal.aborted) {
            if (data.status !== 'empty_knowledge_base') setResponsePhase('generating')
            useAppStore.getState().updateLastMessage(sessionId, { status: data.status === 'empty_knowledge_base' ? 'empty' : 'generating', retrieval: data.retrieval, contexts: data.contexts, useRerank: data.use_rerank, prompt: data.prompt })
          }
        },
        onDelta: content => { if (!controller.signal.aborted) { setResponsePhase('generating'); useAppStore.getState().appendToLastMessage(sessionId, content) } },
        onDone: () => {
          if (controller.signal.aborted) return
          const state = useAppStore.getState()
          const chat = state.chatSessions.find(item => item.id === sessionId)
          const chatMessages = Array.isArray(chat?.messages) ? chat.messages : []
          const last = chatMessages[chatMessages.length - 1]
          if (last?.status === 'empty') return
          const answer = last?.content.trim()
          state.updateLastMessage(sessionId, answer ? { status: 'completed' } : { status: 'error', error: '模型接口结束了响应，但没有返回回答内容。请重新提问或检查模型配置。' })
        },
        onError: error => { if (!controller.signal.aborted) useAppStore.getState().updateLastMessage(sessionId, { status: 'error', error: error.message }) },
      }, controller.signal)
    } catch (error) {
      if (!controller.signal.aborted) useAppStore.getState().updateLastMessage(sessionId, { status: 'error', error: error instanceof Error ? error.message : '请求发生错误，请重试。' })
    } finally {
      busyRef.current = false
      abortRef.current = null
      if (mountedRef.current) setLoading(false)
    }
  }

  const fillSuggestion = (question: string) => { setSelectedSuggestion(question); setInput(question); inputRef.current?.focus() }
  const copyMessage = async (content: string, index: number) => {
    try { await navigator.clipboard.writeText(content); setCopied(index); setCopyError('') }
    catch { setCopyError('复制未成功，请选择回答文本手动复制。') }
  }

  return <section className={`workspace-card knowledge-chat-window ${messages.length ? 'has-messages' : ''}`} aria-label="知识库问答">
    <div className="knowledge-chat-session-bar"><span className="knowledge-chat-session-title"><span className="knowledge-assistant-mark"><AssistantIcon /></span><span className="knowledge-chat-current-title" title={session?.title}>{session?.title || '新对话'}</span><small>RAG</small></span><div><span className="knowledge-chat-topk">Top K · {store.topK}</span>{messages.length > 0 && <button type="button" className="knowledge-icon-button" disabled={loading} aria-label="清空当前对话消息" title="清空当前对话消息" onClick={() => { if (window.confirm('确定清空当前对话的所有消息？其他历史对话会保留。')) store.clearChatMessages(sessionId) }}><TrashIcon /></button>}</div></div>
    <div ref={conversationRef} className="knowledge-chat-conversation" aria-label="问答记录" onScroll={() => {
      const element = conversationRef.current
      if (!element) return
      const atEnd = element.scrollHeight - element.scrollTop - element.clientHeight < 100
      followTailRef.current = atEnd
      setFollowTail(atEnd)
    }}>
      {messages.length === 0 ? <div className="knowledge-chat-welcome"><div className="knowledge-chat-welcome-mark"><AssistantIcon /></div><span className="workspace-eyebrow">A LITTLE KNOWLEDGE. A BETTER ANSWER.</span><h2>你的资料，<span>现在可以对话。</span></h2><p>从一个问题开始。知识助手会先检索已入库的内容，<br className="knowledge-desktop-break" />再根据相关片段组织回答。</p><div className="knowledge-chat-suggestions">{suggestions.map(({ icon: Icon, title, detail, question }) => <button type="button" key={title} className={selectedSuggestion === question ? 'is-selected' : ''} onClick={() => fillSuggestion(question)}><span><Icon />{selectedSuggestion === question ? <CheckIcon /> : <ArrowRightIcon />}</span><strong>{title}</strong><small>{selectedSuggestion === question ? '已填入输入框，按 Enter 发送' : detail}</small></button>)}</div><div className="knowledge-chat-welcome-note"><BookOpenIcon />还没有准备资料？<Link to="/">上传第一份文档 <ArrowRightIcon /></Link></div></div>
        : <div className="knowledge-message-list">{messages.map((message, index) => {
          const legacyFailure = message.role === 'assistant' && message.content.startsWith('查询失败')
          const interrupted = !loading && ['retrieving', 'generating'].includes(message.status || '')
          const error = message.error || (legacyFailure ? message.content.replace(/^查询失败[：:]?\s*/, '') : interrupted ? '上次请求连接已中断，可重新提问。' : '')
          const failed = message.status === 'error' || Boolean(error)
          const active = loading && index === messages.length - 1 && !failed && message.status !== 'empty'
          const answer = legacyFailure ? '' : message.content
          const failure = failed ? failureInfo(error) : null
          const question = messages.slice(0, index).reverse().find(item => item.role === 'user')?.content
          return <article className={`knowledge-message is-${message.role} ${active ? 'is-streaming' : ''} ${failed ? 'has-error' : ''}`} key={index} aria-label={message.role === 'user' ? '用户提问' : '知识助手回答'}>
            {message.role === 'assistant' && <div className="knowledge-message-identity"><span className="knowledge-assistant-mark"><AssistantIcon /></span><span>知识助手</span><small>{failed ? '请求未完成' : message.status === 'empty' ? '请先准备资料' : active ? responsePhase === 'retrieving' ? '正在检索' : '正在生成' : message.status === 'stopped' ? '已停止' : '基于资料生成'}</small></div>}
            <div className="knowledge-message-body">{message.role === 'user' ? <p>{message.content}</p> : <>
              {answer && <div className={`knowledge-answer-markdown ${active ? 'is-streaming' : ''}`}><ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> }}>{answer}</ReactMarkdown>{active && <span className="knowledge-stream-cursor" aria-hidden="true" />}</div>}
              {active && <RequestActivity phase={responsePhase} seconds={elapsed} count={message.retrieval?.length} characters={answer.length} />}
              {failure && <div className="knowledge-chat-failure" role="alert"><div className="knowledge-chat-failure-title"><ExclamationTriangleIcon /><strong>{failure.title}</strong></div><p>{failure.description}</p>{answer && <p className="knowledge-partial-answer-note">以上为中断前生成的部分内容。</p>}<div className="knowledge-chat-failure-actions">{question && <button type="button" disabled={loading} onClick={() => void handleSend(question, index)}><ArrowPathIcon />重新提问</button>}<Link to="/settings"><Cog6ToothIcon />检查 API 配置<ArrowRightIcon /></Link></div><details><summary>接口返回详情<ChevronDownIcon /></summary><pre>{error || '接口未返回错误详情。'}</pre></details></div>}
              {!answer && !active && !failed && <p className="workspace-muted">{message.status === 'stopped' ? '本次回答已停止。' : '本次回答未生成内容，可重新提问。'}</p>}
              {message.status === 'stopped' && answer && <p className="knowledge-stopped-note"><StopIcon />已停止，以上为已生成内容。</p>}
              {message.status === 'empty' && <Link to="/" className="knowledge-empty-answer-action"><BookOpenIcon />上传知识文档<ArrowRightIcon /></Link>}
            </>}</div>
            {message.retrieval && message.retrieval.length > 0 && <details className="knowledge-retrieval-details"><summary><DocumentMagnifyingGlassIcon /><span>检索依据</span><small>{message.retrieval.length} 个片段{message.useRerank ? ' · 已请求重排' : ''}</small><ChevronDownIcon /></summary><div className="knowledge-retrieval-body"><RetrievalScores hits={message.retrieval} messageIndex={index} /><p className="knowledge-retrieval-description">以下为本次召回的原文片段。相似度用于排序，不代表答案正确率。{message.useRerank ? '重排是否成功，请结合片段中返回的分数判断。' : ''}</p>{message.retrieval.map((hit, hitIndex) => <details className="knowledge-retrieval-hit" id={`chat-evidence-${index}-${hitIndex}`} key={hitIndex}><summary><span>片段 {String(hitIndex + 1).padStart(2, '0')}</span><div><small>余弦相似度 {hit.score.toFixed(4)}</small>{hit.rerank_score != null && <small>重排 {hit.rerank_score.toFixed(1)}</small>}<ChevronDownIcon /></div></summary><p>{hit.content}</p></details>)}{message.prompt && <details className="knowledge-prompt"><summary><CommandLineIcon />查看本次生成提示词<ChevronDownIcon /></summary><pre>{message.prompt}</pre></details>}</div></details>}
            {message.role === 'assistant' && answer && !active && message.status !== 'empty' && <div className="knowledge-message-actions"><button type="button" onClick={() => copyMessage(answer, index)}>{copied === index ? <CheckIcon /> : <ClipboardDocumentIcon />}{copied === index ? '已复制' : '复制回答'}</button></div>}
          </article>
        })}<div ref={messagesEndRef} /></div>}
    </div>
    <div className="knowledge-chat-compose-area">
      {!followTail && messages.length > 0 && <button type="button" className="knowledge-jump-latest" onClick={() => { followTailRef.current = true; setFollowTail(true); const element = conversationRef.current; if (element) element.scrollTo({ top: element.scrollHeight, behavior: reducedMotion ? 'auto' : 'smooth' }) }}><ArrowDownIcon />回到最新消息</button>}
      <div className={`knowledge-chat-composer ${loading ? 'is-busy' : ''} ${input.trim() ? 'has-input' : ''}`}><textarea ref={inputRef} rows={2} value={input} onChange={event => { setInput(event.target.value); setSelectedSuggestion('') }} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void handleSend() } }} placeholder="关于你的资料，你想了解什么？" aria-label="输入问题" aria-describedby="knowledge-chat-input-help" /><div className="knowledge-composer-bottom"><span className="knowledge-composer-context" title="基于已上传资料回答"><BookOpenIcon /><span>基于已上传资料回答</span></span><div className="knowledge-composer-actions"><ModelSelector sessionId={sessionId} disabled={loading} />{loading ? <button type="button" className="knowledge-stop-button" onClick={stopResponse} aria-label="停止回答" title="停止回答"><StopIcon /></button> : <button type="button" className="knowledge-send-button" onClick={() => void handleSend()} disabled={!input.trim()} aria-label="发送消息" title="发送消息"><ArrowUpIcon /></button>}</div></div></div>
      <div className="knowledge-chat-footnote"><span>记录仅保存在当前浏览器，每次提问独立检索；历史消息暂不作为模型上下文。</span><span id="knowledge-chat-input-help" className="knowledge-chat-shortcut">Enter 发送 · Shift + Enter 换行</span></div>
      {copyError && <p className="knowledge-copy-error" role="status">{copyError}</p>}
    </div>
  </section>
}
