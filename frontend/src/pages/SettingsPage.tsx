import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowPathIcon, ArrowRightIcon, CheckIcon, CheckCircleIcon, CircleStackIcon,
  EyeIcon, EyeSlashIcon, KeyIcon, LockClosedIcon, ServerStackIcon,
  DocumentTextIcon, ChatBubbleLeftRightIcon, PauseIcon, PlayIcon, OpenAIIcon, BailianIcon,
} from '../components/icons'
import { getSettings, saveSettings, getErrorMessage, type AppSettings } from '../api/ragApi'
import { useMotionPlayback } from '../hooks/useMotionPlayback'
import '../styles/configuration.css'
import '../styles/ingestion-motion.css'

const emptySettings: AppSettings = {
  openai_api_key: '', openai_base_url: '', openai_chat_model: '',
  bailian_api_key: '', bailian_chat_model: '',
}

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

function ConnectionPreview({ values }: { values: AppSettings }) {
  const [flow, setFlow] = useState<'upload' | 'query'>('upload')
  const motion = useMotionPlayback(3, 2200)
  const stages = flow === 'upload' ? ['资料与文本', 'Embedding', '向量入库'] : ['问题向量化', '检索资料', '聊天模型回答']
  const details = flow === 'upload' ? ['按所选策略完成解析与分块', '独立调用向量模型，检查权限与维度', '文档信息与向量在一个事务中保存'] : ['使用与文档入库一致的服务商', '从对应向量空间召回相关片段', '以检索资料作为上下文生成回答']
  return <section ref={motion.ref} className={`configuration-connection-preview ${motion.playing ? 'is-playing' : ''}`} aria-label="模型请求路径示意">
    <div className="configuration-connection-heading"><div><strong>配置如何参与请求</strong><span>原理示意 · 已填写密钥不代表服务可用</span></div><button type="button" disabled={motion.reducedMotion} onClick={motion.toggle} aria-pressed={motion.requested && !motion.reducedMotion} aria-label={motion.requested ? '暂停模型请求路径演示' : '播放模型请求路径演示'}>{motion.requested && !motion.reducedMotion ? <PauseIcon /> : <PlayIcon />}{motion.reducedMotion ? '静态展示' : motion.requested ? '暂停' : '播放'}</button></div>
    <div className="configuration-connection-tabs" role="group" aria-label="选择请求路径"><button type="button" aria-pressed={flow === 'upload'} onClick={() => { setFlow('upload'); motion.select(0) }}><DocumentTextIcon />文档入库</button><button type="button" aria-pressed={flow === 'query'} onClick={() => { setFlow('query'); motion.select(0) }}><ChatBubbleLeftRightIcon />知识问答</button></div>
    <div className="configuration-connection-nodes">{stages.map((stage, index) => <button type="button" key={stage} aria-pressed={motion.step === index} onClick={() => motion.select(index)}><span>{String(index + 1).padStart(2, '0')}</span><strong>{stage}</strong>{index < stages.length - 1 && <ArrowRightIcon />}</button>)}</div>
    <p className="configuration-connection-detail" aria-live={motion.playing ? 'off' : 'polite'} key={`${flow}-${motion.step}`}><span>{stages[motion.step]}</span>{details[motion.step]}</p>
    <div className="configuration-connection-models"><span>OpenAI 默认聊天模型 <strong>{values.openai_chat_model || '未设置'}</strong></span><span>百炼默认聊天模型 <strong>{values.bailian_chat_model || '未设置'}</strong></span></div>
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

  const load = async () => {
    setLoading(true)
    setMessage(null)
    try {
      const data = await getSettings()
      setValues(data)
      setSavedValues(data)
      setLoaded(true)
    } catch (error) {
      setMessage({ type: 'error', text: `加载配置失败：${getErrorMessage(error)}` })
    } finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  const update = (key: keyof AppSettings, value: string) => {
    setValues(current => ({ ...current, [key]: value }))
    setMessage(null)
  }
  const dirty = JSON.stringify(values) !== JSON.stringify(savedValues)
  const changedKeys = (Object.keys(values) as (keyof AppSettings)[]).filter(key => values[key] !== savedValues[key])
  const disabled = !loaded || loading || saving

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (disabled || !dirty) return
    setSaving(true)
    setSyncing(false)
    setMessage(null)
    let persisted = false
    try {
      await saveSettings(values)
      persisted = true
      setSyncing(true)
      // Reload only masked values so an entered secret does not remain in the form.
      const data = await getSettings()
      setValues(data)
      setSavedValues(data)
      setMessage({ type: 'success', text: '配置已保存，新的请求将使用更新后的配置。' })
    } catch (error) {
      setMessage({ type: 'error', text: persisted ? `配置已保存，但重新读取失败：${getErrorMessage(error)}。请重新读取以核对服务端配置。` : `保存配置失败：${getErrorMessage(error)}。当前更改已保留，可重试保存。` })
    } finally { setSaving(false); setSyncing(false) }
  }

  return <form className={`workspace-page configuration-page ${dirty ? 'has-unsaved-changes' : ''} ${saving ? 'is-saving' : ''}`} onSubmit={handleSave}>
    <div className="workspace-page-header">
      <div><span className="workspace-eyebrow">MODEL CONNECTIONS</span><h1>连接你的模型能力</h1><p>管理模型服务商与默认模型，为文档理解和知识问答提供支持。</p></div>
      <button type="submit" className="workspace-primary-button configuration-save" disabled={disabled || !dirty}>{saving ? <ArrowPathIcon className="configuration-spinning" /> : <CheckIcon />}{syncing ? '正在同步…' : saving ? '正在保存…' : '保存配置'}</button>
    </div>

    {message && <div className={`configuration-notice is-${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.type === 'success' ? <CheckCircleIcon /> : <ServerStackIcon />}<span>{message.text}</span>{message.type === 'error' && !loading && <button type="button" onClick={load}><ArrowPathIcon />重新读取已保存配置</button>}</div>}

    <div className="configuration-status-line"><span role="status"><span className={`configuration-status-dot ${dirty ? 'is-pending' : ''}`} />{loading ? '正在读取配置…' : !loaded ? '配置尚未加载' : syncing ? '保存成功，正在同步脱敏配置…' : saving ? '正在保存配置…' : dirty ? `${changedKeys.length} 项更改尚未保存` : '当前配置已同步'}</span><span>{dirty ? <button type="button" className="configuration-reset-draft" disabled={disabled} onClick={() => { setValues(savedValues); setMessage(null) }}><ArrowPathIcon />恢复已保存配置</button> : '选择服务商后，可在上传与问答页面分别切换模型'}</span></div>

    <div className="configuration-provider-grid" aria-busy={loading}>
      <section className={`workspace-card configuration-provider ${changedKeys.some(key => key.startsWith('openai')) ? 'has-changes' : ''}`}>
        <header><span className="configuration-provider-symbol"><OpenAIIcon /><span /></span><div><h2>OpenAI / 兼容接口</h2><p>连接 OpenAI 或兼容其协议的服务</p></div><span className={`configuration-provider-state ${savedValues.openai_api_key && values.openai_api_key === savedValues.openai_api_key ? 'is-configured' : ''}`}>{loading ? '读取中' : values.openai_api_key !== savedValues.openai_api_key ? '密钥待保存' : savedValues.openai_api_key ? '密钥已配置' : '待配置'}</span></header>
        <div className="configuration-provider-body">
          <SecretField id="openai-key" value={values.openai_api_key} onChange={value => update('openai_api_key', value)} disabled={disabled} />
          <div className="configuration-field"><label htmlFor="openai-url">Base URL <span>接口地址</span></label><input id="openai-url" type="url" value={values.openai_base_url} onChange={event => update('openai_base_url', event.target.value)} placeholder="https://api.openai.com/v1" disabled={disabled} spellCheck={false} /><p>留空使用默认地址，也可填写兼容 OpenAI 的接口地址。</p></div>
          <div className="configuration-field"><label htmlFor="openai-chat-model">默认聊天模型 <span>Model ID</span></label><input id="openai-chat-model" value={values.openai_chat_model} onChange={event => update('openai_chat_model', event.target.value)} placeholder="填写服务商支持的准确模型 ID" disabled={disabled} spellCheck={false} /><p>作为上传分析与问答的默认值，各页面可单独选择。</p></div>
        </div>
        <footer><CircleStackIcon /><p><strong>向量模型独立工作</strong>文档入库与检索使用 text-embedding-3-small（1536 维），请确认同一密钥与地址支持该模型。</p></footer>
      </section>

      <section className={`workspace-card configuration-provider ${changedKeys.some(key => key.startsWith('bailian')) ? 'has-changes' : ''}`}>
        <header><span className="configuration-provider-symbol is-bailian"><BailianIcon /><span /></span><div><h2>通义千问 · 百炼</h2><p>连接阿里云百炼模型服务</p></div><span className={`configuration-provider-state ${savedValues.bailian_api_key && values.bailian_api_key === savedValues.bailian_api_key ? 'is-configured' : ''}`}>{loading ? '读取中' : values.bailian_api_key !== savedValues.bailian_api_key ? '密钥待保存' : savedValues.bailian_api_key ? '密钥已配置' : '待配置'}</span></header>
        <div className="configuration-provider-body">
          <SecretField id="bailian-key" value={values.bailian_api_key} onChange={value => update('bailian_api_key', value)} disabled={disabled} />
          <div className="configuration-field"><label htmlFor="bailian-chat-model">默认聊天模型 <span>Model ID</span></label><input id="bailian-chat-model" value={values.bailian_chat_model} onChange={event => update('bailian_chat_model', event.target.value)} placeholder="例如 qwen-plus" disabled={disabled} spellCheck={false} /><p>填写已在百炼开通且能够调用的模型 ID。</p></div>
          <div className="configuration-provider-guide"><span>使用流程</span><ol><li><span>01</span>在服务商控制台获取密钥</li><li><span>02</span>填写默认模型并保存</li><li><span>03</span>前往上传或问答页面选择百炼</li></ol></div>
        </div>
        <footer><CircleStackIcon /><p><strong>保持向量空间一致</strong>百炼的文档与问题使用对应的 Embedding 模型，检索时请选择与入库相同的服务商。</p></footer>
      </section>
    </div>

    {loaded && <ConnectionPreview values={savedValues} />}

    <div className="configuration-bottom">
      <div><LockClosedIcon /><p><strong>配置保存后立即生效</strong><span>模型选择和连接状态不同；保存密钥后，请在实际上传或问答中确认服务可用。</span></p></div>
      <Link to="/guide/quick-start">阅读配置指南 <ArrowRightIcon /></Link>
    </div>
  </form>
}
