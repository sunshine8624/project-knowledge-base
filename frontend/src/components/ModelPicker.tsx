import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { ArrowPathIcon, ArrowUpRightIcon, CheckIcon, ChevronDownIcon, MagnifyingGlassIcon, XMarkIcon } from './icons'
import '../styles/model-picker.css'

interface ModelPickerProps {
  provider: string
  selected: string
  models: string[]
  defaultModel: string
  loading: boolean
  error: string
  disabled: boolean
  onProviderChange: (provider: string) => void
  onSelect: (model: string) => void
  onRefresh: () => void
}

const providers = [{ id: 'openai', label: 'OpenAI / 兼容接口', shortLabel: 'OpenAI' }, { id: 'bailian', label: '百炼', shortLabel: '百炼' }]

export default function ModelPicker({ provider, selected, models, defaultModel, loading, error, disabled, onProviderChange, onSelect, onRefresh }: ModelPickerProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [position, setPosition] = useState({ left: 0, top: 0, width: 328, maxHeight: 420, placement: 'above' })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const id = useId()
  const results = models.filter(model => model.toLowerCase().includes(query.trim().toLowerCase()))
  const providerLabel = providers.find(item => item.id === provider)?.label || provider
  const currentIndex = results.length ? Math.min(activeIndex, results.length - 1) : -1

  const close = useCallback((restoreFocus = false) => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  useEffect(() => { if (disabled) close() }, [disabled, close])

  useLayoutEffect(() => {
    if (!open) return
    const update = () => {
      const trigger = triggerRef.current
      const panel = panelRef.current
      if (!trigger || !panel) return
      const rect = trigger.getBoundingClientRect()
      const viewport = window.visualViewport
      const viewportTop = viewport?.offsetTop || 0
      const viewportLeft = viewport?.offsetLeft || 0
      const viewportWidth = viewport?.width || window.innerWidth
      const viewportHeight = viewport?.height || window.innerHeight
      const width = Math.min(328, viewportWidth - 24)
      const anchorTop = Math.min(rect.top, viewportTop + viewportHeight - 12)
      const anchorBottom = Math.max(rect.bottom, viewportTop + 12)
      const spaceAbove = anchorTop - viewportTop - 20
      const spaceBelow = viewportTop + viewportHeight - anchorBottom - 20
      const above = spaceAbove >= Math.min(360, spaceBelow)
      const available = Math.max(120, above ? spaceAbove : spaceBelow)
      const maxHeight = Math.min(436, available)
      const height = Math.min(panel.scrollHeight, maxHeight)
      const left = Math.max(viewportLeft + 12, Math.min(rect.right - width, viewportLeft + viewportWidth - width - 12))
      const top = above ? Math.max(viewportTop + 12, anchorTop - height - 9) : anchorBottom + 9
      setPosition(previous => previous.left === left && previous.top === top && previous.width === width && previous.maxHeight === maxHeight && previous.placement === (above ? 'above' : 'below') ? previous : { left, top, width, maxHeight, placement: above ? 'above' : 'below' })
    }
    update()
    const observer = new ResizeObserver(update)
    if (panelRef.current) observer.observe(panelRef.current)
    if (triggerRef.current) observer.observe(triggerRef.current)
    const onScroll = (event: Event) => { if (!panelRef.current?.contains(event.target as Node)) update() }
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', update)
    window.visualViewport?.addEventListener('resize', update)
    window.visualViewport?.addEventListener('scroll', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('scroll', update)
    }
  }, [open, loading, query, results.length, error])

  useEffect(() => {
    if (!open) return
    searchRef.current?.focus({ preventScroll: true })
    const outside = (event: PointerEvent | FocusEvent) => {
      const target = event.target as Node
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) close()
    }
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true) }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape, true)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); document.removeEventListener('keydown', escape, true) }
  }, [open, close])

  useEffect(() => {
    if (!open || currentIndex < 0) return
    const option = document.getElementById(`${id}-option-${currentIndex}`)
    const list = option?.parentElement
    if (!option || !list) return
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight
  }, [currentIndex, open, id])

  const choose = (model: string) => { onSelect(model); close(true) }
  const openPicker = () => {
    setQuery('')
    setActiveIndex(Math.max(0, models.indexOf(selected)))
    setOpen(true)
  }
  const navigate = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!results.length) return
      setActiveIndex(index => (Math.min(index, results.length - 1) + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
    }
    if (event.key === 'Enter') { event.preventDefault(); if (!loading && results[currentIndex]) choose(results[currentIndex]) }
  }

  return <>
    <button ref={triggerRef} type="button" className="composer-model-trigger" disabled={disabled} aria-label={`选择回答模型，当前${selected || '未选择'}，${providerLabel}`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? `${id}-panel` : undefined} title={`${providerLabel} · ${selected || '选择回答模型'}`} onClick={() => open ? close() : openPicker()} onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); openPicker() } }}>
      <span>{selected || (loading ? '加载模型…' : '选择模型')}</span><ChevronDownIcon aria-hidden="true" />
    </button>
    {open && createPortal(<div ref={panelRef} id={`${id}-panel`} className={`composer-model-popover opens-${position.placement}`} role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} style={{ left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight }}>
      <header className="composer-model-heading"><h2 id={`${id}-title`}>选择模型</h2><button type="button" aria-label="关闭模型选择" onClick={() => close(true)}><XMarkIcon /></button></header>
      <div className="composer-model-providers" role="group" aria-label="模型服务商">{providers.map(item => <button type="button" key={item.id} aria-pressed={provider === item.id} title={item.label} onClick={() => { onProviderChange(item.id); setQuery(''); setActiveIndex(0); searchRef.current?.focus() }}>{item.shortLabel}{provider === item.id && <CheckIcon />}</button>)}</div>
      <div className="composer-model-search"><MagnifyingGlassIcon /><input ref={searchRef} role="combobox" aria-label="搜索回答模型" aria-autocomplete="list" aria-expanded="true" aria-controls={`${id}-list`} aria-activedescendant={!loading && currentIndex >= 0 ? `${id}-option-${currentIndex}` : undefined} autoComplete="off" spellCheck={false} placeholder="搜索模型…" value={query} onChange={event => { setQuery(event.target.value); setActiveIndex(0) }} onKeyDown={navigate} />{query && <button type="button" aria-label="清除模型搜索" onClick={() => { setQuery(''); setActiveIndex(0); searchRef.current?.focus() }}><XMarkIcon /></button>}</div>
      <div className="composer-model-list-label"><span>{providerLabel}</span><small aria-live="polite">{loading ? '加载中' : `${results.length} 个模型`}</small></div>
      <div id={`${id}-list`} className="composer-model-list" role="listbox" aria-label="回答模型" aria-busy={loading}>
        {loading ? <div className="composer-model-state" role="status"><ArrowPathIcon className="composer-model-spinning" /><span>正在获取可用模型…</span></div> : results.map((model, index) => <button key={model} id={`${id}-option-${index}`} type="button" role="option" aria-selected={selected === model} tabIndex={-1} className={`composer-model-option ${index === currentIndex ? 'is-highlighted' : ''}`} onPointerMove={() => setActiveIndex(index)} onClick={() => choose(model)}><span title={model}>{model}</span>{model === defaultModel && <small>默认</small>}{selected === model ? <CheckIcon aria-hidden="true" /> : <i />}</button>)}
        {!loading && !results.length && <div className="composer-model-state"><span>{query ? '没有匹配的模型' : error ? '暂时无法获取模型' : '还没有可用模型'}</span><small>{query ? '试试其他名称或切换服务商' : '在 API 配置中设置默认模型后刷新'}</small></div>}
      </div>
      {error && !loading && <p className="composer-model-error" role="status">模型列表加载失败{selected ? '，仍可使用已选模型。' : '，请检查 API 配置后重试。'}</p>}
      <footer className="composer-model-footer"><Link to="/settings" onClick={() => close()}>API 配置 <ArrowUpRightIcon /></Link><button type="button" disabled={loading} aria-label="刷新可用模型" onClick={onRefresh}><ArrowPathIcon className={loading ? 'composer-model-spinning' : ''} />刷新</button></footer>
    </div>, document.body)}
  </>
}
