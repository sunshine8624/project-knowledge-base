import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { InformationCircleIcon } from './icons'
import { getSettings, getErrorMessage, type AppSettings } from '../api/ragApi'
import { useAppStore } from '../store/appStore'
import '../styles/configuration.css'

export default function DefaultModelSummary() {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [error, setError] = useState('')
  const chunkMode = useAppStore(state => state.chunkMode)

  useEffect(() => {
    let cancelled = false
    const load = () => getSettings().then(values => {
      if (!cancelled) { setSettings(values); setError('') }
    }).catch(reason => { if (!cancelled) setError(getErrorMessage(reason)) })
    void load()
    window.addEventListener('focus', load)
    return () => { cancelled = true; window.removeEventListener('focus', load) }
  }, [])

  const provider = settings?.default_model_provider === 'bailian' ? 'bailian' : 'openai'
  const providerName = provider === 'bailian' ? '通义千问 · 百炼' : 'OpenAI / 兼容接口'
  const model = settings?.[`${provider}_chat_model`]
  const embedding = settings?.[`${provider}_embedding_model`]
  const dimension = settings?.[`${provider}_embedding_dimension`]

  return <div className="configuration-default-model-summary">
    {error ? <p role="status">暂时无法读取默认配置：{error}。<Link to="/settings">前往 API 配置</Link></p> : !settings ? <p role="status">正在读取全局默认配置…</p> : <>
      <dl><div><dt>默认服务商</dt><dd>{providerName}</dd></div><div><dt>分块分析模型</dt><dd>{chunkMode === 'sliding' ? '滑动窗口无需聊天模型' : model || '尚未设置'}</dd></div><div><dt>图片理解模型</dt><dd>{settings[`${provider}_vision_model`] || '尚未设置'}</dd></div><div><dt>向量模型</dt><dd>{embedding} <small>{dimension} 维</small></dd></div></dl>
      <p className="configuration-default-model-note"><InformationCircleIcon /><span>PDF 中的图片和扫描页会自动识别并参与检索，无需另写描述。图片理解使用默认服务的视觉模型。</span></p>
    </>}
  </div>
}
