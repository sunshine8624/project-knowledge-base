import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { ArrowPathIcon, ArrowUpRightIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, MagnifyingGlassIcon, XMarkIcon } from './icons'
import '../styles/model-picker.css'

export interface ModelGroup {
  provider: string
  label: string
  models: string[]
  defaultModel: string
  loading: boolean
  error: string
}

interface ModelPickerProps {
  provider: string
  selected: string
  models: string[]
  defaultModel: string
  loading: boolean
  error: string
  disabled: boolean
  onProviderChange: (provider: string) => void
  onSelect: (model: string, provider?: string) => void
  onRefresh: () => void
  fixedProvider?: boolean
  variant?: 'composer' | 'field'
  label?: string
  refreshable?: boolean
  triggerId?: string
  footerHint?: string
  modelDescriptions?: Record<string, string>
  allowCustomModel?: boolean
  modelGroups?: ModelGroup[]
}

const providers = [{ id: 'openai', label: 'OpenAI / 兼容接口', shortLabel: 'OpenAI' }, { id: 'bailian', label: '百炼', shortLabel: '百炼' }]

export default function ModelPicker({ provider, selected, models, defaultModel, loading, error, disabled, onProviderChange, onSelect, onRefresh, fixedProvider = false, variant = 'composer', label = '回答模型', refreshable = true, triggerId, footerHint, modelDescriptions, allowCustomModel = false, modelGroups }: ModelPickerProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const [position, setPosition] = useState({ left: 0, top: 0, width: 328, maxHeight: 420, placement: 'above' })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const id = useId()
  const grouped = !fixedProvider && Boolean(modelGroups?.length)
  const allEntries = grouped ? modelGroups!.flatMap(group => group.models.map(model => ({ model, provider: group.provider, defaultModel: group.defaultModel, label: group.label }))) : models.map(model => ({ model, provider, defaultModel, label: provider }))
  const matchingEntries = allEntries.filter(entry => `${entry.model} ${entry.label}`.toLowerCase().includes(query.trim().toLowerCase()))
  const results = matchingEntries.filter(entry => !grouped || !collapsedGroups[entry.provider])
  const customModel = allowCustomModel && query.trim() && !models.includes(query.trim()) ? query.trim() : ''
  if (customModel) results.push({ model: customModel, provider, defaultModel, label: provider })
  const providerLabel = providers.find(item => item.id === provider)?.label || provider
  const currentIndex = results.length ? Math.min(activeIndex, results.length - 1) : -1

  const close = useCallback((restoreFocus = false) => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  useEffect(() => { if (disabled) close() }, [disabled, close])

  useLayoutEffect(() => {
    if (!open || variant === 'field') return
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
      const maxHeight = Math.min(400, available)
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
  }, [open, loading, query, results.length, error, variant])

  useLayoutEffect(() => {
    // Form menus expand in the scrollable form so they always open downwards.
    if (open && variant === 'field') panelRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  }, [open, loading, variant])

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
    const list = option?.closest<HTMLElement>('.composer-model-list')
    if (!option || !list) return
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight
  }, [currentIndex, open, id])

  const choose = (entry: typeof results[number]) => {
    if (entry.provider !== provider) onProviderChange(entry.provider)
    onSelect(entry.model, entry.provider)
    close(true)
  }
  const openPicker = () => {
    setQuery('')
    setCollapsedGroups(Object.fromEntries((modelGroups || []).map(group => [group.provider, group.provider !== provider])))
    const selectedEntries = grouped ? allEntries.filter(entry => entry.provider === provider) : allEntries
    setActiveIndex(Math.max(0, selectedEntries.findIndex(entry => entry.model === selected)))
    setOpen(true)
  }

  const renderOption = (entry: typeof results[number]) => {
    const index = results.indexOf(entry)
    return <button key={`${entry.provider}:${entry.model}`} id={`${id}-option-${index}`} type="button" role="option" aria-label={grouped ? `${entry.label} · ${entry.model}` : undefined} aria-selected={provider === entry.provider && selected === entry.model} tabIndex={-1} className={`composer-model-option ${index === currentIndex ? 'is-highlighted' : ''}`} onPointerMove={() => setActiveIndex(index)} onClick={() => choose(entry)}><span title={entry.model}>{entry.model === customModel ? `使用「${entry.model}」` : entry.model}</span>{entry.model === customModel && <small>自定义</small>}{modelDescriptions?.[entry.model] && <small>{modelDescriptions[entry.model]}</small>}{entry.model === entry.defaultModel && <small>默认</small>}{provider === entry.provider && selected === entry.model ? <CheckIcon aria-hidden="true" /> : <i />}</button>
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

  const panel = <div ref={panelRef} id={`${id}-panel`} className={`composer-model-popover ${variant === 'field' ? 'is-field opens-below' : `opens-${position.placement}`}`} role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} style={variant === 'field' ? undefined : { left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight }}>
      <header className="composer-model-heading"><h2 id={`${id}-title`}>选择{label}</h2><button type="button" aria-label="关闭模型选择" onClick={() => close(true)}><XMarkIcon /></button></header>
      <div className="composer-model-search"><MagnifyingGlassIcon /><input ref={searchRef} role="combobox" aria-label={`搜索${label}`} aria-autocomplete="list" aria-expanded="true" aria-controls={`${id}-list`} aria-activedescendant={!loading && currentIndex >= 0 ? `${id}-option-${currentIndex}` : undefined} autoComplete="off" spellCheck={false} maxLength={allowCustomModel ? 200 : undefined} placeholder={grouped ? '搜索所有服务商的模型…' : '搜索模型…'} value={query} onChange={event => { setQuery(event.target.value); setActiveIndex(0); if (grouped) setCollapsedGroups({}) }} onKeyDown={navigate} />{query && <button type="button" aria-label="清除模型搜索" onClick={() => { setQuery(''); setActiveIndex(0); searchRef.current?.focus() }}><XMarkIcon /></button>}</div>
      <div className="composer-model-list-label"><span>{grouped ? '按服务商分组' : providerLabel}</span><small aria-live="polite">{loading ? '加载中' : `${grouped ? matchingEntries.length : results.length} 个模型`}</small></div>
      <div id={`${id}-list`} className="composer-model-list" role="listbox" aria-label={label} aria-busy={loading}>
        {loading ? <div className="composer-model-state" role="status"><ArrowPathIcon className="composer-model-spinning" /><span>正在获取可用模型…</span></div> : grouped ? modelGroups!.map(group => {
          const matches = matchingEntries.filter(entry => entry.provider === group.provider)
          if (query.trim() && !matches.length) return null
          const expanded = !collapsedGroups[group.provider]
          return <div key={group.provider} className="composer-model-group" role="group" aria-label={group.label}><button type="button" className="composer-model-group-label" aria-expanded={expanded} aria-controls={`${id}-group-${group.provider}`} onClick={() => { setCollapsedGroups(previous => ({ ...previous, [group.provider]: expanded })); setActiveIndex(0) }}><ChevronRightIcon /><strong>{group.label}</strong><span>{group.loading ? '加载中' : `${matches.length} 个`}</span></button><div id={`${id}-group-${group.provider}`} hidden={!expanded}>{expanded && matches.map(renderOption)}{group.error && <p className="composer-model-group-state">列表加载失败，可使用已保存模型或刷新重试</p>}{group.loading && <p className="composer-model-group-state">正在加载模型…</p>}</div></div>
        }) : results.map(renderOption)}
        {!loading && !(grouped ? matchingEntries : results).length && <div className="composer-model-state"><span>{query ? '没有匹配的模型' : error ? '暂时无法获取模型' : '还没有可用模型'}</span><small>{query ? '试试其他模型或服务商名称' : '在 API 配置中设置默认模型后刷新'}</small></div>}
      </div>
      {error && !loading && !grouped && <p className="composer-model-error" role="status">模型列表加载失败{selected ? '，仍可使用已选模型。' : '，请检查 API 配置后重试。'}</p>}
      <footer className="composer-model-footer">{variant === 'field' ? <span>{footerHint || (refreshable ? '使用已保存的连接获取模型' : '当前已接入的向量模型')}</span> : <Link to="/settings" onClick={() => close()}>API 配置 <ArrowUpRightIcon /></Link>}{refreshable && <button type="button" disabled={loading} aria-label="刷新可用模型" onClick={onRefresh}><ArrowPathIcon className={loading ? 'composer-model-spinning' : ''} />刷新</button>}</footer>
    </div>

  return <>
    <button ref={triggerRef} id={triggerId} type="button" className={`composer-model-trigger ${variant === 'field' ? 'is-field' : ''}`} disabled={disabled} aria-label={`选择${label}，当前${selected || '未选择'}，${providerLabel}`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? `${id}-panel` : undefined} title={`${providerLabel} · ${selected || `选择${label}`}`} onClick={() => open ? close() : openPicker()} onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); openPicker() } }}>
      <span>{selected || (loading ? '加载模型…' : '选择模型')}</span><ChevronDownIcon aria-hidden="true" />
    </button>
    {open && (variant === 'field' ? panel : createPortal(panel, triggerRef.current?.closest('dialog') || document.body))}
  </>
}
