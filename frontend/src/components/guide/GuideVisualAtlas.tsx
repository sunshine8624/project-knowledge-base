import { useEffect, useId, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowPathIcon, ArrowRightIcon, ArrowsPointingOutIcon, ChartBarIcon, CircleStackIcon, CursorArrowRaysIcon, ShareIcon } from '@heroicons/react/24/outline'
import type { EChartsCoreOption } from 'echarts/core'
import EChartCanvas, { type ChartClickEvent } from '../visualization/EChartCanvas'
import { projectMilestones, milestoneStatus, progressReviewedAt, type MilestoneStatus } from '../../content/guide/progress'
import { atlasAvailability, flattenAtlas, getAtlasAvailability, knowledgeTree, milestoneChartColors, systemNodes, systemRelations, type AtlasNode } from '../../content/guide/visual-atlas'
import '../../styles/visual-atlas.css'

type AtlasTab = 'system' | 'knowledge' | 'milestones'
type SystemFlow = 'all' | 'ingestion' | 'retrieval'
const systemFlows: { id: SystemFlow; label: string; ids: string[]; description: string }[] = [
  { id: 'all', label: '全部当前', ids: ['react', 'api', 'parsing', 'embedding', 'pgvector', 'llm', 'sse'], description: '文档准备与在线问答共用 API、模型服务和 PostgreSQL。' },
  { id: 'ingestion', label: '文档入库', ids: ['react', 'api', 'parsing', 'embedding', 'pgvector'], description: '文件由 API 接收，解析分块、生成向量后写入 PostgreSQL。' },
  { id: 'retrieval', label: '检索问答', ids: ['react', 'api', 'embedding', 'pgvector', 'llm', 'sse'], description: '问题向量化后检索证据，API 组织上下文，再通过 SSE 交付模型回答。' },
]
const currentPositions: Record<string, [number, number]> = {
  react: [0, 48], api: [1, 48], parsing: [2, 13], embedding: [3, 13], pgvector: [4, 13], llm: [3, 81], sse: [4, 81],
}
const plannedPositions: Record<string, [number, number]> = {
  react: [0, 0], api: [1, 0], parsing: [2, 0], embedding: [3, 0], pgvector: [4, 0],
  access: [0, 1], session: [1, 1], graph: [2, 1], llm: [3, 1], sse: [4, 1],
  quality: [0, 2], tuning: [1, 2], knowledge: [2, 2], research: [3, 2], 'data-agent': [4, 2],
}
const systemAppearance: Record<string, { title: string; subtitle: string; fill: string; border: string; color: string }> = {
  react: { title: 'React 工作台', subtitle: '上传 · 查看 · 问答', fill: '#ffffff', border: '#c9d2e3', color: '#344054' },
  api: { title: 'FastAPI 服务', subtitle: '请求接收 · 链路编排', fill: '#eef1ff', border: '#aebaff', color: '#4054c5' },
  parsing: { title: '解析与分块', subtitle: '提取文本 · 组织片段', fill: '#ffffff', border: '#c9d2e3', color: '#344054' },
  embedding: { title: 'Embedding', subtitle: '文档 / 问题向量', fill: '#edf9f7', border: '#9cd8cf', color: '#087f7d' },
  pgvector: { title: 'PostgreSQL', subtitle: '文档 · pgvector', fill: '#eef4ff', border: '#acc6ec', color: '#325c98' },
  llm: { title: 'LLM 模型', subtitle: '可选重排 · 回答生成', fill: '#f4f0ff', border: '#c7b6f1', color: '#7252bf' },
  sse: { title: 'SSE 流式交付', subtitle: '检索信息 · 回答文本', fill: '#ffffff', border: '#c9d2e3', color: '#344054' },
}
const tabs: { id: AtlasTab; title: string; icon: typeof ShareIcon }[] = [
  { id: 'system', title: '系统关系', icon: ShareIcon },
  { id: 'knowledge', title: '知识能力树', icon: CircleStackIcon },
  { id: 'milestones', title: '阶段分布', icon: ChartBarIcon },
]
const statusKeys: MilestoneStatus[] = ['completed', 'next', 'planned']
const treeNodes = flattenAtlas(knowledgeTree)
const textStyle = { fontFamily: 'system-ui, -apple-system, "PingFang SC", sans-serif', color: '#344054' }
const wrapTooltipText = (value: string) => (value.match(/.{1,22}/gu) || []).join('\n')

