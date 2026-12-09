import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowsPointingOutIcon, MinusIcon, PlusIcon, XMarkIcon } from '@heroicons/react/24/outline'

function FigureDialog({ title, children, toolbar, onClose }: { title: string; children: ReactNode; toolbar?: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [scale, setScale] = useState(1)
  const titleId = useId()
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { element?.close() }
  }, [])

  return createPortal(
    <dialog ref={dialog} aria-labelledby={titleId} className="guide-figure-dialog" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <header>
        <h2 id={titleId}>{title}</h2>
        <div className="guide-figure-actions">
          <button type="button" aria-label="缩小图表" disabled={scale <= 0.5} onClick={() => setScale(value => Math.max(0.5, value - 0.25))}><MinusIcon /></button>
          <button type="button" className="guide-zoom-reset" aria-label="重置图表缩放" onClick={() => setScale(1)}>{Math.round(scale * 100)}%</button>
          <button type="button" aria-label="放大图表" disabled={scale >= 3} onClick={() => setScale(value => Math.min(3, value + 0.25))}><PlusIcon /></button>
          <button type="button" aria-label="关闭图表" onClick={onClose}><XMarkIcon /></button>
        </div>
      </header>
      {toolbar}
      <div className="guide-figure-dialog-scroll">
        <div className="guide-figure-dialog-content" style={{ width: `${scale * 100}%` }}>{children}</div>
      </div>
      <footer>使用 + / − 调整大小，滚动查看细节 · Esc 关闭</footer>
    </dialog>,
    document.body,
  )
}

export default function GuideFigure({ title, children, kind = 'diagram', toolbar }: { title: string; children: ReactNode; kind?: 'diagram' | 'image'; toolbar?: ReactNode }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <div className={`guide-figure guide-figure-${kind}`}>
      <div className="guide-figure-heading"><span><small>{kind === 'diagram' ? 'DIAGRAM' : 'ILLUSTRATION'}</small>{title}</span><button type="button" onClick={() => setExpanded(true)} aria-label={`放大图表：${title}`}><ArrowsPointingOutIcon />放大查看</button></div>
      {toolbar}
      <button type="button" className="guide-figure-preview" onClick={() => setExpanded(true)} aria-label={`打开图表：${title}`}>{children}</button>
      {expanded && <FigureDialog title={title} toolbar={toolbar} onClose={() => setExpanded(false)}>{children}</FigureDialog>}
    </div>
  )
}
