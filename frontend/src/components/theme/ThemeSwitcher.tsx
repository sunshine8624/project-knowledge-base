import { useEffect, useRef } from 'react'
import { CheckIcon, ComputerDesktopIcon, MoonIcon, SunIcon } from '@heroicons/react/24/outline'
import { useTheme, type ThemeMode } from './ThemeProvider'

const options: { id: ThemeMode; label: string; Icon: typeof SunIcon }[] = [
  { id: 'light', label: '浅色', Icon: SunIcon },
  { id: 'dark', label: '深色', Icon: MoonIcon },
  { id: 'system', label: '跟随系统', Icon: ComputerDesktopIcon },
]

export default function ThemeSwitcher() {
  const { mode, resolvedTheme, setMode } = useTheme()
  const menuRef = useRef<HTMLDetailsElement>(null)
  const isDark = resolvedTheme === 'dark'
  const Icon = isDark ? SunIcon : MoonIcon
  useEffect(() => {
    const close = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) menuRef.current?.removeAttribute('open') }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])

  return <details ref={menuRef} className="theme-switcher theme-switcher-dropdown" onKeyDown={event => { if (event.key === 'Escape') { menuRef.current?.removeAttribute('open'); menuRef.current?.querySelector('summary')?.focus() } }}>
    <summary className="theme-switcher-trigger" aria-label="切换界面主题" title="切换界面主题"><Icon width={16} height={16} /></summary>
    <div className="theme-switcher-menu" role="group" aria-label="界面主题">{options.map(({ id, label, Icon: OptionIcon }) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => { setMode(id); menuRef.current?.removeAttribute('open'); menuRef.current?.querySelector('summary')?.focus() }}><OptionIcon width={16} height={16} /><span>{label}</span>{mode === id && <CheckIcon width={14} height={14} />}</button>)}</div>
  </details>
}
