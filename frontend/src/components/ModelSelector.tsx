import { useEffect, useState } from 'react'
import { ArrowPathIcon, InformationCircleIcon } from './icons'
import { getAvailableModels, getSettings, getErrorMessage } from '../api/ragApi'
import { useAppStore } from '../store/appStore'
import ModelPicker from './ModelPicker'
import '../styles/configuration.css'

export default function ModelSelector({ usage, disabled = false, variant = 'fields' }: { usage: 'upload' | 'chat'; disabled?: boolean; variant?: 'fields' | 'composer' }) {
  const provider = useAppStore(state => state.modelProvider)
  const setProvider = useAppStore(state => state.setModelProvider)
  const selected = useAppStore(state => (usage === 'upload' ? state.uploadModels : state.chatModels)[provider] || '')
  const setModel = useAppStore(state => usage === 'upload' ? state.setUploadModel : state.setChatModel)
  const chunkMode = useAppStore(state => state.chunkMode)
  const [models, setModels] = useState<string[]>([])
  const [defaultModel, setDefaultModel] = useState('')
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
      setDefaultModel(defaultModel)
      setModels(Array.from(new Set([defaultModel, ...available].filter(Boolean))))
      if (modelsResult.status === 'rejected') {
        setError(`模型列表加载失败：${getErrorMessage(modelsResult.reason)} 可在 API 配置中填写默认模型后重试。`)
      }
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [provider, usage, refresh, setModel])

  const options = Array.from(new Set([selected, ...models].filter(Boolean)))
  const isSliding = usage === 'upload' && chunkMode === 'sliding'

  if (variant === 'composer') return <ModelPicker provider={provider} selected={selected} models={options} defaultModel={defaultModel} loading={loading} error={error} disabled={disabled} onProviderChange={setProvider} onSelect={model => setModel(provider, model)} onRefresh={() => setRefresh(value => value + 1)} />

  return (
    <div className="model-selector">
      <div className="model-selector-fields">
        <div className="configuration-field">
          <label htmlFor={`${usage}-provider`}>模型服务商</label>
          <select id={`${usage}-provider`} value={provider} onChange={e => setProvider(e.target.value)} disabled={disabled}>
            <option value="openai">OpenAI / 兼容接口</option>
            <option value="bailian">百炼</option>
          </select>
        </div>
        <div className="configuration-field">
          <div className="model-selector-label">
            <label htmlFor={`${usage}-model`}>{usage === 'upload' ? '分块分析模型' : '回答模型'}</label>
            <button type="button" onClick={() => setRefresh(v => v + 1)} disabled={disabled || loading}><ArrowPathIcon className={loading ? 'configuration-spinning' : ''} />{loading ? '加载中' : '刷新'}</button>
          </div>
          <select id={`${usage}-model`} value={selected} onChange={e => setModel(provider, e.target.value)} disabled={disabled || loading || isSliding}>
            {!selected && <option value="">{loading ? '正在获取可用模型…' : '请先配置默认模型'}</option>}
            {options.map(model => <option key={model} value={model}>{model}</option>)}
          </select>
        </div>
      </div>
      <div className="model-selector-hint"><InformationCircleIcon /><p>{usage === 'chat'
        ? '本次提问的回答与 Rerank 使用所选模型；向量检索使用独立的 Embedding 模型。'
        : isSliding ? '滑动窗口无需聊天模型；入库仍使用独立的 Embedding 模型。' : '所选模型用于分析文档，向量入库使用独立的 Embedding 模型。'}</p></div>
      {error && <p role="alert" className="model-selector-error">{error}</p>}
    </div>
  )
}