function nodeId(event: ChartClickEvent) {
  if (event.data && typeof event.data === 'object' && 'atlasId' in event.data && typeof event.data.atlasId === 'string') return event.data.atlasId
  return undefined
}

function tooltipFor(nodes: AtlasNode[]) {
  return (params: unknown) => {
    const data = params && typeof params === 'object' && 'data' in params ? params.data : null
    const id = data && typeof data === 'object' && 'atlasId' in data ? data.atlasId : null
    const node = nodes.find(item => item.id === id)
    if (!node) return ''
    return `${node.name}\n${atlasAvailability[getAtlasAvailability(node)].label}\n\n${wrapTooltipText(node.summary)}\n\n点击查看职责与边界`
  }
}

function NodeDetail({ node }: { node: AtlasNode }) {
  const availability = getAtlasAvailability(node)
  return <aside className="visual-atlas-detail" aria-label="所选节点说明" aria-live="polite">
    <span className={`visual-atlas-state is-${availability}`}>{atlasAvailability[availability].label}</span>
    <h3>{node.name}</h3><p className="visual-atlas-node-summary">{node.summary}</p>
    <dl><div><dt>在系统中的职责</dt><dd>{node.responsibility}</dd></div><div><dt>当前边界与前提</dt><dd>{node.boundary}</dd></div></dl>
    <Link to={node.link}>阅读对应章节 <ArrowRightIcon /></Link>
  </aside>
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return reduced
}

