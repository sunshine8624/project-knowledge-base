import { useState, useRef, useEffect, type CSSProperties } from 'react'
import { ArrowDownIcon, ArrowPathIcon, ArrowRightIcon, ArrowUpIcon, BookOpenIcon, CheckIcon, ChevronDownIcon, ClipboardDocumentIcon, Cog6ToothIcon, CommandLineIcon, DocumentMagnifyingGlassIcon, ExclamationTriangleIcon, LightBulbIcon, AssistantIcon, StopIcon, TrashIcon } from './icons'
import { Link } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { RetrievalHit } from '../api/ragApi'
import { useAppStore } from '../store/appStore'
import ModelSelector from './ModelSelector'
import ConfirmDialog from './ConfirmDialog'
import ChatRetrievalSettings from './ChatRetrievalSettings'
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
  const [copyFeedback, setCopyFeedback] = useState<{ index: number; success: boolean } | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [followTail, setFollowTail] = useState(true)
  const [selectedSuggestion, setSelectedSuggestion] = useState('')
  const store = useAppStore()
  const sessions = Array.isArray(store.chatSessions) ? store.chatSessions : []
  const session = sessions.find(item => item.id === (requestedSessionId || store.activeChatId)) || sessions[0]
  const sessionId = session?.id || requestedSessionId || store.activeChatId
  const request = store.chatRequests[sessionId]
  const loading = Boolean(request)
  const actionLabel = loading ? '停止回答' : '发送消息'
  const messages = Array.isArray(session?.messages) ? session.messages : []
  const input = typeof session?.draft === 'string' ? session.draft : ''
  const responsePhase = messages[messages.length - 1]?.status === 'retrieving' ? 'retrieving' : 'generating'
  const setInput = (value: string) => store.setChatDraft(sessionId, value)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const conversationRef = useRef<HTMLDivElement>(null)
  const followTailRef = useRef(true)
  const reducedMotion = useReducedMotion()

  const stopResponse = () => store.stopChatResponse(sessionId)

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
    if (!request) return
    const updateElapsed = () => setElapsed(Math.floor((Date.now() - request.startedAt) / 1000))
    updateElapsed()
    const timer = window.setInterval(updateElapsed, 1000)
    return () => window.clearInterval(timer)
  }, [request])
  useEffect(() => {
    if (!copyFeedback) return
    const timer = window.setTimeout(() => setCopyFeedback(null), 2200)
    return () => window.clearTimeout(timer)
  }, [copyFeedback])

  const handleSend = (questionOverride?: string, retryIndex?: number) => {
    if (!(questionOverride ?? input).trim() || loading) return
    if (questionOverride === undefined) setSelectedSuggestion('')
    followTailRef.current = true
    setFollowTail(true)
    void store.sendChatMessage(sessionId, questionOverride, retryIndex)
  }

  const fillSuggestion = (question: string) => { setSelectedSuggestion(question); setInput(question); inputRef.current?.focus() }
  const copyMessage = async (content: string, index: number) => {
    try {
      await navigator.clipboard.writeText(content)
      setCopyFeedback({ index, success: true })
    } catch {
      setCopyFeedback({ index, success: false })
    }
  }

  return <section className={`workspace-card knowledge-chat-window ${messages.length ? 'has-messages' : ''}`} aria-label="知识库问答">
    <header className="knowledge-chat-session-bar">
      <h1 className="knowledge-chat-session-title"><span className="knowledge-assistant-mark"><AssistantIcon /></span><span className="knowledge-chat-current-title" title={session?.title}>{session?.title || '新对话'}</span></h1>
      <div className="knowledge-chat-tools">
        <Link to="/guide/retrieval" className="knowledge-chat-tool" title="工作原理" aria-label="工作原理"><BookOpenIcon /><span>工作原理</span></Link>
        <ChatRetrievalSettings />
        {messages.length > 0 && <button type="button" className="knowledge-icon-button" disabled={loading} aria-label="清空当前对话消息" title="清空当前对话消息" onClick={() => setConfirmClear(true)}><TrashIcon /></button>}
      </div>
    </header>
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
          const copied = copyFeedback?.index === index && copyFeedback.success
          const copyLabel = message.role === 'user' ? '复制提问' : '复制回答'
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
            {message.retrieval && message.retrieval.length > 0 && <details className="knowledge-retrieval-details"><summary><DocumentMagnifyingGlassIcon /><span>检索依据</span><small>{message.retrieval.length} 个片段{message.useRerank ? ' · 已启用相关内容优先' : ''}</small><ChevronDownIcon /></summary><div className="knowledge-retrieval-body"><RetrievalScores hits={message.retrieval} messageIndex={index} /><p className="knowledge-retrieval-description">以下为本次召回的原文片段。相似度用于排序，不代表答案正确率。{message.useRerank ? '有模型评分的片段已按与问题的相关程度重新排序。' : ''}</p>{message.retrieval.map((hit, hitIndex) => <details className="knowledge-retrieval-hit" id={`chat-evidence-${index}-${hitIndex}`} key={hitIndex}><summary><span>片段 {String(hitIndex + 1).padStart(2, '0')}</span><div><small>余弦相似度 {hit.score.toFixed(4)}</small>{hit.rerank_score != null && <small>相关性评分 {hit.rerank_score.toFixed(1)}</small>}<ChevronDownIcon /></div></summary><p>{hit.content}</p></details>)}{message.prompt && <details className="knowledge-prompt"><summary><CommandLineIcon />查看本次生成提示词<ChevronDownIcon /></summary><pre>{message.prompt}</pre></details>}</div></details>}
            {answer && <button type="button" className={`knowledge-icon-button knowledge-message-copy${copied ? ' is-copied' : ''}`} aria-label={copyLabel} title={copied ? '已复制' : copyLabel} onClick={() => copyMessage(answer, index)}>
              {copied ? <CheckIcon /> : <ClipboardDocumentIcon />}
            </button>}
          </article>
        })}<div ref={messagesEndRef} /></div>}
    </div>
    <div className="knowledge-chat-compose-area">
      {!followTail && messages.length > 0 && <button type="button" className="knowledge-jump-latest" onClick={() => { followTailRef.current = true; setFollowTail(true); const element = conversationRef.current; if (element) element.scrollTo({ top: element.scrollHeight, behavior: reducedMotion ? 'auto' : 'smooth' }) }}><ArrowDownIcon />回到最新消息</button>}
      <div className={`knowledge-chat-composer ${loading ? 'is-busy' : ''} ${input.trim() ? 'has-input' : ''}`}><textarea ref={inputRef} rows={2} value={input} onChange={event => { setInput(event.target.value); setSelectedSuggestion('') }} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void handleSend() } }} placeholder="关于你的资料，你想了解什么？" aria-label="输入问题" aria-describedby="knowledge-chat-input-help" /><div className="knowledge-composer-bottom"><span className="knowledge-composer-context" title="基于已上传资料回答"><BookOpenIcon /><span>基于已上传资料回答</span></span><div className="knowledge-composer-actions"><ModelSelector sessionId={sessionId} disabled={loading} />
        <button type="button" className="knowledge-send-button" aria-label={actionLabel} title={actionLabel} disabled={!loading && !input.trim()} onClick={loading ? stopResponse : () => handleSend()}>
          {loading ? <StopIcon fill="currentColor" stroke="none" /> : <ArrowUpIcon />}
        </button>
      </div></div></div>
      <div className="knowledge-chat-footnote"><span>记录仅保存在当前浏览器，每次提问独立检索；历史消息暂不作为模型上下文。</span><span id="knowledge-chat-input-help" className="knowledge-chat-shortcut">Enter 发送 · Shift + Enter 换行</span></div>
      <p className={copyFeedback && !copyFeedback.success ? 'knowledge-copy-error' : 'sr-only'} role="status">{copyFeedback && (copyFeedback.success ? '已复制到剪贴板' : '复制未成功，请选中消息文本后手动复制。')}</p>
    </div>
    {confirmClear && <ConfirmDialog destructive title="清空对话消息？"
      description={<>将永久清空「<strong>{session?.title || '新对话'}</strong>」中的所有消息。其他对话会保留。</>}
      confirmLabel="清空消息" onCancel={() => setConfirmClear(false)}
      onConfirm={() => { store.clearChatMessages(sessionId); setConfirmClear(false) }} />}
  </section>
}
