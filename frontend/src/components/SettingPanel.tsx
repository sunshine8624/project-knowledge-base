import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckIcon, InformationCircleIcon, Squares2X2Icon, SparklesIcon, ViewColumnsIcon } from './icons'
import { useAppStore } from '../store/appStore'
import ChunkingPreview from './ChunkingPreview'
import '../styles/configuration.css'

const chunkModes = [
  { value: 'sliding', label: '滑动窗口', desc: '固定 token 切分，用重叠片段保留衔接。', icon: ViewColumnsIcon },
  { value: 'semantic', label: '语义分块', desc: '让模型依据内容语义划分文本段落。', icon: SparklesIcon },
  { value: 'hybrid', label: '混合模式', desc: '当前沿用语义切分，超长裁剪待完善。', icon: Squares2X2Icon },
]

export default function SettingPanel({ usage = 'all' }: { usage?: 'upload' | 'chat' | 'all' }) {
  const store = useAppStore()
  const prefix = useId()
  const [editingCount, setEditingCount] = useState<string | null>(null)
  const showUpload = usage !== 'chat'
  const showQuery = usage !== 'upload'
  const parametersValid = Number.isInteger(store.chunkSize) && store.chunkSize >= 50 && store.chunkSize <= 5000 && Number.isInteger(store.overlap) && store.overlap >= 0 && store.overlap < store.chunkSize
  // The API validates these parameters even in semantic mode; keep invalid values editable.
  const hideSizeOverlap = store.chunkMode === 'semantic' && parametersValid

  return <div className={`configuration-panel configuration-panel-${usage}`}>
    {showUpload && <div className="configuration-group">
      <div className="configuration-group-heading"><span>分块策略</span><span>CHUNKING</span></div>
      <div className="configuration-modes" role="group" aria-label="选择文档分块策略">{chunkModes.map(mode => {
        const Icon = mode.icon
        return <button key={mode.value} type="button" aria-pressed={store.chunkMode === mode.value} onClick={() => store.setChunkMode(mode.value)} className={store.chunkMode === mode.value ? 'is-selected' : ''}><span className="configuration-mode-heading"><Icon /><strong>{mode.label}</strong>{store.chunkMode === mode.value && <CheckIcon className="configuration-mode-check" />}</span><span className="configuration-mode-description">{mode.desc}</span></button>
      })}</div>
      {store.chunkMode !== 'sliding' && <div className="configuration-inline-note"><InformationCircleIcon /><p>当前语义处理仅覆盖前 8000 个字符。{store.chunkMode === 'hybrid' && '混合模式尚未执行第二次裁剪。'}<Link to="/guide/ingestion#当前分块边界">查看边界</Link></p></div>}
      {!hideSizeOverlap && <div className="configuration-number-grid">
        <div className="configuration-field"><label htmlFor={`${prefix}-chunk-size`}>分块长度 <span>tokens</span></label><input id={`${prefix}-chunk-size`} type="number" min={50} max={5000} step={1} aria-invalid={!Number.isInteger(store.chunkSize) || store.chunkSize < 50 || store.chunkSize > 5000} value={store.chunkSize} onChange={event => store.setChunkSize(Number(event.target.value))} /><p>每个片段 50–5000 tokens</p></div>
        <div className="configuration-field"><label htmlFor={`${prefix}-overlap`}>重叠长度 <span>tokens</span></label><input id={`${prefix}-overlap`} type="number" min={0} step={1} max={Math.max(0, store.chunkSize - 1)} aria-invalid={!Number.isInteger(store.overlap) || store.overlap < 0 || store.overlap >= store.chunkSize} value={store.overlap} onChange={event => store.setOverlap(Number(event.target.value))} /><p>需小于分块长度，保留相邻上下文</p></div>
      </div>}
      <ChunkingPreview mode={store.chunkMode} size={store.chunkSize} overlap={store.overlap} />
    </div>}
    {showQuery && <div className="configuration-group configuration-query-group">
      <h2>检索设置</h2>
      <div className="configuration-query-row">
        <div><label htmlFor={`${prefix}-topk`}>最多参考几段资料</label><p id={`${prefix}-topk-hint`}>每次回答可参考 1–100 段原文。</p></div>
        <input id={`${prefix}-topk`} type="number" min={1} max={100} step={1} aria-describedby={`${prefix}-topk-hint`} value={editingCount ?? store.topK} onBlur={() => setEditingCount(null)} onChange={event => {
          const { value, valueAsNumber } = event.currentTarget
          setEditingCount(value)
          if (Number.isInteger(valueAsNumber) && valueAsNumber >= 1 && valueAsNumber <= 100) store.setTopK(valueAsNumber)
        }} />
      </div>
      <div className="configuration-query-row">
        <div><strong id={`${prefix}-rerank-label`}>优先参考最相关的内容</strong><p id={`${prefix}-rerank-hint`}>让模型再挑一次与问题最相关的段落，回答可能稍慢。</p></div>
        <button type="button" role="switch" aria-checked={store.useRerank} aria-labelledby={`${prefix}-rerank-label`} aria-describedby={`${prefix}-rerank-hint`} onClick={() => store.setUseRerank(!store.useRerank)} className={`configuration-switch ${store.useRerank ? 'is-on' : ''}`}><span /></button>
      </div>
    </div>}
  </div>
}
