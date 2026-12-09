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
  replayToken?: number
}

let engine: Promise<typeof import('./echarts-engine')> | undefined

function chartOptions(option: EChartsCoreOption, label: string, reducedMotion: boolean): EChartsCoreOption {
  const tooltip = typeof option.tooltip === 'object' && option.tooltip !== null && !Array.isArray(option.tooltip) ? option.tooltip : {}
  const aria = typeof option.aria === 'object' && option.aria !== null ? option.aria : {}
  return {
    textStyle: { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif', color: '#344054', fontSize: 13 },
    animationDuration: 700,
    animationDurationUpdate: 500,
    animationEasing: 'cubicOut',
    animationEasingUpdate: 'cubicInOut',
    ...option,
    // SVG-based tooltips keep all labels in text nodes instead of interpolated HTML.
    tooltip: { confine: true, ...tooltip, renderMode: 'richText' },
    aria: { enabled: true, ...aria, label: { description: label } },
    animation: reducedMotion ? false : option.animation !== false,
  }
}

function updateChart(chart: EChartsType, option: EChartsCoreOption, label: string, reducedMotion: boolean, host: HTMLElement, replay = false) {
  const next = themeChartOption(chartOptions(option, label, reducedMotion), readChartTokens(host))
  // ECharts returns undefined before the first setOption, despite its public type.
  const previous = chart.getOption() || {}
  const asList = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.filter(item => item && typeof item === 'object') : value && typeof value === 'object' ? [value as Record<string, unknown>] : []
  // Keep the user's zoom and hidden legend categories when values or the theme change.
  const previousZoom = asList(previous.dataZoom)
  const nextZoom = asList(next.dataZoom)
  if (nextZoom.length && previousZoom.length) next.dataZoom = nextZoom.map((item, index) => {
    const current = previousZoom[index]
    return current ? { ...item, start: current.start, end: current.end, startValue: undefined, endValue: undefined } : item
  }) as EChartsCoreOption['dataZoom']
  const previousLegend = asList(previous.legend)
  const nextLegend = asList(next.legend)
  if (nextLegend.length && previousLegend.length) next.legend = nextLegend.map((item, index) => ({ ...item, selected: previousLegend[index]?.selected })) as EChartsCoreOption['legend']
  const nextSeries = asList(next.series)
  const previousTypes = asList(previous.series).map(item => item.type).join('|')
  const nextTypes = nextSeries.map(item => item.type).join('|')
  next.series = nextSeries.map((series, index) => ({ ...series, id: series.id || `chart-${series.type}-${series.name || index}` })) as EChartsCoreOption['series']
  // Changing the diagram family needs a clean coordinate system; ordinary data changes do not.
  if (replay || (previousTypes && previousTypes !== nextTypes)) chart.clear()
  chart.setOption(next, { notMerge: false, replaceMerge: ['series'], lazyUpdate: false })
}

export default function EChartCanvas({ option, ariaLabel, className = '', onClick, replayToken = 0 }: EChartCanvasProps) {
  const { resolvedTheme } = useTheme()
  const hostRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<EChartsType>()
  const optionRef = useRef(option)
  const labelRef = useRef(ariaLabel)
  const clickRef = useRef(onClick)
  const replayRef = useRef(replayToken)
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
    let inView = false
    let loaded: typeof import('./echarts-engine') | undefined
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    setLoading(true)
    setError(false)

    const render = () => {
      if (!active || !inView || !loaded || !host.clientWidth || !host.clientHeight) return
      try {
        if (!chartRef.current) {
          const chart = loaded.init(host, undefined, { renderer: 'svg' })
          chartRef.current = chart
          chart.on('click', (event: unknown) => clickRef.current?.(event as ChartClickEvent))
        }
        updateChart(chartRef.current, optionRef.current, labelRef.current, motion.matches, host)
        setLoading(false)
        setError(false)
      } catch (error) {
        console.error('[EChartCanvas] Initial chart render failed', { chart: labelRef.current, error })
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
    const intersection = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      if (inView && !chartRef.current) render()
    }, { rootMargin: '80px 0px', threshold: .01 })
    intersection.observe(host)
    motion.addEventListener('change', render)
    engine ??= import('./echarts-engine').catch(reason => { engine = undefined; throw reason })
    engine.then(module => { if (active) { loaded = module; render() } }).catch(error => {
      console.error('[EChartCanvas] Chart engine import failed', { chart: labelRef.current, error })
      if (active) { setLoading(false); setError(true) }
    })
    return () => {
      active = false
      observer.disconnect()
      intersection.disconnect()
      motion.removeEventListener('change', render)
      chartRef.current?.dispose()
      chartRef.current = undefined
    }
  }, [attempt])

  useEffect(() => {
    if (!chartRef.current) return
    try {
      updateChart(chartRef.current, option, ariaLabel, window.matchMedia('(prefers-reduced-motion: reduce)').matches, hostRef.current!, replayRef.current !== replayToken)
      replayRef.current = replayToken
      setError(false)
    } catch (error) { console.error('[EChartCanvas] Chart update failed', { chart: ariaLabel, error }); setError(true) }
  }, [option, ariaLabel, resolvedTheme, replayToken])

  return <div className={`echart-frame ${className}`} aria-busy={loading}>
    <div ref={hostRef} className="echart-host" role="img" aria-label={ariaLabel} />
    {loading && <div className="echart-placeholder" role="status"><span />正在绘制图表…</div>}
    {error && <div className="echart-placeholder is-error" role="alert"><p>图表暂时无法显示，可使用下方文字说明。</p><button type="button" onClick={() => setAttempt(value => value + 1)}>重新加载图表</button></div>}
  </div>
}
