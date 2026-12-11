import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { queryKnowledgeStream, type RetrievalHit } from '../api/ragApi'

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

interface ChatRequest {
  controller: AbortController
  startedAt: number
}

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
  chatRequests: Partial<Record<string, ChatRequest>>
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
  sendChatMessage: (id: string, questionOverride?: string, retryIndex?: number) => Promise<void>
  stopChatResponse: (id: string) => void
}

const initialChat = createChatSession()

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      chunkMode: 'sliding',
      chunkSize: 500,
      overlap: 100,
      topK: 5,
      useRerank: false,
      chatSessions: [initialChat],
      activeChatId: initialChat.id,
      // Requests belong to conversations, not mounted pages, and are never persisted.
      chatRequests: {},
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
      deleteChat: (id) => {
        get().stopChatResponse(id)
        set(state => {
          if (!state.chatSessions.some(session => session.id === id)) return state
          const sessions = state.chatSessions.filter(session => session.id !== id)
          if (!sessions.length) sessions.push(createChatSession())
          const latest = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt)[0]
          return { chatSessions: sessions, activeChatId: state.activeChatId === id ? latest.id : state.activeChatId }
        })
      },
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
      clearChatMessages: (id) => {
        get().stopChatResponse(id)
        set(state => ({ chatSessions: state.chatSessions.map(session => session.id === id ? { ...session, messages: [], title: '新对话', updatedAt: Date.now() } : session) }))
      },
      sendChatMessage: async (id, questionOverride, retryIndex) => {
        const current = get()
        const session = current.chatSessions.find(item => item.id === id)
        const question = (questionOverride ?? session?.draft ?? '').trim()
        if (!session || !question || current.chatRequests[id]) return

        const request: ChatRequest = { controller: new AbortController(), startedAt: Date.now() }
        const messages: ChatMessage[] = retryIndex === session.messages.length - 1 && session.messages[retryIndex]?.role === 'assistant'
          ? session.messages.map((message, index) => index === retryIndex ? { role: 'assistant', content: '', status: 'retrieving' } : message)
          : [...session.messages, { role: 'user', content: question }, { role: 'assistant', content: '', status: 'retrieving' }]
        const isCurrentRequest = () => get().chatRequests[id] === request
        const lastMessage = () => {
          const messages = get().chatSessions.find(item => item.id === id)?.messages
          return messages?.[messages.length - 1]
        }
        const updateResponse = (partial: Partial<ChatMessage>) => {
          if (isCurrentRequest()) get().updateLastMessage(id, partial)
        }

        set(state => ({
          chatRequests: { ...state.chatRequests, [id]: request },
          chatSessions: state.chatSessions.map(chat => chat.id === id ? {
            ...chat, messages, title: chatTitle(messages), updatedAt: request.startedAt,
            draft: questionOverride === undefined ? '' : chat.draft,
          } : chat),
        }))

        try {
          await queryKnowledgeStream(question, {
            chat_model_provider: session.chatModel?.provider,
            chat_model: session.chatModel?.model,
            top_k: current.topK,
            use_rerank: current.useRerank,
          }, {
            onMetadata: data => updateResponse({
              status: data.status === 'empty_knowledge_base' ? 'empty' : 'generating',
              retrieval: data.retrieval, contexts: data.contexts, useRerank: data.use_rerank, prompt: data.prompt,
            }),
            onDelta: content => {
              const last = lastMessage()
              if (last) updateResponse({ content: last.content + content, status: last.status === 'empty' ? 'empty' : 'generating' })
            },
            onDone: () => {
              const last = lastMessage()
              if (last?.status === 'empty') return
              updateResponse(last?.content.trim() ? { status: 'completed' } : { status: 'error', error: '模型接口结束了响应，但没有返回回答内容。请重新提问或检查模型配置。' })
            },
            onError: error => updateResponse({ status: 'error', error: error.message }),
          }, request.controller.signal)
        } catch (error) {
          updateResponse({ status: 'error', error: error instanceof Error ? error.message : '请求发生错误，请重试。' })
        } finally {
          // A stopped request may finish after a new request starts in the same chat.
          if (isCurrentRequest()) {
            if (['retrieving', 'generating'].includes(lastMessage()?.status ?? '')) {
              updateResponse({ status: 'error', error: '回答连接提前结束，请重新提问。' })
            }
            set(state => {
              const chatRequests = { ...state.chatRequests }
              delete chatRequests[id]
              return { chatRequests }
            })
          }
        }
      },
      stopChatResponse: (id) => {
        const request = get().chatRequests[id]
        if (!request) return
        set(state => {
          const chatRequests = { ...state.chatRequests }
          delete chatRequests[id]
          return {
            chatRequests,
            chatSessions: state.chatSessions.map(session => {
              if (session.id !== id) return session
              return { ...session, messages: session.messages.map((message, index) => index === session.messages.length - 1 && ['retrieving', 'generating'].includes(message.status ?? '') ? { ...message, status: 'stopped' as const } : message) }
            }),
          }
        })
        request.controller.abort()
      },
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
