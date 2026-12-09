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
  embedding_model?: string
  embedding_dim?: number
  chunk_mode: string
  chunk_size: number
  overlap: number
  extraction_version?: string | null
  vision_model?: string | null
  page_count?: number
  visual_page_count?: number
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

export interface UploadProcessingProgress {
  stage: 'extracting' | 'validating' | 'vision' | 'chunking' | 'embedding' | 'storing' | 'exporting' | 'completed' | 'error'
  completed: number
  total: number
  doc_id?: string
  model_provider?: string
}

export async function uploadDocument(
  file: File,
  options: {
    chunk_mode: string
    chunk_size: number
    overlap: number
  },
  onUploadProgress?: (progress: { loaded: number; total?: number; complete: boolean }) => void,
  onProcessingProgress?: (progress: UploadProcessingProgress) => void,
) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('chunk_mode', options.chunk_mode)
  formData.append('chunk_size', String(options.chunk_size))
  formData.append('overlap', String(options.overlap))

  const uploadId = crypto.randomUUID()
  formData.append('upload_id', uploadId)
  const controller = new AbortController()
  let polling = true
  let timer: ReturnType<typeof setTimeout> | undefined
  const poll = async () => {
    try {
      const response = await api.get<UploadProcessingProgress>(`/document/upload-progress/${uploadId}`, { signal: controller.signal, timeout: 5000 })
      if (polling) onProcessingProgress?.(response.data)
    } catch {
      // 文件尚未到达时可能返回 404；上传结果始终以主请求为准。
    } finally {
      if (polling) timer = setTimeout(() => void poll(), 700)
    }
  }
  if (onProcessingProgress) void poll()
  try {
    const res = await api.post('/document/upload', formData, { onUploadProgress: event => onUploadProgress?.({ loaded: event.loaded, total: event.total, complete: event.progress === 1 || (event.total !== undefined && event.loaded >= event.total) }) })
    return res.data
  } finally {
    polling = false
    clearTimeout(timer)
    controller.abort()
  }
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
    embedding_model?: string
    embedding_dim?: number
  }
  total_chunks: number
  chunks: ChunkDetail[]
  extraction?: {
    version: string
    vision_model: string
    pages: { page: number; text: string; visual_description: string; image_url: string | null }[]
  } | null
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
  default_model_provider: 'openai' | 'bailian'
  openai_api_key: string
  openai_base_url: string
  openai_chat_model: string
  openai_vision_model: string
  openai_embedding_model: string
  openai_embedding_dimension: number
  bailian_api_key: string
  bailian_base_url: string
  bailian_chat_model: string
  bailian_vision_model: string
  bailian_embedding_model: string
  bailian_embedding_dimension: number
}

export async function getSettings(): Promise<AppSettings> {
  const res = await api.get('/settings')
  if (!['openai', 'bailian'].includes(res.data?.default_model_provider)) {
    throw new Error('后端尚未提供默认服务配置，请更新后端服务后重试')
  }
  return res.data
}

export type EmbeddingChangeConfirmation = Partial<Record<'openai' | 'bailian', { model: string; dimension: number }>>

export async function saveSettings(settings: Partial<AppSettings>, confirmation?: EmbeddingChangeConfirmation): Promise<{ message: string }> {
  const res = await api.post('/settings', { ...settings, ...(confirmation ? { embedding_change_confirmation: confirmation } : {}) })
  return res.data
}

export interface EmbeddingModelOption { id: string; dimension: number }

export async function getEmbeddingModels(provider: string): Promise<{ models: EmbeddingModelOption[] }> {
  const res = await api.get('/settings/embedding-models', { params: { model_provider: provider } })
  const models: unknown = res.data?.models
  if (!Array.isArray(models) || !models.every(model => model && typeof model.id === 'string' && Number.isInteger(model.dimension) && model.dimension > 0)) {
    throw new Error('后端暂未提供有效的向量模型目录，请更新后端服务后重试')
  }
  return { models }
}

