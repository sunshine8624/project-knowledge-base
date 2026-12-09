import { useId } from 'react'
import { ChevronRightIcon, PauseIcon, PlayIcon } from '@heroicons/react/24/outline'
import { useMotionPlayback } from '../hooks/useMotionPlayback'
import '../styles/ingestion-motion.css'

const sampleLength = 2000

export default function ChunkingPreview({ mode, size, overlap }: { mode: string; size: number; overlap: number }) {
  const valid = Number.isInteger(size) && size >= 50 && size <= 5000 && Number.isInteger(overlap) && overlap >= 0 && overlap < size
  const stride = valid ? size - overlap : 1
  const count = valid ? Math.max(1, Math.ceil(Math.max(0, sampleLength - size) / stride) + 1) : 1
  const motion = useMotionPlayback(mode === 'sliding' ? count : 1, 2400)
  const titleId = useId()
  const start = motion.step * stride
  const end = Math.min(sampleLength, start + size)
  const left = valid ? start / sampleLength * 100 : 0
  const width = valid ? (end - start) / sampleLength * 100 : 0
  const overlapWidth = valid && motion.step > 0 ? Math.min(overlap, end - start) / sampleLength * 100 : 0
  const firstVisible = Math.max(0, Math.min(motion.step - 1, count - 3))
  const windows = Array.from({ length: Math.min(3, count) }, (_, index) => firstVisible + index)

  return <section ref={motion.ref} className={`chunk-preview ${mode !== 'sliding' ? 'is-semantic' : ''} ${motion.playing ? 'is-playing' : ''}`} aria-labelledby={titleId}>
    <div className="chunk-preview-heading"><span id={titleId}>分块效果预览</span>{mode === 'sliding' && valid && count > 1 && <button type="button" onClick={motion.toggle} disabled={motion.reducedMotion} aria-pressed={motion.requested && !motion.reducedMotion} aria-label={motion.requested ? '暂停分块窗口演示' : '播放分块窗口演示'}>{motion.requested && !motion.reducedMotion ? <PauseIcon /> : <PlayIcon />}{motion.reducedMotion ? '静态预览' : motion.requested ? '暂停' : '播放'}</button>}</div>
    {mode === 'sliding' ? valid ? <>
      <div className="chunk-preview-scale"><span>示例文档</span><span>{sampleLength.toLocaleString()} tokens</span></div>
      <div className="chunk-preview-track" aria-hidden="true"><div className="chunk-preview-window" style={{ left: `${left}%`, width: `${width}%` }} /><div className="chunk-preview-overlap" style={{ left: `${left}%`, width: `${overlapWidth}%` }} />{Array.from({ length: 20 }, (_, index) => <i key={index} />)}</div>
      <div className="chunk-preview-current"><span>窗口 {motion.step + 1} / {count}</span><strong>{start.toLocaleString()} → {end.toLocaleString()}</strong><button type="button" onClick={() => motion.select((motion.step + 1) % count)} disabled={count <= 1} aria-label="查看下一个分块窗口"><ChevronRightIcon /></button></div>
      <div className="chunk-preview-ranges" role="group" aria-label="选择示例分块">{windows.map(index => {
        const from = index * stride, to = Math.min(sampleLength, from + size)
        return <button type="button" key={index} aria-pressed={motion.step === index} aria-label={`示例分块 ${index + 1}，范围 ${from} 到 ${to} tokens`} onClick={() => motion.select(index)}><span>{String(index + 1).padStart(2, '0')}</span><span className="chunk-preview-range-track"><i style={{ left: `${from / sampleLength * 100}%`, width: `${(to - from) / sampleLength * 100}%` }} /></span></button>
      })}</div>
      <p className="chunk-preview-note">比例示意，非真实文档分词。{overlap ? `相邻窗口保留 ${overlap.toLocaleString()} tokens 上下文。` : '当前窗口没有重叠内容。'}</p>
    </> : <p className="chunk-preview-note is-invalid">分块长度需为 50–5000 的整数；重叠长度需为小于分块长度的非负整数。</p> : <>
      <div className="chunk-preview-semantic" key={mode} aria-label="示例语义分组"><div><i /><span>背景与目标</span><small>按完整主题组织</small></div><div><i /><span>操作与规则</span><small>保留段落语义</small></div><div><i /><span>示例与说明</span><small>由模型判断边界</small></div></div>
      <p className="chunk-preview-note">示例分组，实际边界由模型返回。当前仅处理前 8000 个字符。{mode === 'hybrid' && '混合模式尚未追加滑动窗口裁剪。'}</p>
    </>}
  </section>
}
