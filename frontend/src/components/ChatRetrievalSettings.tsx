import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../store/appStore'
import { AdjustmentsHorizontalIcon } from './icons'
import SettingPanel from './SettingPanel'

export default function ChatRetrievalSettings() {
  const [open, setOpen] = useState(false)
  const topK = useAppStore(state => state.topK)
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismissOutside)
    return () => document.removeEventListener('pointerdown', dismissOutside)
  }, [open])

  return <div ref={wrapper} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}
    onKeyDown={event => { if (open && event.key === 'Escape') { setOpen(false); trigger.current?.focus() } }}>
    <button ref={trigger} type="button" className="knowledge-chat-tool" title="检索设置" aria-label="检索设置" aria-expanded={open} aria-controls="chat-retrieval-settings" onClick={() => setOpen(value => !value)}>
      <AdjustmentsHorizontalIcon /><span>检索设置</span><small>参考 {topK} 段</small>
    </button>
    <section id="chat-retrieval-settings" className="knowledge-chat-retrieval-settings" aria-label="检索设置" hidden={!open}>
      {open && <SettingPanel usage="chat" />}
    </section>
  </div>
}