export async function getAvailableModels(modelProvider: string): Promise<{ models: string[]; chat_model: string }> {
  const res = await api.get('/settings/models', { params: { model_provider: modelProvider } })
  if (!Array.isArray(res.data?.models) || !res.data.models.every((model: unknown) => typeof model === 'string')) {
    throw new Error('模型接口未返回有效列表，请检查服务地址后重试')
  }
  return { models: res.data.models, chat_model: typeof res.data.chat_model === 'string' ? res.data.chat_model : '' }
}

export async function queryKnowledge(
  question: string,
  options: {
    chat_model_provider?: string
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
    chat_model_provider?: string
    chat_model?: string
    top_k: number
    use_rerank: boolean
  },
  callbacks: StreamCallbacks,
  signal?: AbortSignal
) {
  if (signal?.aborted) return

  const controller = new AbortController()
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let idleTimer: ReturnType<typeof setTimeout> | undefined
  let rejectInterrupted: (error: Error) => void = () => {}
  const interrupted = new Promise<never>((_, reject) => { rejectInterrupted = reject })
  const interrupt = (error: Error) => {
    rejectInterrupted(error)
    controller.abort()
  }
  const onAbort = () => interrupt(new DOMException('回答已停止', 'AbortError'))
  const resetIdleTimeout = () => {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => interrupt(new Error('回答连接超时：连续 45 秒未收到响应，请重新提问。')), 45_000)
  }
  // 独立于 fetch 的中止结果，连接或 reader 卡住时也能退出并恢复发送按钮。
  const totalTimer = setTimeout(() => interrupt(new Error('本次问答已超过 120 秒，请重新提问，或关闭重排后重试。')), 120_000)
  signal?.addEventListener('abort', onAbort, { once: true })
  resetIdleTimeout()

  try {
    const res = await Promise.race([fetch('/api/query/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, ...options }),
      signal: controller.signal,
    }), interrupted])

    if (!res.ok) {
      const data = await Promise.race([res.json().catch(() => null), interrupted])
      throw new Error(typeof data?.detail === 'string' ? data.detail : `HTTP ${res.status}: ${res.statusText}`)
    }
    if (!res.body) throw new Error('回答接口没有返回响应内容，请重新提问。')

    reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let currentEvent = ''
    let eventData: string[] = []

    const dispatchEvent = () => {
      const event = currentEvent
      const payload = eventData.join('\n')
      currentEvent = ''
      eventData = []
      if (event === 'done') {
        callbacks.onDone()
        return true
      }
      if (!payload || !['metadata', 'delta', 'error'].includes(event)) return false
      const data = JSON.parse(payload)
      if (event === 'metadata') callbacks.onMetadata(data)
      else if (event === 'delta') callbacks.onDelta(data.content)
      else throw new Error(data.detail || '模型接口请求失败')
      return false
    }
    const consumeLine = (rawLine: string) => {
      const line = rawLine.replace(/\r$/, '')
      if (!line) return dispatchEvent()
      if (line.startsWith('event:')) currentEvent = line.slice(6).trim()
      else if (line.startsWith('data:')) eventData.push(line.slice(5).replace(/^ /, ''))
      return false
    }

    resetIdleTimeout()
    while (true) {
      const { done, value } = await Promise.race([reader.read(), interrupted])
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true })
      if (value?.length) resetIdleTimeout()
      let newline: number
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline)
        buffer = buffer.slice(newline + 1)
        if (consumeLine(line)) return
      }
      if (done) {
        if (buffer && consumeLine(buffer)) return
        if (dispatchEvent()) return
        throw new Error('回答连接提前结束，请重新提问。')
      }
    }
  } catch (err) {
    if (!signal?.aborted && (err as Error).name !== 'AbortError') {
      callbacks.onError(err as Error)
    }
  } finally {
    clearTimeout(idleTimer)
    clearTimeout(totalTimer)
    signal?.removeEventListener('abort', onAbort)
    if (reader) {
      void reader.cancel().catch(() => {})
      reader.releaseLock()
    }
    controller.abort()
  }
}
