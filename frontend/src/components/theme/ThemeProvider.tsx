import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'
const storageKey = 'kbase-theme'
export function isThemeMode(value: unknown): value is ThemeMode { return value === 'light' || value === 'dark' || value === 'system' }
export function resolveTheme(mode: ThemeMode, systemDark: boolean): ResolvedTheme { return mode === 'system' ? systemDark ? 'dark' : 'light' : mode }
function readTheme(): ThemeMode {
  try { const value = localStorage.getItem(storageKey); return isThemeMode(value) ? value : 'light' } catch { return 'light' }
}
const ThemeContext = createContext<{ mode: ThemeMode; resolvedTheme: ResolvedTheme; setMode: (mode: ThemeMode) => void }>({ mode: 'light', resolvedTheme: 'light', setMode: () => {} })

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(readTheme)
  const [systemDark, setSystemDark] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  const resolvedTheme = resolveTheme(mode, systemDark)

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
    document.documentElement.dataset.themeMode = mode
    try { localStorage.setItem(storageKey, mode) } catch { /* Theme still works when browser storage is disabled. */ }
  }, [mode, resolvedTheme])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystemDark(media.matches)
    const sync = (event: StorageEvent) => { if (event.key === storageKey || event.key === null) setMode(readTheme()) }
    update()
    media.addEventListener('change', update)
    window.addEventListener('storage', sync)
    return () => { media.removeEventListener('change', update); window.removeEventListener('storage', sync) }
  }, [])

  const value = useMemo(() => ({ mode, resolvedTheme, setMode }), [mode, resolvedTheme])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)
