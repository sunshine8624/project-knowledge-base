import { useState } from 'react'
import { ChatBubbleLeftRightIcon, ChevronDownIcon, MagnifyingGlassIcon, PlusIcon, TrashIcon } from './icons'
import { useAppStore, type ChatSession } from '../store/appStore'
import ConfirmDialog from './ConfirmDialog'

function groupSessions(sessions: ChatSession[]) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  const week = new Date(today)
  week.setDate(week.getDate() - 6)
  const groups = new Map<string, ChatSession[]>()
  for (const session of [...sessions].sort((a, b) => b.updatedAt - a.updatedAt)) {
    const label = session.updatedAt >= today.getTime() ? '今天' : session.updatedAt >= yesterday.getTime() ? '昨天' : session.updatedAt >= week.getTime() ? '近 7 天' : '更早'
    groups.set(label, [...(groups.get(label) ?? []), session])
  }
  return [...groups]
}

function sessionPreview(session: ChatSession) {
  const last = session.messages[session.messages.length - 1]
  if (last?.status === 'retrieving') return '正在检索资料…'
  if (last?.status === 'generating') return '正在生成回答…'
  if (session.draft.trim()) return `草稿：${session.draft.trim()}`
  if (!last) return '从一个新问题开始'
  if (last.status === 'error') return '请求未完成，可以重新提问'
  if (last.content.trim()) return last.content.replace(/\s+/g, ' ').slice(0, 120)
  return last.status === 'stopped' ? '回答已停止' : '查看对话记录'
}

export default function ChatHistory() {
  const sessions = useAppStore(state => state.chatSessions)
  const activeChatId = useAppStore(state => state.activeChatId)
  const requests = useAppStore(state => state.chatRequests)
  const createChat = useAppStore(state => state.createChat)
  const selectChat = useAppStore(state => state.selectChat)
  const deleteChat = useAppStore(state => state.deleteChat)
  const [search, setSearch] = useState('')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ChatSession | null>(null)
  const query = search.trim().toLocaleLowerCase()
  const matches = sessions.filter(session => !query || session.title.toLocaleLowerCase().includes(query) || session.messages.some(message => message.content.toLocaleLowerCase().includes(query)))
  const groups = groupSessions(matches)

  return <aside className={`knowledge-chat-history ${mobileOpen ? 'is-open' : ''}`} aria-label="历史对话">
    <div className="knowledge-chat-history-heading"><h2><ChatBubbleLeftRightIcon />对话记录 <span>{sessions.length}</span></h2><button type="button" className="knowledge-chat-history-toggle knowledge-icon-button" aria-label={mobileOpen ? '收起历史对话' : '展开历史对话'} aria-expanded={mobileOpen} aria-controls="knowledge-chat-history-list" onClick={() => setMobileOpen(value => !value)}><ChevronDownIcon /></button></div>
    <button type="button" className="knowledge-chat-new-button" onClick={() => { createChat(); setSearch(''); setMobileOpen(false) }}><PlusIcon />新建对话</button>
    <div className="knowledge-chat-history-body" id="knowledge-chat-history-list">
      <label className="knowledge-chat-history-search"><MagnifyingGlassIcon /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="搜索历史对话" aria-label="搜索历史对话" /></label>
      <div className="knowledge-chat-history-scroll">
        {groups.map(([label, items]) => <section className="knowledge-chat-history-group" key={label} aria-label={label}><h3>{label}</h3><ul>{items.map(session => <li key={session.id} className={session.id === activeChatId ? 'is-active' : ''}>
          <button type="button" className="knowledge-chat-history-select" aria-pressed={session.id === activeChatId} aria-label={`切换到对话：${session.title}`} title={session.title} onClick={() => { selectChat(session.id); setMobileOpen(false) }}><strong>{session.title}</strong><span>{sessionPreview(session)}</span><small>{requests[session.id] && <span className="knowledge-chat-history-running">{session.messages[session.messages.length - 1]?.status === 'retrieving' ? '检索中' : '生成中'}</span>}{session.messages.filter(message => message.role === 'user').length} 次提问<span aria-hidden="true">·</span><time dateTime={new Date(session.updatedAt).toISOString()}>{new Date(session.updatedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}</time></small></button>
          <button type="button" className="knowledge-chat-history-delete knowledge-icon-button is-danger" aria-label={`删除对话：${session.title}`} title="删除这条对话" onClick={() => setDeleteTarget(session)}><TrashIcon /></button>
        </li>)}</ul></section>)}
        {matches.length === 0 && <p className="knowledge-chat-history-empty">没有找到相关对话，试试其他关键词。</p>}
      </div>
      <p className="knowledge-chat-history-note">记录保存在当前浏览器<br />切换页面或对话后，回答会继续生成<br />支持多个对话同时进行</p>
    </div>
    {deleteTarget && <ConfirmDialog destructive title="删除对话？"
      description={<>将永久删除「<strong>{deleteTarget.title}</strong>」及其中的所有消息。</>}
      confirmLabel="删除对话" onCancel={() => setDeleteTarget(null)}
      onConfirm={() => { deleteChat(deleteTarget.id); setDeleteTarget(null) }} />}
  </aside>
}
