import { useId, useMemo, useState } from 'react'
import { ArrowPathIcon, ChartBarIcon, ChevronDownIcon, CursorArrowRaysIcon, DocumentChartBarIcon } from '@heroicons/react/24/outline'
import type { EChartsCoreOption } from 'echarts/core'
import type { DocumentInfo } from '../../api/ragApi'
import EChartCanvas, { type ChartClickEvent } from './EChartCanvas'
import '../../styles/document-insights.css'

interface DocumentInsightsProps {
  docs: DocumentInfo[]
  loading: boolean
  error?: boolean | string
  onInspect: (doc: DocumentInfo) => void
}

type Distribution = 'strategy' | 'provider'
const strategyLabels: Record<string, string> = { sliding: '滑动窗口', semantic: '语义分块', hybrid: '混合模式' }
const providerLabels: Record<string, string> = { openai: 'OpenAI / 兼容接口', bailian: '百炼' }
const colors = ['#5B6CFF', '#0EA5A4', '#8B5CF6', '#F79009', '#12B76A']

export default function DocumentInsights({ docs, loading, error, onInspect }: DocumentInsightsProps) {
  const [expanded, setExpanded] = useState(true)
  const [distribution, setDistribution] = useState<Distribution>('strategy')
  const [sortBy, setSortBy] = useState<'chunks' | 'name'>('chunks')
  const [replay, setReplay] = useState(0)
  const panelId = `document-insights-${useId().replace(/:/g, '')}`
  const sortedDocs = useMemo(() => [...docs].sort((a, b) => sortBy === 'name' ? a.filename.localeCompare(b.filename) : b.chunk_count - a.chunk_count || a.filename.localeCompare(b.filename)), [docs, sortBy])
  const groups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const doc of docs) {
      const name = distribution === 'strategy'
        ? strategyLabels[doc.chunk_mode] || doc.chunk_mode || '未记录策略'
        : providerLabels[doc.model_provider] || doc.model_provider || '未记录服务商'
      counts.set(name, (counts.get(name) || 0) + 1)
    }
    return [...counts].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
  }, [docs, distribution])

  const barOption = useMemo<EChartsCoreOption>(() => ({
    animationDuration: 850,
    animationDurationUpdate: 700,
    aria: { enabled: true },
    textStyle: { fontFamily: 'system-ui, -apple-system, "PingFang SC", sans-serif', color: '#101828' },
    grid: { left: 162, right: sortedDocs.length > 8 ? 47 : 32, top: 12, bottom: 30 },
    tooltip: { trigger: 'item', renderMode: 'richText', formatter: '{b}\n{c} 个分块', backgroundColor: '#ffffff', borderColor: '#E4E7EC', textStyle: { color: '#101828', fontSize: 13 }, confine: true },
    xAxis: { type: 'value', minInterval: 1, axisLabel: { color: '#667085', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: '#EEF2F9' } } },
    yAxis: { type: 'category', inverse: true, data: sortedDocs.map(doc => doc.filename), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#101828', fontSize: 12, width: 145, overflow: 'truncate', margin: 12 } },
    dataZoom: sortedDocs.length > 8 ? [
      { type: 'slider', yAxisIndex: 0, right: 0, width: 12, startValue: 0, endValue: 7, showDetail: false, brushSelect: false, borderColor: '#E4E7EC', backgroundColor: '#F8FAFE', fillerColor: '#E3E7FF', handleStyle: { color: '#ffffff', borderColor: '#A8B1FF' }, dataBackground: { lineStyle: { color: '#CFD5E7' }, areaStyle: { color: '#EEF0FF' } } },
      { type: 'inside', yAxisIndex: 0, startValue: 0, endValue: 7, zoomOnMouseWheel: false, moveOnMouseWheel: true },
    ] : [],
    series: [{
      id: 'document-chunk-counts', name: '文本分块', type: 'bar', barMaxWidth: 19, cursor: 'pointer',
      universalTransition: { enabled: true },
      animationDelay: (index: number) => Math.min(index, 8) * 45,
      data: sortedDocs.map(doc => ({ id: doc.doc_id, name: doc.filename, value: doc.chunk_count, docId: doc.doc_id })),
      itemStyle: { color: '#5B6CFF', borderRadius: [0, 4, 4, 0] },
      emphasis: { itemStyle: { color: '#4859E7' } },
      label: { show: true, position: 'right', color: '#101828', fontSize: 12, distance: 8, valueAnimation: true },
    }],
    media: [{ query: { maxWidth: 500 }, option: { grid: { left: 118 }, yAxis: { axisLabel: { width: 100 } } } }],
  }), [sortedDocs])

  const distributionOption = useMemo<EChartsCoreOption>(() => ({
    animationDuration: 850,
    animationDurationUpdate: 700,
    aria: { enabled: true },
    color: colors,
    textStyle: { fontFamily: 'system-ui, -apple-system, "PingFang SC", sans-serif', color: '#101828' },
    tooltip: { trigger: 'item', renderMode: 'richText', formatter: '{b}\n{c} 份文档 · {d}%', backgroundColor: '#ffffff', borderColor: '#E4E7EC', textStyle: { color: '#101828', fontSize: 13 }, confine: true },
    legend: { type: 'scroll', orient: 'vertical', right: 0, top: 'center', icon: 'circle', itemWidth: 9, itemHeight: 9, itemGap: 16, textStyle: { color: '#101828', fontSize: 12, width: 158, overflow: 'truncate' }, formatter: (name: string) => `${name}   ${groups.find(group => group.name === name)?.value || 0} 份` },
    series: [{ id: 'document-distribution', name: distribution === 'strategy' ? '分块策略' : '模型服务商', type: 'pie', radius: ['47%', '72%'], center: ['30%', '49%'], avoidLabelOverlap: true, selectedMode: false, universalTransition: { enabled: true }, label: { show: false }, labelLine: { show: false }, itemStyle: { borderColor: '#ffffff', borderWidth: 3 }, emphasis: { scaleSize: 3 }, data: groups.map(group => ({ ...group, id: group.name })) }],
    media: [{ query: { maxWidth: 360 }, option: { legend: { right: 0, textStyle: { width: 122 } }, series: [{ center: ['27%', '49%'], radius: ['39%', '64%'] }] } }],
  }), [groups, distribution])

  const inspectDocument = (event: ChartClickEvent) => {
    if (event.seriesType !== 'bar' || typeof event.data !== 'object' || event.data === null || !('docId' in event.data)) return
    // Read the ID carried by the bar; dataZoom may change the visible row order.
    const clickedId = String((event.data as { docId: unknown }).docId)
    const selected = docs.find(item => item.doc_id === clickedId)
    if (selected) onInspect(selected)
  }

  return <section className="workspace-card document-insights" aria-labelledby={`${panelId}-title`}>
    <div className="document-insights-heading"><div><span className="document-insights-heading-icon"><ChartBarIcon /></span><div><h2 id={`${panelId}-title`}>把知识的结构，看得更清楚</h2><p>查看文档的分块规模，以及不同处理方式的分布。</p></div></div><div className="document-insights-actions">{expanded && docs.length > 0 && !error && <button type="button" disabled={loading} onClick={() => setReplay(value => value + 1)} aria-label="重新播放文档图表动画" title="重播图表，使用当前实际数据"><ArrowPathIcon key={replay} className={replay ? 'is-replaying' : ''} /><span>重播</span></button>}<button type="button" onClick={() => setExpanded(value => !value)} aria-expanded={expanded} aria-controls={panelId} aria-label={expanded ? '收起文档数据图表' : '展开文档数据图表'}><span>{expanded ? '收起图表' : '展开图表'}</span><ChevronDownIcon /></button></div></div>
    {expanded && <div id={panelId}>
      {loading ? <div className="document-insights-state" role="status"><span className="document-insights-loading" /><div><strong>正在读取文档数据</strong><p>列表加载完成后，将根据实际文档生成图表。</p></div></div>
        : error ? <div className="document-insights-state is-error" role="status"><DocumentChartBarIcon /><div><strong>本次文档数据未能成功读取</strong><p>请刷新文档列表后查看图表。历史数据暂不作为本次结果展示。</p></div></div>
          : docs.length === 0 ? <div className="document-insights-state"><DocumentChartBarIcon /><div><strong>上传资料后，知识结构会在这里呈现</strong><p>图表将使用实际文档绘制，不填充示例或模拟数据。</p></div></div>
            : <><div className="document-insights-grid"><div className="document-insights-chart-block"><div className="document-insights-chart-title"><div><h3>每份文档，分成了多少块</h3><p>{sortedDocs.length > 8 ? '拖动右侧滑块查看其余文档' : '切换顺序，观察每份文档在排行中的位置'}</p></div><span>单位：个</span></div><div className="document-insights-switch" role="group" aria-label="文档图表排序"><button type="button" aria-pressed={sortBy === 'chunks'} onClick={() => setSortBy('chunks')}>分块最多</button><button type="button" aria-pressed={sortBy === 'name'} onClick={() => setSortBy('name')}>按文件名</button></div><EChartCanvas replayToken={replay} option={barOption} className="document-insights-bar" ariaLabel={`文档分块数量，共 ${docs.length} 份文档，${sortBy === 'chunks' ? '按分块数降序' : '按文件名'}排列。点击条形可查看分块详情，文档列表的详情按钮提供同等操作。`} onClick={inspectDocument} /><div className="document-insights-chart-hint"><CursorArrowRaysIcon />点击条形查看该文档的分块与向量详情</div></div><div className="document-insights-chart-block"><div className="document-insights-chart-title"><div><h3>文档处理方式的分布</h3><p>按文档份数统计，切换维度查看结构变化</p></div></div><div className="document-insights-switch" role="group" aria-label="选择文档分布维度"><button type="button" aria-pressed={distribution === 'strategy'} onClick={() => setDistribution('strategy')}>分块策略</button><button type="button" aria-pressed={distribution === 'provider'} onClick={() => setDistribution('provider')}>模型服务商</button></div><EChartCanvas replayToken={replay} option={distributionOption} className="document-insights-donut" ariaLabel={`${distribution === 'strategy' ? '分块策略' : '模型服务商'}分布：${groups.map(group => `${group.name} ${group.value} 份`).join('，')}。`} /></div></div><p className="document-insights-footnote">图表取自本次加载的全部文档，不受文件名搜索影响；分块数量与配置分布不代表检索质量。</p></>}
    </div>}
  </section>
}
