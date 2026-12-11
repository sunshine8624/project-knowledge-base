import ChatWindow from '../components/ChatWindow'
import ChatHistory from '../components/ChatHistory'
import { useAppStore } from '../store/appStore'
import '../styles/knowledge-workspace.css'
import '../styles/chat-history.css'

export default function ChatPage() {
  const activeChatId = useAppStore(state => state.activeChatId)
  return <div className="workspace-page knowledge-chat-page">
    <div className="workspace-card knowledge-chat-layout"><ChatHistory /><ChatWindow key={activeChatId} sessionId={activeChatId} /></div>
  </div>
}
