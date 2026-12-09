import { useId } from 'react'
import { Link } from 'react-router-dom'
import { AdjustmentsHorizontalIcon, CheckIcon, InformationCircleIcon, Squares2X2Icon, SparklesIcon, ViewColumnsIcon } from './icons'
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
      <div className="configuration-group-heading"><span><AdjustmentsHorizontalIcon />检索设置</span><span>RETRIEVAL</span></div>
      <div className="configuration-query-fields">
        <div className="configuration-field"><label htmlFor={`${prefix}-topk`}>引用片段上限 <span>Top K</span></label><input id={`${prefix}-topk`} type="number" min={1} max={100} value={store.topK} onChange={event => store.setTopK(Number(event.target.value))} /><p>提供给回答模型的检索片段数，最多 100 个</p></div>
        <div className="configuration-rerank"><div><strong id={`${prefix}-rerank-label`}>结果重排</strong><span>使用聊天模型尝试精排候选片段</span></div><button type="button" role="switch" aria-checked={store.useRerank} aria-labelledby={`${prefix}-rerank-label`} onClick={() => store.setUseRerank(!store.useRerank)} className={`configuration-switch ${store.useRerank ? 'is-on' : ''}`}><span /></button><small>{store.useRerank ? '已开启' : '已关闭'}</small></div>
      </div>
    </div>}
  </div>
}
