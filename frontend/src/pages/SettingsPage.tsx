import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowPathIcon, ArrowRightIcon, CheckIcon, CheckCircleIcon, CircleStackIcon,
  EyeIcon, EyeSlashIcon, KeyIcon, LockClosedIcon, ServerStackIcon,
  DocumentTextIcon, ChatBubbleLeftRightIcon, PauseIcon, PlayIcon, OpenAIIcon, BailianIcon,
  ChevronDownIcon, ChevronRightIcon, MagnifyingGlassIcon, XMarkIcon, BookOpenIcon,
  ExclamationTriangleIcon,
} from '../components/icons'
import { getSettings, saveSettings, getAvailableModels, getEmbeddingModels, getErrorMessage, type AppSettings, type EmbeddingModelOption } from '../api/ragApi'
import { useMotionPlayback } from '../hooks/useMotionPlayback'
import ModelPicker from '../components/ModelPicker'
import '../styles/configuration.css'
import '../styles/ingestion-motion.css'

const emptySettings: AppSettings = {
  default_model_provider: 'openai',
  openai_api_key: '', openai_base_url: '', openai_chat_model: '',
  bailian_api_key: '', bailian_base_url: '', bailian_chat_model: '',
  openai_vision_model: 'gpt-4o', bailian_vision_model: 'qwen-vl-plus',
  openai_embedding_model: 'text-embedding-3-small', openai_embedding_dimension: 1536,
  bailian_embedding_model: 'text-embedding-v4', bailian_embedding_dimension: 1024,
}

const providers = [
  {
    id: 'openai', name: 'OpenAI / 兼容接口', description: '连接 OpenAI 或兼容其协议的服务', icon: OpenAIIcon,
    defaultUrl: 'https://api.openai.com/v1',
    urlHint: '留空使用默认地址，也可填写兼容 OpenAI 的接口地址。',
    embeddingHint: '文档入库与检索共用此模型，请确认密钥与接口地址支持向量调用。',
  },
  {
    id: 'bailian', name: '通义千问 · 百炼', description: '连接阿里云百炼模型服务', icon: BailianIcon,
    defaultUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    urlHint: '使用百炼的 OpenAI 兼容基础地址，以 /compatible-mode/v1 结尾，无需添加 /embeddings。',
    embeddingHint: '文档与问题共用保存的向量配置，切换模型后仅检索相同模型和维度的内容。',
  },
] as const

type ProviderId = typeof providers[number]['id']
const providerKeys = (provider: ProviderId) => ({
  key: `${provider}_api_key` as const,
  url: `${provider}_base_url` as const,
  model: `${provider}_chat_model` as const,
  visionModel: `${provider}_vision_model` as const,
  embeddingModel: `${provider}_embedding_model` as const,
  embeddingDimension: `${provider}_embedding_dimension` as const,
})

function SecretField({ id, value, onChange, disabled }: {
  id: string; value: string; onChange: (value: string) => void; disabled: boolean
}) {
  const [visible, setVisible] = useState(false)
  return <div className="configuration-field">
    <label htmlFor={id}>API Key <span>访问密钥</span></label>
    <div className="configuration-secret">
      <KeyIcon aria-hidden="true" />
      <input id={id} type={visible ? 'text' : 'password'} autoComplete="new-password" spellCheck={false} value={value} onChange={event => onChange(event.target.value)} placeholder="输入服务商提供的 API Key" disabled={disabled} aria-describedby={`${id}-hint`} />
      <button type="button" disabled={disabled} aria-label={visible ? '隐藏 API Key' : '显示 API Key'} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeSlashIcon /> : <EyeIcon />}</button>
    </div>
    <p id={`${id}-hint`}>已保存的密钥以脱敏形式展示，保持原值即可保留。</p>
  </div>
}