export default function GuideVisualAtlas() {
  const [tab, setTab] = useState<AtlasTab>('system')
  const [includePlanned, setIncludePlanned] = useState(false)
  const [systemFlow, setSystemFlow] = useState<SystemFlow>('all')
  const [systemSelected, setSystemSelected] = useState('api')
  const [knowledgeSelected, setKnowledgeSelected] = useState('knowledge-root')
  const [milestoneSelected, setMilestoneSelected] = useState(projectMilestones.find(item => item.status === 'next')?.id || projectMilestones[0].id)
  const [milestoneFilter, setMilestoneFilter] = useState<MilestoneStatus | 'all'>('all')
  const [viewRevision, setViewRevision] = useState(0)
  const reducedMotion = useReducedMotion()
  const prefix = `atlas-${useId().replace(/:/g, '')}`
  const flow = systemFlows.find(item => item.id === systemFlow) || systemFlows[0]
  const availableNodes = useMemo(() => systemNodes.filter(node => includePlanned || (getAtlasAvailability(node) === 'current' && flow.ids.includes(node.id))), [includePlanned, flow])
  const selectedNode = (tab === 'knowledge' ? treeNodes.find(node => node.id === knowledgeSelected) : availableNodes.find(node => node.id === systemSelected)) || (tab === 'knowledge' ? knowledgeTree : availableNodes[0])
  const counts = useMemo(() => Object.fromEntries(statusKeys.map(status => [status, projectMilestones.filter(item => item.status === status).length])) as Record<MilestoneStatus, number>, [])
  const visibleMilestones = projectMilestones.filter(item => milestoneFilter === 'all' || item.status === milestoneFilter)
  const selectedMilestone = projectMilestones.find(item => item.id === milestoneSelected) || projectMilestones[0]

  const systemOption = useMemo<EChartsCoreOption>(() => {
    const ids = new Set(availableNodes.map(node => node.id))
    let relations = systemRelations.filter(edge => ids.has(edge.source) && ids.has(edge.target))
    if (!includePlanned && systemFlow === 'ingestion') {
      relations = relations.filter(edge => ['react-api', 'api-parsing', 'parsing-embedding', 'embedding-pgvector'].includes(`${edge.source}-${edge.target}`))
    }
    if (!includePlanned && systemFlow === 'retrieval') {
      relations = [
        { source: 'react', target: 'api', label: '提交当前问题' },
        { source: 'api', target: 'embedding', label: '问题向量化' },
        { source: 'embedding', target: 'pgvector', label: '使用查询向量检索' },
        { source: 'pgvector', target: 'api', label: '返回候选片段' },
        { source: 'api', target: 'llm', label: '问题与召回证据' },
        { source: 'llm', target: 'sse', label: '生成回答片段' },
        { source: 'sse', target: 'react', label: '返回流式事件' },
      ]
    }
    const adjacent = new Set([systemSelected])
    relations.forEach(edge => {
      if (edge.source === systemSelected) adjacent.add(edge.target)
      if (edge.target === systemSelected) adjacent.add(edge.source)
    })
    const positions = includePlanned ? plannedPositions : { ...currentPositions }
    if (!includePlanned && systemFlow === 'ingestion') {
      flow.ids.forEach((id, index) => { positions[id] = [index, 48] })
    }
    if (!includePlanned && systemFlow === 'retrieval') {
      positions.embedding = [2, 13]
      positions.pgvector = [3, 13]
      positions.llm = [3, 81]
      positions.sse = [4, 81]
    }
    return {
      animation: !reducedMotion, animationDuration: 750, animationDurationUpdate: 650, textStyle,
      grid: { left: 89, right: 89, top: includePlanned ? 78 : 66, bottom: includePlanned ? 70 : 85 },
      xAxis: { type: 'value', min: 0, max: 4, interval: 1, position: 'top', axisLine: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { margin: 27, color: '#8590a5', fontSize: 12, fontWeight: 500, formatter: (value: number) => {
        const labels = includePlanned ? ['交互与治理', '服务与状态', '知识与编排', '模型与研究', '存储与交付'] : ['前端入口', '后端服务', '知识加工', '模型服务', '存储与交付']
        return labels[value] || ''
      } } },
      yAxis: { type: 'value', min: 0, max: includePlanned ? 2 : 100, inverse: true, show: false },
      tooltip: { trigger: 'item', confine: true, formatter: (params: unknown) => {
        const data = params && typeof params === 'object' && 'data' in params ? params.data : null
        if (data && typeof data === 'object' && 'source' in data && 'target' in data && 'value' in data) {
          const source = systemNodes.find(node => node.id === data.source)?.name || data.source
          const target = systemNodes.find(node => node.id === data.target)?.name || data.target
          return `${source} → ${target}\n${String(data.value)}`
        }
        return tooltipFor(availableNodes)(params)
      }, backgroundColor: '#fff', borderColor: '#e4e7ec', textStyle: { color: '#344054', fontSize: 13, lineHeight: 23 }, padding: [12, 15] },
      aria: { enabled: true, description: `固定分层的系统架构图，展示 ${availableNodes.length} 个模块。点击节点高亮自身与直连关系，位置保持不变。虚线为规划；下方选择框提供同等说明。` },
      series: [{
        id: 'atlas-system-relationships', type: 'graph', layout: 'none', coordinateSystem: 'cartesian2d', roam: false, draggable: false,
        edgeSymbol: ['none', 'arrow'], edgeSymbolSize: [0, 6], symbolKeepAspect: true,
        label: { show: true, position: 'inside', fontSize: 14, lineHeight: 23, color: '#344054',
          rich: { title: { fontSize: 14, fontWeight: 600, lineHeight: 24 }, description: { fontSize: 12, fontWeight: 400, lineHeight: 22, color: '#667085' } },
          formatter: (params: unknown) => {
            const data = params && typeof params === 'object' && 'data' in params ? params.data : null
            if (!data || typeof data !== 'object' || !('atlasId' in data)) return ''
            const node = availableNodes.find(item => item.id === data.atlasId)
            if (!node) return ''
            const appearance = systemAppearance[node.id]
            return appearance ? `{title|${appearance.title}}\n{description|${appearance.subtitle}}` : `{title|${node.name}}\n{description|后续规划}`
          },
        },
        edgeLabel: { show: false },
        emphasis: { focus: 'adjacency', itemStyle: { borderColor: '#5b6cff', borderWidth: 2.3 }, lineStyle: { width: 2.3, opacity: 1 } },
        data: availableNodes.map(node => {
          const current = getAtlasAvailability(node) === 'current'
          const selected = node.id === systemSelected
          const appearance = systemAppearance[node.id] || { fill: '#fafbff', border: '#bdc7e3', color: '#5d6b8a' }
          const [x, y] = positions[node.id]
          return {
            id: node.id, atlasId: node.id, name: node.name, x, y, value: [x, y], symbol: 'roundRect', symbolSize: [148, 80],
            itemStyle: { color: appearance.fill, borderColor: selected ? '#5b6cff' : appearance.border, borderWidth: selected ? 2.4 : adjacent.has(node.id) ? 1.6 : 1, borderType: current ? 'solid' : 'dashed', shadowColor: selected ? '#5b6cff1a' : 'transparent', shadowBlur: selected ? 12 : 0 },
            label: { color: appearance.color },
          }
        }),
        links: relations.map(edge => {
          const planned = [edge.source, edge.target].some(id => getAtlasAvailability(systemNodes.find(node => node.id === id)!) !== 'current')
          const connected = edge.source === systemSelected || edge.target === systemSelected
          const returning = edge.source === 'sse' && edge.target === 'react'
          return { id: `${edge.source}-${edge.target}`, source: edge.source, target: edge.target, value: edge.label, lineStyle: {
            color: connected ? '#6879cf' : planned ? '#a5aec7' : '#b3bdcf', width: connected ? 1.9 : 1.25, type: planned ? 'dashed' : 'solid',
            curveness: returning ? .20 : edge.source === 'knowledge' && edge.target === 'parsing' ? -.20 : edge.source === 'knowledge' && edge.target === 'pgvector' ? -.18 : edge.source === 'api' && edge.target === 'pgvector' ? -.15 : 0,
            opacity: connected ? .95 : includePlanned ? .40 : .72,
          } }
        }),
      }],
    }
  }, [availableNodes, includePlanned, systemFlow, systemSelected, flow, reducedMotion])

  const knowledgeOption = useMemo<EChartsCoreOption>(() => {
    const toTreeData = (node: AtlasNode): Record<string, unknown> => {
      const state = getAtlasAvailability(node)
      const current = state === 'current' || state === 'mixed'
      const color = state === 'mixed' ? '#8b5cf6' : state === 'next' ? '#f79009' : current ? '#0ea5a4' : '#a3aaff'
      return { id: node.id, atlasId: node.id, name: node.id === 'knowledge-root' ? '全栈 AI\n能力地图' : node.name, value: atlasAvailability[state].label, symbolSize: node.children?.length ? 13 : 9, itemStyle: { color: current ? color : state === 'next' ? '#fff3dd' : '#fff', borderColor: color, borderWidth: 1.5 }, children: node.children?.map(toTreeData) }
    }
    return {
      animation: !reducedMotion, textStyle,
      tooltip: { trigger: 'item', confine: true, formatter: tooltipFor(treeNodes), backgroundColor: '#fff', borderColor: '#e4e7ec', textStyle: { color: '#344054', fontSize: 13, lineHeight: 23 }, padding: [12, 15] },
      aria: { enabled: true, description: '全栈 AI 知识能力树。点击分支可展开或折叠。下方节点选择框提供所有知识点的键盘访问。' },
      series: [{ type: 'tree', data: [toTreeData(knowledgeTree)], top: 32, bottom: 32, left: 142, right: 240, orient: 'LR', roam: true, scaleLimit: { min: .5, max: 2.5 }, initialTreeDepth: 1, expandAndCollapse: true,
        lineStyle: { color: '#c6cef0', width: 1.5, curveness: .45 }, edgeShape: 'curve',
        label: { position: 'left', verticalAlign: 'middle', align: 'right', fontSize: 13, lineHeight: 20, distance: 9, color: '#344054' },
        leaves: { label: { position: 'right', align: 'left', fontSize: 13, color: '#344054' } },
        emphasis: { focus: 'ancestor', itemStyle: { borderColor: '#3844ae', borderWidth: 2 }, label: { color: '#3844ae', fontWeight: 650 } },
        animationDuration: 300, animationDurationUpdate: 350,
      }],
    }
  }, [reducedMotion])

  const milestonesOption = useMemo<EChartsCoreOption>(() => ({
    animation: !reducedMotion, textStyle, grid: { left: 18, right: 18, top: 28, bottom: 43, containLabel: true },
    tooltip: { trigger: 'item', confine: true, formatter: (params: unknown) => {
      if (!params || typeof params !== 'object') return ''
      const name = 'seriesName' in params ? String(params.seriesName) : ''
      const count = 'value' in params ? String(params.value) : ''
      return `${name}：${count} 个阶段\n阶段数量，不代表项目完成率`
    }, backgroundColor: '#fff', borderColor: '#e4e7ec', textStyle: { color: '#344054', fontSize: 13 } },
    aria: { enabled: true, description: `阶段状态数量：已完成 ${counts.completed}，下一步 ${counts.next}，规划 ${counts.planned}。这是阶段数量分布，不是完成率。` },
    xAxis: { type: 'value', min: 0, max: projectMilestones.length, interval: 1, axisLabel: { color: '#667085', fontSize: 12 }, splitLine: { lineStyle: { color: '#edf0f7' } }, axisLine: { show: false }, axisTick: { show: false }, name: '阶段数', nameLocation: 'middle', nameGap: 27, nameTextStyle: { color: '#667085', fontSize: 12 } },
    yAxis: { type: 'category', data: [''], axisLine: { show: false }, axisTick: { show: false }, axisLabel: { show: false } },
    series: statusKeys.map((status, index) => ({ name: milestoneStatus[status].label, type: 'bar', stack: 'stages', barWidth: 54, data: [{ value: counts[status], status }], label: { show: counts[status] > 0, position: 'inside', color: status === 'planned' ? '#344054' : '#fff', fontSize: 17, fontWeight: 650, formatter: '{c}' }, itemStyle: { color: milestoneChartColors[status], borderColor: '#fff', borderWidth: 1, borderRadius: index === 0 ? [7, 0, 0, 7] : index === 2 ? [0, 7, 7, 0] : 0 }, emphasis: { itemStyle: { opacity: .85 } } })),
  }), [counts, reducedMotion])

  const selectMilestoneStatus = (status: MilestoneStatus | 'all') => {
    setMilestoneFilter(status)
    const first = projectMilestones.find(item => status === 'all' || item.status === status)
    if (first) setMilestoneSelected(first.id)
  }

  return <section className="visual-atlas" aria-label="交互式项目图谱">
    <div className="visual-atlas-intro"><div><h2>系统与能力地图</h2><p>从当前架构到后续规划，查看每个模块的职责、连接与边界。</p></div><span className="visual-atlas-reviewed">状态复核 · {progressReviewedAt}</span></div>
    <div className="visual-atlas-tabs" role="tablist" aria-label="图谱视图">{tabs.map((item, index) => <button key={item.id} type="button" role="tab" id={`${prefix}-tab-${item.id}`} aria-controls={`${prefix}-panel`} aria-selected={tab === item.id} tabIndex={tab === item.id ? 0 : -1} onClick={() => setTab(item.id)} onKeyDown={event => {
      const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1
      if (next >= 0) { event.preventDefault(); setTab(tabs[next].id); document.getElementById(`${prefix}-tab-${tabs[next].id}`)?.focus() }
    }}><item.icon />{item.title}</button>)}</div>

    <div id={`${prefix}-panel`} role="tabpanel" aria-labelledby={`${prefix}-tab-${tab}`} tabIndex={0} className="visual-atlas-panel">
      {tab !== 'milestones' ? <>
        <div className="visual-atlas-toolbar">{tab === 'system' && !includePlanned ? <div className="visual-atlas-system-flows" role="group" aria-label="选择系统链路">{systemFlows.map(item => <button key={item.id} type="button" aria-pressed={systemFlow === item.id} onClick={() => { setSystemFlow(item.id); if (!item.ids.includes(systemSelected)) setSystemSelected('api') }}>{item.label}</button>)}</div> : <div className={`visual-atlas-legend is-${tab}`}><span><i className="is-current" />当前实现</span><span><i className="is-planned" />后续规划</span>{tab === 'knowledge' && <><span><i className="is-next" />下一步</span><span><i className="is-mixed" />基础与规划并存</span></>}</div>}<div className="visual-atlas-chart-actions">{tab === 'system' && <label className="visual-atlas-plan-toggle"><input type="checkbox" checked={includePlanned} onChange={event => { setIncludePlanned(event.target.checked); if (!event.target.checked && (!flow.ids.includes(systemSelected) || !systemNodes.some(node => node.id === systemSelected && getAtlasAvailability(node) === 'current'))) setSystemSelected('api') }} /><span>显示规划模块</span></label>}{tab === 'knowledge' && <button type="button" onClick={() => setViewRevision(value => value + 1)}><ArrowPathIcon />重置视图</button>}</div></div>
        <div className={`visual-atlas-explore-grid is-${tab}`}><div className="visual-atlas-chart-area"><div className="visual-atlas-canvas-hint"><CursorArrowRaysIcon />{tab === 'system' ? includePlanned ? '目标蓝图 · 虚线模块尚未实现，点击查看建设前提' : flow.description : '点击分支展开或折叠 · 拖动画布 · 滚轮缩放'}</div><div className="visual-atlas-chart-scroll" tabIndex={0} role="region" aria-label="图表画布，窄屏可左右滚动"><EChartCanvas key={`${tab}-${viewRevision}`} option={tab === 'system' ? systemOption : knowledgeOption} className={`visual-atlas-chart is-${tab} ${tab === 'system' && includePlanned ? 'with-plans' : ''}`} ariaLabel={tab === 'system' ? '固定分层的系统架构图，点击查看模块与直连关系' : '可展开折叠的全栈 AI 知识能力树'} onClick={event => { const id = nodeId(event); if (id && (tab === 'system' ? availableNodes : treeNodes).some(node => node.id === id)) { if (tab === 'system') setSystemSelected(id); else setKnowledgeSelected(id) } }} /></div><p className="visual-atlas-scroll-hint">窄屏可左右滚动画布，也可使用下方节点列表浏览。</p><div className="visual-atlas-node-picker"><label htmlFor={`${prefix}-node-select`}>键盘浏览节点</label><select id={`${prefix}-node-select`} value={selectedNode.id} onChange={event => tab === 'system' ? setSystemSelected(event.target.value) : setKnowledgeSelected(event.target.value)}>{tab === 'system' ? availableNodes.map(node => <option value={node.id} key={node.id}>{node.name} · {atlasAvailability[getAtlasAvailability(node)].label}</option>) : <><option value={knowledgeTree.id}>{knowledgeTree.name}</option>{knowledgeTree.children?.map(group => <optgroup label={group.name} key={group.id}><option value={group.id}>{group.name} · 总览</option>{group.children?.map(node => <option value={node.id} key={node.id}>{node.name} · {atlasAvailability[getAtlasAvailability(node)].label}</option>)}</optgroup>)}</>}</select></div></div><NodeDetail node={selectedNode} /></div>
        <p className="visual-atlas-footnote"><ArrowsPointingOutIcon />{tab === 'system' ? includePlanned ? '这是目标蓝图。实线节点已有基础，虚线节点仍待建设；连线表示逻辑依赖，不代表独立服务或已上线能力。' : '节点位置固定，点击可聚焦自身及直连关系。箭头表示请求、数据或交付方向；具体职责可在右侧查看。' : '树展示知识与实践范围，不表达个人熟练度。可在下拉框选择任意知识点，查看对应章节。'}</p>
      </> : <>
        <div className="visual-atlas-stage-intro"><div><h3>{projectMilestones.length} 个阶段，一条逐步交付的主线。</h3><p>每个阶段的工作量不同，因此只展示状态数量，不计算整体完成百分比。</p></div><Link to="/guide/progress">打开进展路线 <ArrowRightIcon /></Link></div>
        <EChartCanvas option={milestonesOption} className="visual-atlas-stage-chart" ariaLabel="由项目里程碑记录计算的阶段状态数量分布" onClick={event => { const data = event.data; if (data && typeof data === 'object' && 'status' in data) { const status = statusKeys.find(key => key === data.status); if (status) selectMilestoneStatus(status) } }} />
        <div className="visual-atlas-stage-legend">{statusKeys.map(status => <span key={status}><i style={{ backgroundColor: milestoneChartColors[status] }} /><strong>{counts[status]}</strong>{milestoneStatus[status].label}</span>)}</div>
        <div className="visual-atlas-stage-filters" role="group" aria-label="按状态筛选阶段"><button type="button" aria-pressed={milestoneFilter === 'all'} onClick={() => selectMilestoneStatus('all')}>全部阶段</button>{statusKeys.map(status => <button key={status} type="button" aria-pressed={milestoneFilter === status} onClick={() => selectMilestoneStatus(status)}>{milestoneStatus[status].short} · {counts[status]}</button>)}</div>
        <div className="visual-atlas-milestone-grid"><div className="visual-atlas-milestone-list">{visibleMilestones.map(item => <button key={item.id} type="button" aria-pressed={selectedMilestone.id === item.id} onClick={() => setMilestoneSelected(item.id)}><span className="visual-atlas-milestone-id">{item.id}</span><span><strong>{item.title}</strong><small>{item.subtitle}</small></span><i style={{ background: milestoneChartColors[item.status] }} /><ArrowRightIcon /></button>)}</div><aside className="visual-atlas-detail visual-atlas-milestone-detail" aria-label="所选阶段说明" aria-live="polite"><span className={`visual-atlas-state is-${selectedMilestone.status === 'completed' ? 'current' : selectedMilestone.status}`}>{milestoneStatus[selectedMilestone.status].label} · {selectedMilestone.id}</span><h3>{selectedMilestone.title}</h3><p className="visual-atlas-node-summary">{selectedMilestone.outcome}</p><dl><div><dt>交付验收</dt><dd><ul>{selectedMilestone.acceptance.map(item => <li key={item}>{item}</li>)}</ul></dd></div><div><dt>依赖与顺序</dt><dd>{selectedMilestone.dependency}</dd></div></dl><Link to={selectedMilestone.chapter}>阅读阶段方案 <ArrowRightIcon /></Link></aside></div>
        <p className="visual-atlas-footnote">数据直接来自项目里程碑记录，与项目进展图共用；没有接入业务运行统计或自动推断代码完成度。</p>
      </>}
    </div>
  </section>
}
