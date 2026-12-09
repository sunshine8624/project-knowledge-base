import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { RetrievalHit } from '../api/ragApi'

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  status?: 'retrieving' | 'generating' | 'completed' | 'error' | 'stopped' | 'empty'
  error?: string
  contexts?: string[]
  retrieval?: RetrievalHit[]
  useRerank?: boolean
  prompt?: string
}

export interface ChatSession {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: ChatMessage[]
  draft: string
  chatModel?: { provider: string; model: string }
}

function createChatSession(messages: ChatMessage[] = []): ChatSession {
  const now = Date.now()
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `chat-${now}-${Math.random().toString(36).slice(2)}`,
    title: chatTitle(messages),
    createdAt: now,
    updatedAt: now,
    messages,
    draft: '',
  }
}

function chatTitle(messages: ChatMessage[]) {
  const question = messages.find(message => message.role === 'user')?.content.trim().replace(/\s+/g, ' ')
  return question ? Array.from(question).slice(0, 40).join('') : '新对话'
}

type ChatHistory = { chatSessions: ChatSession[]; activeChatId: string }

function restoreChatHistory(persisted: unknown): ChatHistory {
  const saved = (persisted ?? {}) as Partial<ChatHistory> & { chatMessages?: ChatMessage[] }
  const restoreMessages = (messages: ChatMessage[]) => messages
    .filter(message => message && ['user', 'assistant'].includes(message.role) && typeof message.content === 'string')
    .map(message => ['retrieving', 'generating'].includes(message.status ?? '') ? { ...message, status: 'stopped' as const } : message)
  const ids = new Set<string>()
  const chatSessions: ChatSession[] = Array.isArray(saved.chatSessions) ? saved.chatSessions
    .filter(session => {
      if (!session || typeof session.id !== 'string' || !Array.isArray(session.messages) || ids.has(session.id)) return false
      ids.add(session.id)
      return true
    })
    .map(session => {
      const messages = restoreMessages(session.messages)
      return {
        id: session.id,
        title: chatTitle(messages),
        createdAt: Number.isFinite(session.createdAt) ? session.createdAt : Date.now(),
        updatedAt: Number.isFinite(session.updatedAt) ? session.updatedAt : Date.now(),
        messages,
        draft: typeof session.draft === 'string' ? session.draft : '',
        chatModel: session.chatModel && ['openai', 'bailian'].includes(session.chatModel.provider) && typeof session.chatModel.model === 'string' && session.chatModel.model.trim()
          ? session.chatModel : undefined,
      }
    }) : []
  if (!chatSessions.length) chatSessions.push(createChatSession(Array.isArray(saved.chatMessages) ? restoreMessages(saved.chatMessages) : []))
  return { chatSessions, activeChatId: chatSessions.some(session => session.id === saved.activeChatId) ? saved.activeChatId! : chatSessions[0].id }
}

interface AppState {
  chunkMode: string
  chunkSize: number
  overlap: number
  topK: number
  useRerank: boolean
  chatSessions: ChatSession[]
  activeChatId: string
  setChatModel: (id: string, selection: ChatSession['chatModel']) => void
  setChunkMode: (v: string) => void
  setChunkSize: (v: number) => void
  setOverlap: (v: number) => void
  setTopK: (v: number) => void
  setUseRerank: (v: boolean) => void
  createChat: () => string
  selectChat: (id: string) => void
  deleteChat: (id: string) => void
  setChatDraft: (id: string, draft: string) => void
  setChatMessages: (id: string, msgs: ChatMessage[]) => void
  updateLastMessage: (id: string, partial: Partial<ChatMessage>) => void
  appendToLastMessage: (id: string, content: string) => void
  clearChatMessages: (id: string) => void
}

const initialChat = createChatSession()

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      chunkMode: 'sliding',
      chunkSize: 500,
      overlap: 100,
      topK: 5,
      useRerank: true,
      chatSessions: [initialChat],
      activeChatId: initialChat.id,
      setChatModel: (id, chatModel) => set(state => ({ chatSessions: state.chatSessions.map(session => session.id === id ? { ...session, chatModel } : session) })),
      setChunkMode: (v) => set({ chunkMode: v }),
      setChunkSize: (v) => set({ chunkSize: v }),
      setOverlap: (v) => set({ overlap: v }),
      setTopK: (v) => set({ topK: v }),
      setUseRerank: (v) => set({ useRerank: v }),
      createChat: () => {
        const session = createChatSession()
        set(state => ({ chatSessions: [session, ...state.chatSessions], activeChatId: session.id }))
        return session.id
      },
      selectChat: (id) => set(state => state.chatSessions.some(session => session.id === id) ? { activeChatId: id } : state),
      deleteChat: (id) => set(state => {
        if (!state.chatSessions.some(session => session.id === id)) return state
        const sessions = state.chatSessions.filter(session => session.id !== id)
        if (!sessions.length) sessions.push(createChatSession())
        const latest = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt)[0]
        return { chatSessions: sessions, activeChatId: state.activeChatId === id ? latest.id : state.activeChatId }
      }),
      setChatDraft: (id, draft) => set(state => ({ chatSessions: state.chatSessions.map(session => session.id === id ? { ...session, draft } : session) })),
      setChatMessages: (id, messages) => set(state => ({ chatSessions: state.chatSessions.map(session => session.id === id ? { ...session, messages, title: chatTitle(messages), updatedAt: Date.now() } : session) })),
      updateLastMessage: (id, partial) => set(state => ({
        chatSessions: state.chatSessions.map(session => {
          if (session.id !== id || !session.messages.length) return session
          const messages = [...session.messages]
          messages[messages.length - 1] = { ...messages[messages.length - 1], ...partial }
          return { ...session, messages }
        }),
      })),
      appendToLastMessage: (id, content) => set(state => ({
        chatSessions: state.chatSessions.map(session => {
          if (session.id !== id || !session.messages.length) return session
          const messages = [...session.messages]
          const last = messages[messages.length - 1]
          messages[messages.length - 1] = { ...last, content: last.content + content }
          return { ...session, messages }
        }),
      })),
      clearChatMessages: (id) => set(state => ({ chatSessions: state.chatSessions.map(session => session.id === id ? { ...session, messages: [], title: '新对话', updatedAt: Date.now() } : session) })),
    }),
    {
      name: 'rag-knowledgebase-store',
      version: 1,
      partialize: (state) => ({ chatSessions: state.chatSessions, activeChatId: state.activeChatId }),
      migrate: (persisted) => restoreChatHistory(persisted),
      merge: (persisted, current) => ({ ...current, ...restoreChatHistory(persisted) }),
    },
  ),
)