function ChatModelField({ provider, value, savedKey, savedUrl, savedModel, connectionChanged, disabled, onChange, vision = false }: {
  provider: 'openai' | 'bailian'; value: string; savedKey: string; savedUrl: string; savedModel: string;
  connectionChanged: boolean; disabled: boolean; onChange: (value: string) => void
  vision?: boolean
}) {
  const [models, setModels] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let cancelled = false
    setModels([])
    setError('')
    if (!savedKey) { setLoading(false); return }
    setLoading(true)
    getAvailableModels(provider).then(result => {
      if (!cancelled) setModels(result.models.filter(model => !/embedding|rerank|livetranslate|(?:^|[-/])(?:image|video|speech|audio|realtime|asr|tts|stt|s2s)(?:[-/]|$)/i.test(model)))
    }).catch(reason => {
      if (!cancelled) setError(getErrorMessage(reason))
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [provider, savedKey, savedUrl, refresh])
  const options = Array.from(new Set([value, savedModel, ...models].filter(Boolean)))
  const label = vision ? '图片理解模型' : '默认聊天模型'
  const fieldId = `${provider}-${vision ? 'vision' : 'chat'}-model`
  return <div className="configuration-field">
    <label htmlFor={fieldId}>{label} <span>{vision ? 'Vision / OCR' : 'Model ID'}</span></label>
    <ModelPicker triggerId={fieldId} provider={provider} selected={value} models={options} defaultModel={savedModel} loading={loading} error={error} disabled={disabled || connectionChanged} onProviderChange={() => {}} onSelect={onChange} onRefresh={() => setRefresh(current => current + 1)} fixedProvider variant="field" label={label} allowCustomModel />
    <p>{connectionChanged || !savedKey ? '请先保存 API Key 和基础地址，再从下拉列表选择模型。' : vision ? '上传 PDF 时自动识别截图、扫描页和流程图，无需手动描述。请选择当前接口支持图片输入的模型；与聊天模型共用密钥和地址。' : '用于语义分块及默认回答；知识问答仍可单独选择回答模型。'}</p>
    {error && <p className="model-selector-error" role="alert">获取模型失败：{error}。请检查密钥与地址，保存后刷新列表。</p>}
  </div>
}

function EmbeddingModelField({ provider, value, dimension, savedModel, disabled, onChange }: {
  provider: ProviderId; value: string; dimension: number; savedModel: string; disabled: boolean;
  onChange: (model: string, dimension: number) => void
}) {
  const [catalog, setCatalog] = useState<EmbeddingModelOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let cancelled = false
    getEmbeddingModels(provider).then(result => {
      if (!cancelled) { setCatalog(result.models); setError('') }
    }).catch(reason => {
      if (!cancelled) setError(getErrorMessage(reason))
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [provider])
  const availableModels = Array.isArray(catalog) ? catalog : []
  const options = Array.from(new Set([value, ...availableModels.map(model => model.id)].filter(Boolean)))
  return <>
    <div className="configuration-field">
      <label htmlFor={`${provider}-embedding-model`}>向量模型 <span>Embedding</span></label>
      <ModelPicker triggerId={`${provider}-embedding-model`} provider={provider} selected={value} models={options} defaultModel={savedModel} loading={loading} error={error} disabled={disabled} onProviderChange={() => {}} onSelect={model => onChange(model, availableModels.find(item => item.id === model)?.dimension || (model === value ? dimension : 0))} onRefresh={() => {}} fixedProvider variant="field" label="向量模型" refreshable={false} allowCustomModel footerHint="可搜索或输入自定义模型 ID · 保存时验证" modelDescriptions={Object.fromEntries(availableModels.map(model => [model.id, `${model.dimension} 维`]))} />
      <p>在下拉框中搜索或输入模型 ID，保存时验证当前接口是否支持。</p>
      {error && <p className="model-selector-error" role="status">模型目录读取失败：{error}。仍可在下拉框输入自定义模型 ID。</p>}
    </div>
    <div className="configuration-embedding-dimension" role="status"><span>向量维度</span><strong>{dimension ? `${dimension} 维` : '保存时自动识别'}</strong><small>{dimension ? '由模型自动匹配' : '以接口实际输出为准'}</small></div>
  </>
}

function EmbeddingSwitchConfirmation({ before, after, saving, onCancel, onConfirm }: {
  before: { model: string; dimension: number }; after: { model: string; dimension: number };
  saving: boolean; onCancel: () => void; onConfirm: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={dialogRef} className="configuration-switch-confirmation" aria-labelledby="embedding-switch-title" aria-describedby="embedding-switch-description" onCancel={event => { event.preventDefault(); if (!saving) onCancel() }}>
    <div className="configuration-switch-heading"><span><ExclamationTriangleIcon /></span><div><h2 id="embedding-switch-title">确认切换向量配置？</h2><p>切换后，知识问答使用的检索范围会随之变化。</p></div></div>
    <div className="configuration-switch-comparison"><div><span>当前配置</span><strong>{before.model}</strong><small>{before.dimension} 维</small></div><ArrowRightIcon /><div><span>切换为</span><strong>{after.model}</strong><small>{after.dimension ? `${after.dimension} 维` : '维度将由接口自动识别'}</small></div></div>
    <div id="embedding-switch-description" className="configuration-switch-impact"><p>已有文档和向量会保留，也可以继续查看。</p><ul><li>新配置只检索由相同模型和维度生成的向量。</li><li>要让新模型检索旧文档，需要重新上传这些文档。</li><li>切回原模型和维度后，可以继续检索原有数据。</li></ul></div>
    <footer><button type="button" className="workspace-secondary-button" disabled={saving} onClick={onCancel} autoFocus>继续编辑</button><button type="button" className="workspace-primary-button" disabled={saving} onClick={onConfirm}>{saving && <ArrowPathIcon className="configuration-spinning" />}{saving ? '正在验证并保存…' : '确认切换并保存'}</button></footer>
  </dialog>
}

function ConnectionPreview({ values }: { values: AppSettings }) {
  const [flow, setFlow] = useState<'upload' | 'query'>('upload')
  const motion = useMotionPlayback(3, 2200)
  const stages = flow === 'upload' ? ['资料与文本', 'Embedding', '向量入库'] : ['问题向量化', '检索资料', '聊天模型回答']
  const details = flow === 'upload' ? ['按所选策略完成解析与分块', '独立调用向量模型，检查权限与维度', '先写入分块向量，再发布文档记录'] : ['使用与文档入库一致的服务商', '从对应向量空间召回相关片段', '以检索资料作为上下文生成回答']
  return <section ref={motion.ref} className={`configuration-connection-preview ${motion.playing ? 'is-playing' : ''}`} aria-label="模型请求路径示意">
    <div className="configuration-connection-heading"><div><strong>配置如何参与请求</strong><span>原理示意 · 已填写密钥不代表服务可用</span></div><button type="button" disabled={motion.reducedMotion} onClick={motion.toggle} aria-pressed={motion.requested && !motion.reducedMotion} aria-label={motion.requested ? '暂停模型请求路径演示' : '播放模型请求路径演示'}>{motion.requested && !motion.reducedMotion ? <PauseIcon /> : <PlayIcon />}{motion.reducedMotion ? '静态展示' : motion.requested ? '暂停' : '播放'}</button></div>
    <div className="configuration-connection-tabs" role="group" aria-label="选择请求路径"><button type="button" aria-pressed={flow === 'upload'} onClick={() => { setFlow('upload'); motion.select(0) }}><DocumentTextIcon />文档入库</button><button type="button" aria-pressed={flow === 'query'} onClick={() => { setFlow('query'); motion.select(0) }}><ChatBubbleLeftRightIcon />知识问答</button></div>
    <div className="configuration-connection-nodes">{stages.map((stage, index) => <button type="button" key={stage} aria-pressed={motion.step === index} onClick={() => motion.select(index)}><span>{String(index + 1).padStart(2, '0')}</span><strong>{stage}</strong>{index < stages.length - 1 && <ArrowRightIcon />}</button>)}</div>
    <p className="configuration-connection-detail" aria-live={motion.playing ? 'off' : 'polite'} key={`${flow}-${motion.step}`}><span>{stages[motion.step]}</span>{details[motion.step]}</p>
    <div className="configuration-connection-models"><span>全局默认服务 <strong>{values.default_model_provider === 'bailian' ? '通义千问 · 百炼' : 'OpenAI / 兼容接口'}</strong></span><span>默认文档理解模型 <strong>{values[`${values.default_model_provider}_chat_model`] || '未设置'}</strong></span></div>
  </section>
}

export default function SettingsPage() {
  const [values, setValues] = useState<AppSettings>(emptySettings)
  const [savedValues, setSavedValues] = useState<AppSettings>(emptySettings)
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [activeProvider, setActiveProvider] = useState<ProviderId | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'configured' | 'unconfigured'>('all')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [confirmEmbedding, setConfirmEmbedding] = useState(false)
  const drawerRef = useRef<HTMLDialogElement>(null)

  const load = async () => {
    setLoading(true)
    setMessage(null)
    try {
      const data = await getSettings()
      setValues({ ...emptySettings, ...data })
      setSavedValues({ ...emptySettings, ...data })
      setLoaded(true)
    } catch (error) {
      setMessage({ type: 'error', text: `加载配置失败：${getErrorMessage(error)}` })
    } finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  useEffect(() => {
    const dialog = drawerRef.current
    if (!dialog) return
    if (!activeProvider) { if (dialog.open) dialog.close(); return }
    if (!dialog.open) dialog.showModal()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [activeProvider])

  const update = <K extends keyof AppSettings,>(key: K, value: AppSettings[K]) => {
    setValues(current => ({ ...current, [key]: value }))
    setMessage(null)
  }
  const dirty = JSON.stringify(values) !== JSON.stringify(savedValues)
  const disabled = !loaded || loading || saving
  const selectedProvider = providers.find(provider => provider.id === activeProvider)
  const selectedKeys = activeProvider ? providerKeys(activeProvider) : null
  const embeddingChanged = Boolean(selectedKeys && (values[selectedKeys.embeddingModel].trim() !== savedValues[selectedKeys.embeddingModel] || values[selectedKeys.embeddingDimension] !== savedValues[selectedKeys.embeddingDimension]))
  const configuredCount = providers.filter(provider => savedValues[providerKeys(provider.id).key]).length
  const visibleProviders = providers.filter(provider => {
    const keys = providerKeys(provider.id)
    const configured = Boolean(savedValues[keys.key])
    const matchesStatus = filter === 'all' || (filter === 'configured' ? configured : !configured)
    const query = search.trim().toLowerCase()
    return matchesStatus && `${provider.name} ${provider.description} ${savedValues[keys.url]} ${savedValues[keys.model]} ${savedValues[keys.embeddingModel]}`.toLowerCase().includes(query)
  })
  const closeProvider = () => {
    if (saving) return
    setActiveProvider(null)
    setValues(savedValues)
    setMessage(null)
    setConfirmEmbedding(false)
  }

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (disabled || !dirty || !selectedKeys || !activeProvider) return
    if (embeddingChanged) { setConfirmEmbedding(true); return }
    await persistChanges()
  }

  const persistChanges = async (confirmed = false) => {
    if (disabled || !dirty || !selectedKeys || !activeProvider || (embeddingChanged && !confirmed)) return
    setSaving(true)
    setSyncing(false)
    setMessage(null)
    let persisted = false
    try {
      await saveSettings({ ...Object.fromEntries(Object.values(selectedKeys).filter(key => key !== selectedKeys.embeddingDimension || values[selectedKeys.embeddingDimension] > 0).map(key => [key, values[key]])), default_model_provider: values.default_model_provider }, confirmed ? { [activeProvider]: { model: savedValues[selectedKeys.embeddingModel], dimension: savedValues[selectedKeys.embeddingDimension] } } : undefined)
      persisted = true
      setSyncing(true)
      // Reload only masked values so an entered secret does not remain in the form.
      const data = await getSettings()
      setValues({ ...emptySettings, ...data })
      setSavedValues({ ...emptySettings, ...data })
      setMessage({ type: 'success', text: '配置已保存，新的请求将使用更新后的配置。' })
      setActiveProvider(null)
    } catch (error) {
      setMessage({ type: 'error', text: persisted ? `配置已保存，但重新读取失败：${getErrorMessage(error)}。请重新读取以核对服务端配置。` : `保存配置失败：${getErrorMessage(error)}。当前更改已保留，可重试保存。` })
    } finally { setSaving(false); setSyncing(false); setConfirmEmbedding(false) }
  }

  const setDefaultProvider = async (provider: ProviderId) => {
    if (disabled || provider === savedValues.default_model_provider) return
    setSaving(true)
    setMessage(null)
    let persisted = false
    try {
      await saveSettings({ default_model_provider: provider })
      persisted = true
      const data = await getSettings()
      setValues({ ...emptySettings, ...data })
      setSavedValues({ ...emptySettings, ...data })
      setMessage({ type: 'success', text: '全局默认服务已更新，新的上传与向量检索将使用这套配置，回答模型仍可单独选择。' })
    } catch (error) {
      setMessage({ type: 'error', text: persisted ? `默认服务已保存，但重新读取失败：${getErrorMessage(error)}。请重新读取以核对。` : `设置默认服务失败：${getErrorMessage(error)}` })
    } finally { setSaving(false) }
  }

  const notice = message && <div className={`configuration-notice is-${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.type === 'success' ? <CheckCircleIcon /> : <ServerStackIcon />}<span>{message.text}</span>{message.type === 'error' && !loading && <button type="button" disabled={saving} onClick={load}><ArrowPathIcon />重新读取</button>}</div>

  return <div className={`workspace-page configuration-page ${dirty ? 'has-unsaved-changes' : ''} ${saving ? 'is-saving' : ''}`}>
    <div className="workspace-page-header">
      <div><span className="workspace-eyebrow">MODEL CONNECTIONS</span><h1>模型服务</h1><p>设置唯一的默认服务用于文档处理与向量检索，知识问答可自由选择回答模型。</p></div>
      <Link to="/guide/quick-start" className="workspace-secondary-button"><BookOpenIcon />配置指南<ArrowRightIcon /></Link>
    </div>

    {!activeProvider && notice}

    <section className="workspace-card configuration-directory" aria-labelledby="configuration-directory-title" aria-busy={loading}>
      <header className="configuration-directory-heading"><div><h2 id="configuration-directory-title">模型服务商</h2><span className="configuration-count">{providers.length}</span></div><span role="status"><span className="configuration-status-dot" />{loading ? '正在读取配置…' : !loaded ? '配置尚未加载' : `${configuredCount} 个已配置`}</span></header>
      <div className="configuration-directory-toolbar">
        <div className="configuration-filters" role="group" aria-label="按配置状态筛选">{([
          ['all', '全部', providers.length], ['configured', '已配置', configuredCount], ['unconfigured', '待配置', providers.length - configuredCount],
        ] as const).map(([id, label, count]) => <button type="button" key={id} aria-pressed={filter === id} disabled={!loaded} onClick={() => setFilter(id)}>{label}<span>{loaded ? count : '—'}</span></button>)}</div>
        <div className="configuration-search"><MagnifyingGlassIcon /><input type="search" aria-label="搜索服务商或模型" placeholder="搜索服务商或模型…" value={search} onChange={event => setSearch(event.target.value)} />{search && <button type="button" aria-label="清除搜索" onClick={() => setSearch('')}><XMarkIcon /></button>}</div>
      </div>
      <div className="configuration-table-wrap"><table className="configuration-table"><thead><tr><th scope="col">服务商 / 接口地址</th><th scope="col">聊天模型</th><th scope="col">向量模型</th><th scope="col">全局默认</th><th scope="col">配置状态</th><th scope="col"><span className="configuration-sr-only">操作</span></th></tr></thead><tbody>{visibleProviders.map(provider => {
        const keys = providerKeys(provider.id)
        const configured = Boolean(savedValues[keys.key])
        const Icon = provider.icon
        const url = savedValues[keys.url] || provider.defaultUrl
        return <tr key={provider.id}>
          <td><div className="configuration-service-identity"><span className="configuration-provider-symbol"><Icon /></span><div><strong>{provider.name}</strong><span title={url}>{loading ? '正在读取…' : url.replace(/^https?:\/\//, '')}</span></div></div></td>
          <td data-label="聊天模型"><span className={`configuration-model-name ${!savedValues[keys.model] ? 'is-empty' : ''}`} title={savedValues[keys.model]}>{loading ? '—' : savedValues[keys.model] || '未设置'}</span></td>
          <td data-label="向量模型"><div className="configuration-embedding-summary"><span className="configuration-model-name" title={savedValues[keys.embeddingModel]}>{savedValues[keys.embeddingModel]}</span><small>{savedValues[keys.embeddingDimension]} 维</small></div></td>
          <td data-label="全局默认"><button type="button" className={`configuration-default-provider ${savedValues.default_model_provider === provider.id ? 'is-active' : ''}`} aria-label={`${savedValues.default_model_provider === provider.id ? '当前默认服务：' : '设为默认服务：'}${provider.name}`} aria-pressed={savedValues.default_model_provider === provider.id} disabled={disabled || !configured || savedValues.default_model_provider === provider.id} onClick={() => void setDefaultProvider(provider.id)}>{savedValues.default_model_provider === provider.id ? <><CheckCircleIcon />当前默认</> : '设为默认'}</button></td>
          <td className="configuration-service-status"><span className={`configuration-provider-state ${loaded && configured ? 'is-configured' : ''}`}><span />{loading ? '读取中' : !loaded ? '未加载' : configured ? '密钥已配置' : '待配置'}</span></td>
          <td className="configuration-service-action"><button type="button" disabled={disabled} aria-label={`配置 ${provider.name}`} onClick={() => { setValues(savedValues); setMessage(null); setActiveProvider(provider.id) }}>配置<ChevronRightIcon /></button></td>
        </tr>
      })}</tbody></table></div>
      {!visibleProviders.length && <div className="configuration-empty"><MagnifyingGlassIcon /><strong>没有匹配的服务商</strong><p>试试其他名称，或调整配置状态筛选。</p><button type="button" onClick={() => { setSearch(''); setFilter('all') }}>清除筛选</button></div>}
      <footer className="configuration-directory-footer"><span><LockClosedIcon />密钥按需编辑，配置保存后立即生效。</span><span>上传与检索使用默认配置，问答可单独选回答模型</span></footer>
    </section>

    {loaded && <section className="configuration-help"><button type="button" className="configuration-help-toggle" aria-expanded={previewOpen} aria-controls="configuration-request-preview" onClick={() => setPreviewOpen(open => !open)}><span><CircleStackIcon /><strong>配置如何参与请求</strong><small>了解聊天模型与向量模型的分工</small></span><ChevronDownIcon /></button>{previewOpen && <div id="configuration-request-preview"><ConnectionPreview values={savedValues} /></div>}</section>}

    <dialog ref={drawerRef} className="configuration-drawer" aria-labelledby="configuration-drawer-title" onCancel={event => { event.preventDefault(); closeProvider() }} onClick={event => { if (event.target === event.currentTarget) closeProvider() }}>
      {selectedProvider && selectedKeys && <form className="configuration-editor" onSubmit={handleSave}>
        <header className="configuration-editor-heading"><div><span className="workspace-eyebrow">PROVIDER SETTINGS</span><h2 id="configuration-drawer-title">配置模型服务</h2></div><button type="button" className="configuration-close" aria-label="关闭服务商配置" disabled={saving} onClick={closeProvider}><XMarkIcon /></button></header>
        <div className="configuration-editor-scroll">
          <div className="configuration-editor-provider"><span className="configuration-provider-symbol"><selectedProvider.icon /></span><div><h3>{selectedProvider.name}</h3><p>{selectedProvider.description}</p></div></div>
          <label className="configuration-default-choice"><input type="checkbox" checked={values.default_model_provider === selectedProvider.id} disabled={disabled || savedValues.default_model_provider === selectedProvider.id} onChange={event => update('default_model_provider', event.target.checked ? selectedProvider.id : savedValues.default_model_provider)} /><span><strong>{savedValues.default_model_provider === selectedProvider.id ? '当前全局默认服务' : '保存后设为全局默认服务'}</strong><small>文档理解、向量入库与检索使用此服务，回答模型可单独选择</small></span></label>
          {notice}
          <section className="configuration-editor-section" aria-labelledby="configuration-connection-title"><div className="configuration-editor-section-title"><h3 id="configuration-connection-title">连接设置</h3><span>CONNECTION</span></div>
            <SecretField id={`${selectedProvider.id}-key`} value={values[selectedKeys.key]} onChange={value => update(selectedKeys.key, value)} disabled={disabled} />
            <div className="configuration-field"><label htmlFor={`${selectedProvider.id}-url`}>Base URL <span>接口地址</span></label><input id={`${selectedProvider.id}-url`} type="url" value={values[selectedKeys.url]} onChange={event => update(selectedKeys.url, event.target.value)} placeholder={selectedProvider.defaultUrl} disabled={disabled} spellCheck={false} /><p>{selectedProvider.urlHint}</p></div>
          </section>
          <section className="configuration-editor-section" aria-labelledby="configuration-models-title"><div className="configuration-editor-section-title"><h3 id="configuration-models-title">模型设置</h3><span>MODELS</span></div>
            <ChatModelField key={`chat-${selectedProvider.id}`} provider={selectedProvider.id} value={values[selectedKeys.model]} savedKey={savedValues[selectedKeys.key]} savedUrl={savedValues[selectedKeys.url]} savedModel={savedValues[selectedKeys.model]} connectionChanged={values[selectedKeys.key] !== savedValues[selectedKeys.key] || values[selectedKeys.url] !== savedValues[selectedKeys.url]} disabled={disabled} onChange={value => update(selectedKeys.model, value)} />
            <ChatModelField key={`vision-${selectedProvider.id}`} vision provider={selectedProvider.id} value={values[selectedKeys.visionModel]} savedKey={savedValues[selectedKeys.key]} savedUrl={savedValues[selectedKeys.url]} savedModel={savedValues[selectedKeys.visionModel]} connectionChanged={values[selectedKeys.key] !== savedValues[selectedKeys.key] || values[selectedKeys.url] !== savedValues[selectedKeys.url]} disabled={disabled} onChange={value => update(selectedKeys.visionModel, value)} />
            <EmbeddingModelField key={`embedding-${selectedProvider.id}`} provider={selectedProvider.id} value={values[selectedKeys.embeddingModel]} dimension={values[selectedKeys.embeddingDimension]} savedModel={savedValues[selectedKeys.embeddingModel]} disabled={disabled} onChange={(model, dimension) => { setValues(current => ({ ...current, [selectedKeys.embeddingModel]: model, [selectedKeys.embeddingDimension]: dimension })); setMessage(null) }} />
            <p className="configuration-editor-note"><CircleStackIcon />{selectedProvider.embeddingHint}</p>
          </section>
        </div>
        <footer className="configuration-editor-footer"><span role="status">{syncing ? '正在同步配置…' : saving ? '正在保存…' : dirty ? '有未保存的更改' : '当前配置已同步'}</span><button type="button" className="workspace-secondary-button" disabled={saving} onClick={closeProvider}>取消</button><button type="submit" className="workspace-primary-button configuration-save" disabled={disabled || !dirty}>{saving ? <ArrowPathIcon className="configuration-spinning" /> : <CheckIcon />}{syncing ? '正在同步…' : saving ? '正在保存…' : '保存配置'}</button></footer>
      </form>}
    </dialog>
    {confirmEmbedding && selectedKeys && <EmbeddingSwitchConfirmation before={{ model: savedValues[selectedKeys.embeddingModel], dimension: savedValues[selectedKeys.embeddingDimension] }} after={{ model: values[selectedKeys.embeddingModel].trim(), dimension: values[selectedKeys.embeddingDimension] }} saving={saving} onCancel={() => setConfirmEmbedding(false)} onConfirm={() => persistChanges(true)} />}
  </div>
}
