import { useEffect, useState } from 'react'
import { getAvailableModels, getSettings, getErrorMessage } from '../api/ragApi'
import { useAppStore } from '../store/appStore'
import ModelPicker, { type ModelGroup } from './ModelPicker'

export default function ModelSelector({ sessionId, disabled = false }: { sessionId: string; disabled?: boolean }) {
  const choice = useAppStore(state => state.chatSessions.find(session => session.id === sessionId)?.chatModel)
  const setModel = useAppStore(state => state.setChatModel)
  const [defaultProvider, setDefaultProvider] = useState('openai')
  const [groups, setGroups] = useState<ModelGroup[]>([])
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let cancelled = false
    const providers = ['openai', 'bailian']
    setGroups(providers.map(id => ({ provider: id, label: id === 'bailian' ? '通义千问 · 百炼' : 'OpenAI / 兼容接口', models: [], defaultModel: '', loading: true, error: '' })))
    const settings = getSettings().then(data => {
      if (!cancelled) {
        setDefaultProvider(data.default_model_provider)
        // Display the saved default immediately, even while model discovery is slow.
        setGroups(previous => previous.map(group => {
          const defaultModel = group.provider === 'bailian' ? data.bailian_chat_model : data.openai_chat_model
          return { ...group, defaultModel, models: Array.from(new Set([defaultModel, ...group.models].filter(Boolean))) }
        }))
      }
      return data
    })
    providers.forEach(id => {
      Promise.allSettled([settings, getAvailableModels(id)]).then(([settingsResult, modelsResult]) => {
        if (cancelled) return
        const defaultModel = (modelsResult.status === 'fulfilled'
          ? modelsResult.value.chat_model
          : settingsResult.status === 'fulfilled'
            ? id === 'bailian' ? settingsResult.value.bailian_chat_model : settingsResult.value.openai_chat_model
            : '') || ''
        const currentChoice = useAppStore.getState().chatSessions.find(session => session.id === sessionId)?.chatModel
        const existing = currentChoice?.provider === id ? currentChoice.model : ''
        const available = modelsResult.status === 'fulfilled' ? modelsResult.value.models.filter(model => !/embedding|rerank|livetranslate|(?:^|[-/])(?:image|video|speech|audio|realtime|asr|tts|stt|s2s)(?:[-/]|$)/i.test(model)) : []
        setGroups(previous => previous.map(group => group.provider === id ? { ...group, defaultModel, models: Array.from(new Set([existing, defaultModel, ...available].filter(Boolean))), loading: false, error: modelsResult.status === 'rejected' ? `模型列表加载失败：${getErrorMessage(modelsResult.reason)}` : '' } : group))
      })
    })
    return () => { cancelled = true }
  }, [refresh, sessionId])

  const provider = choice?.provider || defaultProvider
  const activeGroup = groups.find(group => group.provider === provider)
  const selected = choice?.model || activeGroup?.defaultModel || ''
  const options = Array.from(new Set([selected, ...(activeGroup?.models || [])].filter(Boolean)))
  return <ModelPicker provider={provider} selected={selected} models={options} defaultModel={activeGroup?.defaultModel || ''} loading={!groups.length || groups.every(group => group.loading)} error={activeGroup?.error || ''} disabled={disabled} modelGroups={groups} onProviderChange={() => {}} onSelect={(model, targetProvider) => {
    const target = targetProvider || provider
    const followsDefault = target === defaultProvider && model === groups.find(group => group.provider === defaultProvider)?.defaultModel
    setModel(sessionId, followsDefault ? undefined : { provider: target, model })
  }} onRefresh={() => setRefresh(value => value + 1)} footerHint={choice ? '仅切换回答模型 · 检索继续使用默认向量配置' : '当前跟随 API 默认模型 · 可随时切换'} />
}
