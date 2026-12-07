import { useState, useEffect } from 'react'
import { getSettings, saveSettings, getErrorMessage } from '../api/ragApi'

const inputClass = 'w-full bg-white text-gray-900 border border-gray-300 rounded-lg px-3 py-2.5 text-sm outline-none focus-visible:border-blue-500 focus-visible:ring-1 focus-visible:ring-blue-500 transition-colors ease-out font-mono'
const labelClass = 'block text-sm font-medium text-gray-700 mb-1.5'

export default function SettingsPage() {
  const [openaiKey, setOpenaiKey] = useState('')
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState('')
  const [openaiChatModel, setOpenaiChatModel] = useState('')
  const [bailianKey, setBailianKey] = useState('')
  const [bailianChatModel, setBailianChatModel] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    getSettings().then(data => {
      setOpenaiKey(data.openai_api_key)
      setOpenaiBaseUrl(data.openai_base_url)
      setOpenaiChatModel(data.openai_chat_model)
      setBailianKey(data.bailian_api_key)
      setBailianChatModel(data.bailian_chat_model)
    }).catch(error => setMessage({ type: 'error', text: `加载配置失败: ${getErrorMessage(error)}` }))
  }, [])

  const handleSave = async () => {
    setSaving(true)
    setMessage(null)
    try {
      await saveSettings({
        openai_api_key: openaiKey,
        openai_base_url: openaiBaseUrl,
        openai_chat_model: openaiChatModel,
        bailian_api_key: bailianKey,
        bailian_chat_model: bailianChatModel,
      })
      setMessage({ type: 'success', text: '配置已保存' })
      // 重新加载脱敏后的值
      const data = await getSettings()
      setOpenaiKey(data.openai_api_key)
      setOpenaiBaseUrl(data.openai_base_url)
      setOpenaiChatModel(data.openai_chat_model)
      setBailianKey(data.bailian_api_key)
      setBailianChatModel(data.bailian_chat_model)
    } catch (e: any) {
      setMessage({ type: 'error', text: `保存失败: ${getErrorMessage(e)}` })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-2xl">
      <h2 className="text-lg font-semibold text-gray-900 mb-6">API 与默认模型配置</h2>

      <div className="space-y-6">
        {/* OpenAI */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm space-y-4">
          <h3 className="text-sm font-semibold text-gray-900">OpenAI</h3>

          <div>
            <label htmlFor="openai-key" className={labelClass}>API Key</label>
            <input
              id="openai-key"
              type="text"
              value={openaiKey}
              onChange={e => setOpenaiKey(e.target.value)}
              placeholder="sk-..."
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="openai-url" className={labelClass}>Base URL</label>
            <input
              id="openai-url"
              type="text"
              value={openaiBaseUrl}
              onChange={e => setOpenaiBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1"
              className={inputClass}
            />
            <p className="text-xs text-gray-400 mt-1">留空则使用默认地址，可填写兼容 OpenAI 接口的代理地址</p>
          </div>

          <div>
            <label htmlFor="openai-chat-model" className={labelClass}>默认聊天模型 ID</label>
            <input id="openai-chat-model" type="text" value={openaiChatModel} onChange={e => setOpenaiChatModel(e.target.value)} placeholder="例如 gpt-6.1-sol" className={inputClass} />
            <p className="text-xs text-gray-500 mt-1">填写服务商支持的准确模型 ID。上传文档和知识问答页面均可单独选择模型。</p>
          </div>
          <p className="text-xs text-gray-500 leading-relaxed">文档入库和检索还需要向量模型 text-embedding-3-small（1536 维）。请确认此 API Key 和地址也支持该模型，聊天模型不能用于生成向量。</p>
        </div>

        {/* 百炼 / 通义千问 */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm space-y-4">
          <h3 className="text-sm font-semibold text-gray-900">通义千问（百炼）</h3>

          <div>
            <label htmlFor="bailian-key" className={labelClass}>API Key</label>
            <input
              id="bailian-key"
              type="text"
              value={bailianKey}
              onChange={e => setBailianKey(e.target.value)}
              placeholder="sk-..."
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="bailian-chat-model" className={labelClass}>默认聊天模型 ID</label>
            <input id="bailian-chat-model" type="text" value={bailianChatModel} onChange={e => setBailianChatModel(e.target.value)} placeholder="qwen-plus" className={inputClass} />
          </div>
        </div>

        {/* Save */}
        <div className="flex items-center gap-3">
          <button
            onClick={handleSave}
            disabled={saving}
            className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ease-out outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              saving
                ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                : 'bg-blue-600 text-white hover:bg-blue-700 active:scale-95'
            }`}
          >
            {saving ? '保存中...' : '保存配置'}
          </button>
          {message && (
            <span className={`text-sm ${message.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>
              {message.text}
            </span>
          )}
        </div>
      </div>

      <p className="text-xs text-gray-400 mt-6">
        配置保存在 settings.json 中，优先级高于环境变量。Docker 部署使用配置数据卷持久保存。修改后立即生效，无需重启服务。
      </p>
    </div>
  )
}
