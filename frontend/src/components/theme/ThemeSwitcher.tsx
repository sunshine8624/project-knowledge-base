import { MoonIcon, SunIcon } from '@heroicons/react/24/outline'
import { useTheme } from './ThemeProvider'

export default function ThemeSwitcher() {
  const { resolvedTheme, setMode } = useTheme()
  const isDark = resolvedTheme === 'dark'
  const Icon = isDark ? SunIcon : MoonIcon
  const label = isDark ? '切换到浅色模式' : '切换到深色模式'
  return <div className="theme-switcher"><button className="theme-switcher-trigger" type="button" aria-label={label} title={label} onClick={() => setMode(isDark ? 'light' : 'dark')}><Icon /></button></div>
}
