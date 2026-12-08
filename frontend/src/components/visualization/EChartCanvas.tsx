import { useEffect, useRef, useState } from 'react'
import type { EChartsCoreOption, EChartsType } from 'echarts/core'
import { useTheme } from '../theme/ThemeProvider'
import { readChartTokens, themeChartOption } from './chart-theme'
import '../../styles/charts.css'

export interface ChartClickEvent {
  name?: string
  dataIndex?: number
  seriesType?: string
  componentType?: string
  dataType?: string
  data?: unknown
  value?: unknown
}

interface EChartCanvasProps {
  option: EChartsCoreOption
  ariaLabel: string
  className?: string
  onClick?: (event: ChartClickEvent) => void
}

let engine: Promise<typeof import('./echarts-engine')> | undefined

function chartOptions(option: EChartsCoreOption, label: string, reducedMotion: boolean): EChartsCoreOption {
  const tooltip = typeof option.tooltip === 'object' && option.tooltip !== null && !Array.isArray(option.tooltip) ? option.tooltip : {}
  const aria = typeof option.aria === 'object' && option.aria !== null ? option.aria : {}
  return {
    textStyle: { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif', color: '#344054', fontSize: 13 },
    animationDuration: 420,
    animationDurationUpdate: 250,
    ...option,
    // SVG-based tooltips keep all labels in text nodes instead of interpolated HTML.
    tooltip: { confine: true, ...tooltip, renderMode: 'richText' },
    aria: { enabled: true, ...aria, label: { description: label } },
    animation: reducedMotion ? false : option.animation !== false,
  }
}

export default function EChartCanvas({ option, ariaLabel, className = '', onClick }: EChartCanvasProps) {
  const { resolvedTheme } = useTheme()
  const hostRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<EChartsType>()
  const optionRef = useRef(option)
  const labelRef = useRef(ariaLabel)
  const clickRef = useRef(onClick)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  optionRef.current = option
  labelRef.current = ariaLabel
  clickRef.current = onClick

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let active = true
    let loaded: typeof import('./echarts-engine') | undefined
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    setLoading(true)
    setError(false)

    const render = () => {
      if (!active || !loaded || !host.clientWidth || !host.clientHeight) return
      try {
        if (!chartRef.current) {
          const chart = loaded.init(host, undefined, { renderer: 'svg' })
          chartRef.current = chart
          chart.on('click', (event: unknown) => clickRef.current?.(event as ChartClickEvent))
        }
        chartRef.current.setOption(themeChartOption(chartOptions(optionRef.current, labelRef.current, motion.matches), readChartTokens(host)), { notMerge: true })
        setLoading(false)
        setError(false)
      } catch {
        setLoading(false)
        setError(true)
      }
    }
    const observer = new ResizeObserver(() => {
      if (!active) return
      if (chartRef.current) chartRef.current.resize()
      else render()
    })
    observer.observe(host)
    motion.addEventListener('change', render)
    engine ??= import('./echarts-engine').catch(reason => { engine = undefined; throw reason })
    engine.then(module => { if (active) { loaded = module; render() } }).catch(() => {
      if (active) { setLoading(false); setError(true) }
    })
    return () => {
      active = false
      observer.disconnect()
      motion.removeEventListener('change', render)
      chartRef.current?.dispose()
      chartRef.current = undefined
    }
  }, [attempt])

  useEffect(() => {
    if (!chartRef.current) return
    try {
      chartRef.current.setOption(themeChartOption(chartOptions(option, ariaLabel, window.matchMedia('(prefers-reduced-motion: reduce)').matches), readChartTokens(hostRef.current!)), { notMerge: true })
      setError(false)
    } catch { setError(true) }
  }, [option, ariaLabel, resolvedTheme])

  return <div className={`echart-frame ${className}`} aria-busy={loading}>
    <div ref={hostRef} className="echart-host" role="img" aria-label={ariaLabel} />
    {loading && <div className="echart-placeholder" role="status"><span />正在绘制图表…</div>}
    {error && <div className="echart-placeholder is-error" role="alert"><p>图表暂时无法显示，可使用下方文字说明。</p><button type="button" onClick={() => setAttempt(value => value + 1)}>重新加载图表</button></div>}
  </div>
}
