import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
})

export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail
    if (typeof detail === 'string') return detail
  }
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

export interface DocumentInfo {
  doc_id: string
  filename: string
  chunk_count: number
  status: string
  model_provider: string
  chunk_mode: string
  chunk_size: number
  overlap: number
}

export interface RetrievalHit {
  content: string
  score: number
  rerank_score: number | null
}

export interface QueryResponse {
  answer: string
  contexts: string[]
  status?: 'answered' | 'empty_knowledge_base'
  retrieval?: RetrievalHit[]
  use_rerank?: boolean
  prompt?: string
}

export async function uploadDocument(
  file: File,
  options: {
    chunk_mode: string
    chunk_size: number
    overlap: number
    model_provider: string
    chat_model?: string
  },
  onUploadProgress?: (progress: { loaded: number; total?: number; complete: boolean }) => void,
) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('chunk_mode', options.chunk_mode)
  formData.append('chunk_size', String(options.chunk_size))
  formData.append('overlap', String(options.overlap))
  formData.append('model_provider', options.model_provider)
  if (options.chat_model) formData.append('chat_model', options.chat_model)

  const res = await api.post('/document/upload', formData, { onUploadProgress: event => onUploadProgress?.({ loaded: event.loaded, total: event.total, complete: event.progress === 1 || (event.total !== undefined && event.loaded >= event.total) }) })
  return res.data
}

export async function getDocumentList(): Promise<DocumentInfo[]> {
  const res = await api.get('/document/list')
  return res.data
}

export interface ChunkDetail {
  index: number
  token_count: number
  char_count: number
  content: string
  embedding_dim: number
  embedding_preview: number[]
}

export interface ChunkResults {
  doc_id: string
  filename: string
  created_at: string
  config: {
    chunk_mode: string
    chunk_size: number
    overlap: number
    model_provider: string
    chat_model?: string | null
  }
  total_chunks: number
  chunks: ChunkDetail[]
}

export async function getChunkResults(docId: string): Promise<ChunkResults> {
  const res = await api.get(`/document/${docId}/chunks`)
  return res.data
}

export interface VectorData {
  database: string
  collection: string
  total_records: number
  schema: { fields: Record<string, unknown>[]; index: { type: string; metric: string; params: Record<string, number> } }
  records: { id: string; doc_id: string; chunk_index: number; content: string; vector: { dim: number; values_preview: number[]; values_tail: number[] } }[]
}

export async function getVectorData(docId: string): Promise<VectorData> {
  const res = await api.get(`/document/${docId}/vectors`)
  return res.data
}

export async function deleteDocument(docId: string) {
  const res = await api.delete(`/document/${docId}`)
  return res.data
}

export interface AppSettings {
  openai_api_key: string
  openai_base_url: string
  openai_chat_model: string
  bailian_api_key: string
  bailian_chat_model: string
}

export async function getSettings(): Promise<AppSettings> {
  const res = await api.get('/settings')
  return res.data
}

export async function saveSettings(settings: Partial<AppSettings>): Promise<{ message: string }> {
  const res = await api.post('/settings', settings)
  return res.data
}

export async function getAvailableModels(modelProvider: string): Promise<{ models: string[]; chat_model: string }> {
  const res = await api.get('/settings/models', { params: { model_provider: modelProvider } })
  return res.data
}

export async function queryKnowledge(
  question: string,
  options: {
    model_provider: string
    chat_model?: string
    top_k: number
    use_rerank: boolean
  }
): Promise<QueryResponse> {
  const res = await api.post('/query', {
    question,
    ...options,
  })
  return res.data
}

export interface StreamCallbacks {
  onMetadata: (data: {
    retrieval: RetrievalHit[]
    contexts: string[]
    use_rerank: boolean
    prompt: string
    status?: 'answered' | 'empty_knowledge_base'
  }) => void
  onDelta: (content: string) => void
  onDone: () => void
  onError: (error: Error) => void
}

export async function queryKnowledgeStream(
  question: string,
  options: {
    model_provider: string
    chat_model?: string
    top_k: number
    use_rerank: boolean
  },
  callbacks: StreamCallbacks,
  signal?: AbortSignal
) {
  try {
    const res = await fetch('/api/query/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, ...options }),
      signal,
    })

    if (!res.ok) {
      const data = await res.json().catch(() => null)
      throw new Error(typeof data?.detail === 'string' ? data.detail : `HTTP ${res.status}: ${res.statusText}`)
    }

    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let currentEvent = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (line.startsWith('event: ')) {
          currentEvent = line.slice(7)
        } else if (line.startsWith('data: ')) {
          const data = JSON.parse(line.slice(6))
          if (currentEvent === 'metadata') {
            callbacks.onMetadata(data)
          } else if (currentEvent === 'delta') {
            callbacks.onDelta(data.content)
          } else if (currentEvent === 'done') {
            callbacks.onDone()
            return
          } else if (currentEvent === 'error') {
            throw new Error(data.detail || '模型接口请求失败')
          }
          currentEvent = ''
        }
      }
    }

    if (buffer.trim()) {
      const lines = buffer.split('\n')
      for (const line of lines) {
        if (line.startsWith('event: ')) {
          currentEvent = line.slice(7)
        } else if (line.startsWith('data: ')) {
          const data = JSON.parse(line.slice(6))
          if (currentEvent === 'done') {
            callbacks.onDone()
            return
          } else if (currentEvent === 'error') {
            throw new Error(data.detail || '模型接口请求失败')
          } else if (currentEvent === 'delta') {
            callbacks.onDelta(data.content)
          }
          currentEvent = ''
        }
      }
    }
    throw new Error('回答连接提前结束，请重试')
  } catch (err) {
    if ((err as Error).name !== 'AbortError') {
      callbacks.onError(err as Error)
    }
  }
}
