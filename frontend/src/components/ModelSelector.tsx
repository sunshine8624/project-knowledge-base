import { useEffect, useState } from 'react'
import { getAvailableModels, getSettings, getErrorMessage } from '../api/ragApi'
import { useAppStore } from '../store/appStore'

const selectClass = 'w-full bg-white text-gray-900 border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:bg-gray-50 disabled:text-gray-400'

export default function ModelSelector({ usage, disabled = false }: { usage: 'upload' | 'chat'; disabled?: boolean }) {
  const store = useAppStore()
  const provider = store.modelProvider
  const selected = (usage === 'upload' ? store.uploadModels : store.chatModels)[provider] || ''
  const setModel = usage === 'upload' ? store.setUploadModel : store.setChatModel
  const [models, setModels] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    setModels([])
    Promise.allSettled([getSettings(), getAvailableModels(provider)]).then(([settingsResult, modelsResult]) => {
      if (cancelled) return
      const defaultModel = modelsResult.status === 'fulfilled'
        ? modelsResult.value.chat_model
        : settingsResult.status === 'fulfilled'
          ? provider === 'bailian' ? settingsResult.value.bailian_chat_model : settingsResult.value.openai_chat_model
          : ''
      const current = useAppStore.getState()
      const existing = (usage === 'upload' ? current.uploadModels : current.chatModels)[provider]
      if (!existing && defaultModel) setModel(provider, defaultModel)
      const available = modelsResult.status === 'fulfilled' ? modelsResult.value.models : []
      setModels(Array.from(new Set([defaultModel, ...available].filter(Boolean))))
      if (modelsResult.status === 'rejected') {
        setError(`模型列表加载失败：${getErrorMessage(modelsResult.reason)} 可在 API 配置中填写默认模型后重试。`)
      }
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [provider, usage, refresh, setModel])

  const options = Array.from(new Set([selected, ...models].filter(Boolean)))
  const isSliding = usage === 'upload' && store.chunkMode === 'sliding'

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor={`${usage}-provider`} className="block text-sm text-gray-600 mb-1.5">模型服务商</label>
          <select id={`${usage}-provider`} value={provider} onChange={e => store.setModelProvider(e.target.value)} disabled={disabled} className={selectClass}>
            <option value="openai">OpenAI / 兼容接口</option>
            <option value="bailian">百炼</option>
          </select>
        </div>
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor={`${usage}-model`} className="text-sm text-gray-600">{usage === 'upload' ? '分块分析模型' : '回答模型'}</label>
            <button type="button" onClick={() => setRefresh(v => v + 1)} disabled={disabled || loading} className="text-xs text-blue-600 disabled:text-gray-400">{loading ? '加载中…' : '刷新列表'}</button>
          </div>
          <select id={`${usage}-model`} value={selected} onChange={e => setModel(provider, e.target.value)} disabled={disabled || loading || isSliding} className={selectClass}>
            {!selected && <option value="">{loading ? '正在获取可用模型…' : '请先配置默认模型'}</option>}
            {options.map(model => <option key={model} value={model}>{model}</option>)}
          </select>
        </div>
      </div>
      <p className="text-xs text-gray-500">{usage === 'chat'
        ? '本次提问的回答与 Rerank 使用所选模型；向量检索使用独立的 Embedding 模型。'
        : isSliding ? '滑动窗口按 token 切分，不调用聊天模型；入库仍需 Embedding 模型。' : '语义分块和混合分块使用所选模型分析文档；入库仍需 Embedding 模型。'}</p>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </div>
  )
}
