import { useState } from 'react'
import { AdjustmentsHorizontalIcon, ArrowUpRightIcon, ChevronDownIcon } from '../components/icons'
import { Link } from 'react-router-dom'
import SettingPanel from '../components/SettingPanel'
import ChatWindow from '../components/ChatWindow'
import ChatHistory from '../components/ChatHistory'
import { useAppStore } from '../store/appStore'
import '../styles/knowledge-workspace.css'
import '../styles/chat-history.css'

export default function ChatPage() {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const activeChatId = useAppStore(state => state.activeChatId)
  return <div className="workspace-page knowledge-chat-page">
    <div className="workspace-page-header"><div><span className="workspace-eyebrow">KNOWLEDGE ASSISTANT</span><h1>从知识中，找到答案。</h1><p>基于已上传的资料提问，查看回答与召回片段，让结论有据可查。</p></div><div className="knowledge-chat-header-actions"><Link to="/guide/retrieval" className="knowledge-text-link">工作原理 <ArrowUpRightIcon /></Link><button type="button" className="workspace-secondary-button" aria-expanded={settingsOpen} aria-controls="chat-retrieval-settings" onClick={() => setSettingsOpen(value => !value)}><AdjustmentsHorizontalIcon />检索设置<ChevronDownIcon className={settingsOpen ? 'is-rotated' : ''} /></button></div></div>
    {settingsOpen && <div id="chat-retrieval-settings" className="workspace-card knowledge-chat-retrieval-settings"><div className="knowledge-inline-heading"><h2>检索参数</h2><p>影响下一次提问的候选片段数量与排序方式。</p></div><SettingPanel usage="chat" /></div>}
    <div className="workspace-card knowledge-chat-layout"><ChatHistory /><ChatWindow key={activeChatId} sessionId={activeChatId} /></div>
  </div>
}
