import { useState, useRef, useEffect } from 'react'
import { ArrowRightIcon, ArrowUpIcon, BookOpenIcon, CheckIcon, ChevronDownIcon, ClipboardDocumentIcon, CommandLineIcon, DocumentMagnifyingGlassIcon, LightBulbIcon, SparklesIcon, StopIcon, TrashIcon } from '@heroicons/react/24/outline'
import { Link } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { queryKnowledgeStream } from '../api/ragApi'
import { useAppStore } from '../store/appStore'
import ModelSelector from './ModelSelector'

const suggestions = [
  { icon: BookOpenIcon, title: '快速理解资料', detail: '梳理核心内容与关键结论', question: '请根据已上传的资料，概括主要内容，并列出最重要的结论。' },
  { icon: DocumentMagnifyingGlassIcon, title: '查找具体规则', detail: '从文档里寻找问题的依据', question: '请帮我查找资料中关于退款的规则，说明适用条件和处理流程。' },
  { icon: LightBulbIcon, title: '拆解操作流程', detail: '把复杂说明整理成可执行步骤', question: '请根据资料整理一份操作步骤清单，并说明每个步骤需要注意的事项。' },
]

export default function ChatWindow() {
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState<number | null>(null)
  const [copyError, setCopyError] = useState('')
  const store = useAppStore()
  const messages = store.chatMessages
  const selectedModel = store.chatModels[store.modelProvider]
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const busyRef = useRef(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false; abortRef.current?.abort() }
  }, [])
  useEffect(() => {
    if (messages.length) messagesEndRef.current?.scrollIntoView({ behavior: loading ? 'auto' : 'smooth', block: 'nearest' })
  }, [messages, loading])
  useEffect(() => {
    if (copied === null && !copyError) return
    const timer = window.setTimeout(() => { setCopied(null); setCopyError('') }, 2200)
    return () => window.clearTimeout(timer)
  }, [copied, copyError])

  const handleSend = async () => {
    const question = input.trim()
    if (!question || busyRef.current) return
    busyRef.current = true
    const controller = new AbortController()
    abortRef.current = controller
    const current = useAppStore.getState()
    current.setChatMessages([...current.chatMessages, { role: 'user', content: question }, { role: 'assistant', content: '' }])
    setInput('')
    setLoading(true)
    try {
      await queryKnowledgeStream(question, {
        model_provider: current.modelProvider,
        chat_model: current.chatModels[current.modelProvider],
        top_k: current.topK,
        use_rerank: current.useRerank,
      }, {
        onMetadata: data => {
          if (!controller.signal.aborted) useAppStore.getState().updateLastMessage({ retrieval: data.retrieval, contexts: data.contexts, useRerank: data.use_rerank, prompt: data.prompt })
        },
        onDelta: content => { if (!controller.signal.aborted) useAppStore.getState().appendToLastMessage(content) },
        onDone: () => {},
        onError: error => { if (!controller.signal.aborted) useAppStore.getState().updateLastMessage({ content: `查询失败：${error.message}` }) },
      }, controller.signal)
      if (controller.signal.aborted) {
        const pendingMessages = useAppStore.getState().chatMessages
        const last = pendingMessages[pendingMessages.length - 1]
        useAppStore.getState().updateLastMessage({ content: last?.content ? `${last.content}\n\n*回答已停止，以上为已生成内容。*` : '本次回答已停止。' })
      }
    } finally {
      busyRef.current = false
      abortRef.current = null
      if (mountedRef.current) setLoading(false)
    }
  }

  const fillSuggestion = (question: string) => { setInput(question); inputRef.current?.focus() }
  const copyMessage = async (content: string, index: number) => {
    try { await navigator.clipboard.writeText(content); setCopied(index); setCopyError('') }
    catch { setCopyError('复制未成功，请选择回答文本手动复制。') }
  }

  return <section className={`workspace-card knowledge-chat-window ${messages.length ? 'has-messages' : ''}`} aria-label="知识库问答">
    <div className="knowledge-chat-session-bar"><span className="knowledge-chat-session-title"><span className="knowledge-assistant-mark"><SparklesIcon /></span>知识助手 <small>RAG</small></span><div><span className="knowledge-chat-topk">Top K · {store.topK}</span>{messages.length > 0 && <button type="button" className="knowledge-icon-button" disabled={loading} aria-label="清空聊天记录" title="清空聊天记录" onClick={() => { if (window.confirm('确定清空当前浏览器中保存的聊天记录？')) store.clearChatMessages() }}><TrashIcon /></button>}</div></div>
    <div className="knowledge-chat-conversation" aria-label="问答记录">
      {messages.length === 0 ? <div className="knowledge-chat-welcome"><div className="knowledge-chat-welcome-mark"><SparklesIcon /></div><span className="workspace-eyebrow">A LITTLE KNOWLEDGE. A BETTER ANSWER.</span><h2>你的资料，<span>现在可以对话。</span></h2><p>从一个问题开始。知识助手会先检索已入库的内容，<br className="knowledge-desktop-break" />再根据相关片段组织回答。</p><div className="knowledge-chat-suggestions">{suggestions.map(({ icon: Icon, title, detail, question }) => <button type="button" key={title} onClick={() => fillSuggestion(question)}><span><Icon /><ArrowRightIcon /></span><strong>{title}</strong><small>{detail}</small></button>)}</div><div className="knowledge-chat-welcome-note"><BookOpenIcon />还没有准备资料？<Link to="/">上传第一份文档 <ArrowRightIcon /></Link></div></div>
        : <div className="knowledge-message-list">{messages.map((message, index) => <div className={`knowledge-message is-${message.role}`} key={index}>
          <div className="knowledge-message-identity">{message.role === 'assistant' ? <span className="knowledge-assistant-mark"><SparklesIcon /></span> : <span className="knowledge-user-mark">你</span>}<span>{message.role === 'assistant' ? '知识助手' : '你的提问'}</span>{message.role === 'assistant' && <small>基于资料生成</small>}</div>
          <div className={`knowledge-message-body ${message.content.startsWith('查询失败') ? 'is-error' : ''}`}>{message.role === 'user' ? <p>{message.content}</p> : message.content ? <div className="knowledge-answer-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> }}>{message.content}</ReactMarkdown></div> : loading && index === messages.length - 1 ? <div className="knowledge-thinking" role="status"><span /><span /><span /><small>正在检索资料并准备回答…</small></div> : <p className="workspace-muted">本次回答未生成内容，可重新提问。</p>}</div>
          {message.retrieval && message.retrieval.length > 0 && <details className="knowledge-retrieval-details"><summary><DocumentMagnifyingGlassIcon /><span>检索依据</span><small>{message.retrieval.length} 个片段{message.useRerank ? ' · 已请求重排' : ''}</small><ChevronDownIcon /></summary><div className="knowledge-retrieval-body"><p className="knowledge-retrieval-description">以下为本次召回的原文片段。相似度用于排序，不代表答案正确率。{message.useRerank ? '重排是否成功，请结合片段中返回的分数判断。' : ''}</p>{message.retrieval.map((hit, hitIndex) => <details className="knowledge-retrieval-hit" key={hitIndex}><summary><span>片段 {String(hitIndex + 1).padStart(2, '0')}</span><div><small>余弦相似度 {hit.score.toFixed(4)}</small>{hit.rerank_score != null && <small>重排 {hit.rerank_score.toFixed(1)}</small>}<ChevronDownIcon /></div></summary><p>{hit.content}</p></details>)}{message.prompt && <details className="knowledge-prompt"><summary><CommandLineIcon />查看本次生成提示词<ChevronDownIcon /></summary><pre>{message.prompt}</pre></details>}</div></details>}
          {message.role === 'assistant' && message.content && !(loading && index === messages.length - 1) && <div className="knowledge-message-actions"><button type="button" onClick={() => copyMessage(message.content, index)}>{copied === index ? <CheckIcon /> : <ClipboardDocumentIcon />}{copied === index ? '已复制' : '复制回答'}</button></div>}
        </div>)}<div ref={messagesEndRef} /></div>}
    </div>
    <div className="knowledge-chat-compose-area">
      <details className="knowledge-chat-model-settings"><summary><span><span className="knowledge-model-dot" />{store.modelProvider === 'bailian' ? '百炼' : 'OpenAI / 兼容接口'}<span className="knowledge-model-name">{selectedModel || '选择回答模型'}</span></span><span>模型设置 <ChevronDownIcon /></span></summary><div><ModelSelector usage="chat" disabled={loading} /></div></details>
      <div className={`knowledge-chat-composer ${loading ? 'is-busy' : ''}`}><textarea ref={inputRef} rows={2} value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); handleSend() } }} placeholder="关于你的资料，你想了解什么？" aria-label="输入问题" /><div className="knowledge-composer-bottom"><span><BookOpenIcon />基于已上传资料回答</span>{loading ? <button type="button" className="knowledge-stop-button" onClick={() => abortRef.current?.abort()}><StopIcon />停止回答</button> : <button type="button" className="knowledge-send-button" onClick={handleSend} disabled={!input.trim()} aria-label="发送消息"><span>发送</span><ArrowUpIcon /></button>}</div></div>
      <div className="knowledge-chat-footnote"><span>记录仅保存在当前浏览器，每次提问独立检索；历史消息暂不作为模型上下文。</span><span className="knowledge-chat-shortcut">Enter 发送 · Shift + Enter 换行</span></div>
      {copyError && <p className="knowledge-copy-error" role="status">{copyError}</p>}
    </div>
  </section>
}
