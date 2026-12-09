import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ArrowDownTrayIcon, ArrowRightIcon, ArrowUpTrayIcon, BeakerIcon, CheckIcon, ChevronRightIcon, PauseIcon, PlayIcon } from '@heroicons/react/24/outline'
import { Link } from 'react-router-dom'
import type { EChartsCoreOption } from 'echarts/core'
import EChartCanvas from '../visualization/EChartCanvas'
import { readChartTokens } from '../visualization/chart-theme'
import { useTheme } from '../theme/ThemeProvider'
import '../../styles/guide-flow.css'

type FlowStep = { title: string; subtitle: string; detail: string; input: string; output: string }
const flows: { id: string; label: string; status: string; route: string; steps: FlowStep[] }[] = [
  {
    id: 'ingestion', label: '文档入库', status: '当前实现', route: '/guide/ingestion', steps: [
      { title: '上传文档', subtitle: 'PDF / DOCX / TXT / MD', detail: '接收文件与分块配置，校验文件类型、窗口大小和重叠参数，为这份文档创建唯一 ID，并保存原始文件。', input: '文件 + 分块参数 + 服务商', output: '文档 ID 与原始文件' },
      { title: '解析与清洗', subtitle: '让不同文件变成纯文本', detail: '按文件格式提取文本，清理多余空白和噪音。当前 PDF 解析不包含 OCR，扫描件需要先确认能否提取文字。', input: '原始文档', output: '清洗后的文本' },
      { title: '向量接口预检', subtitle: '先检查权限与维度', detail: '用短文本调用 Embedding，确认接口可用且返回正确维度，避免完成耗时语义分析后才发现无法入库。', input: '服务商配置 + 短测试文本', output: '接口可用与维度校验' },
      { title: '文本分块', subtitle: '滑动窗口 / 语义策略', detail: '把文本组织成可检索片段。滑动窗口使用 token 计数和 overlap；语义模式目前有 8000 字符截断限制，混合模式仍待补齐。', input: '文本 + 分块策略', output: '有序文本片段' },
      { title: '生成 Embedding', subtitle: '默认每批 32 个片段', detail: '将分块批量转换为向量，并检查接口结果数量与顺序。文档和问题需要使用同一向量空间才能正确比较。', input: '文本片段列表', output: '1536 / 768 维向量' },
      { title: '事务写入', subtitle: 'PostgreSQL + pgvector', detail: '文档信息与所有向量分块在同一数据库事务中写入，失败整体回滚。JSON 与 Markdown 导出在事务外生成。', input: '文档信息 + 片段 + 向量', output: '可查询的文档与向量索引' },
    ],
  },
  {
    id: 'retrieval', label: '检索问答', status: '当前实现', route: '/guide/retrieval', steps: [
      { title: '接收问题', subtitle: '问题 + 模型 + Top K', detail: '前端发送当前问题、服务商、聊天模型、Top K 和重排开关。现阶段不会把浏览器聊天历史发送到后端。', input: '自然语言问题', output: '经过参数校验的请求' },
      { title: '问题向量化', subtitle: '与入库模型保持一致', detail: '调用对应服务商的 Embedding 模型生成问题向量，维度与目标向量表一致；不同服务商的数据不跨表检索。', input: '问题 + 服务商', output: '查询向量' },
      { title: '语义检索', subtitle: 'HNSW · Cosine · Top K', detail: '使用 pgvector 的余弦距离运算符查找候选片段，返回相似度。没有结果时直接提示先上传文档。', input: '查询向量 + Top K', output: '候选片段与相似度' },
      { title: '可选重排', subtitle: '用聊天模型再评一次分', detail: '开启后尝试按问题相关性给候选片段评分。当前重排失败会保留原有顺序继续生成，降级状态尚未显式展示。', input: '问题 + 候选片段', output: '排序后的片段' },
      { title: '构建上下文', subtitle: '参考资料 + 用户问题', detail: '把召回内容拼入提示词，并要求模型依据参考资料回答；这一步尚未实现独立的上下文 token 预算。', input: '候选片段 + 问题', output: '生成提示词' },
      { title: '流式回答', subtitle: 'metadata → delta → done', detail: '先返回检索详情，再逐段发送回答文本。界面可查看召回片段、相似度和提示词，但尚无精确页码引用。', input: '生成提示词', output: '回答 + 检索详情' },
    ],
  },
  {
    id: 'agent', label: '未来 Agent', status: '规划中', route: '/guide/langgraph', steps: [
      { title: '会话与状态', subtitle: 'State / Context', detail: '计划明确区分节点共享数据与运行依赖，逐步设计服务端会话、历史裁剪和执行状态。当前尚未实现。', input: '问题 + 会话信息', output: '工作流初始状态' },
      { title: '检索节点', subtitle: '复用现有 pgvector 服务', detail: '计划将问题向量化和检索包装成节点，先保持与现有查询链路相同的行为，再评估混合检索。', input: '工作流状态', output: '候选证据' },
      { title: '证据检查', subtitle: '用评测定义通过标准', detail: '计划检查候选资料是否足以回答问题。判断标准需要评测，不能把余弦分数当作正确率。', input: '问题 + 候选资料', output: '生成 / 改写 / 澄清分支' },
      { title: '有限次补检索', subtitle: '改写问题，控制尝试上限', detail: '证据不足时计划改写问题并补检索；达到次数上限后请求澄清。循环和退出条件都需要明确实现。', input: '证据不足 + 尝试次数', output: '更新的检索问题' },
      { title: '生成与引用', subtitle: '让结论连接到原文', detail: '计划保留文档和分块来源，将回答中的结论与实际片段关联；页码定位需要解析阶段先保存元数据。', input: '通过检查的证据', output: '有来源标记的回答' },
      { title: '追踪与恢复', subtitle: '逐步引入 checkpoint', detail: '在需要长任务或人工介入时评估检查点。图编排并不会自动完成持久化、重试幂等与会话隔离。', input: '执行状态与事件', output: '可观测、可恢复的任务' },
    ],
  },
]

export function getGuideFlowLayout(width: number) {
  const columns = width >= 1000 ? 6 : width >= 600 ? 3 : width >= 280 ? 2 : 1
  const rows = Math.ceil(6 / columns)
  const height = columns === 6 ? 220 : columns === 3 ? 310 : columns === 2 ? 360 : 580
  const padding = width < 400 ? 16 : 24
  const gap = columns === 6 ? 26 : columns === 3 ? 32 : 22
  const nodeWidth = Math.min(columns === 6 ? 150 : 170, (width - padding * 2 - gap * (columns - 1)) / columns)
  const nodeHeight = 68
  const horizontalSpace = columns > 1 ? (width - padding * 2 - nodeWidth) / (columns - 1) : 0
  const verticalSpace = rows > 1 ? (height - 48 - nodeHeight) / (rows - 1) : 0
  const points = Array.from({ length: 6 }, (_, index) => {
    const row = Math.floor(index / columns)
    const column = row % 2 === 0 ? index % columns : columns - 1 - index % columns
    return { x: columns === 1 ? width / 2 : padding + nodeWidth / 2 + column * horizontalSpace, y: rows === 1 ? height / 2 : 24 + nodeHeight / 2 + row * verticalSpace }
  })
  return { columns, rows, height, nodeWidth, nodeHeight, points, padding }
}

export function buildGuideFlowOption(flowId: string, width: number, selectedStep: number, tokens: Record<string, string> = {}): EChartsCoreOption {
  const flow = flows.find(item => item.id === flowId) || flows[0]
  const layout = getGuideFlowLayout(Math.max(220, width))
  const color = (role: string, fallback = 'currentColor') => tokens[role] || fallback
  return {
    animation: true,
    animationDuration: 650,
    animationDurationUpdate: 420,
    textStyle: { fontFamily: 'system-ui, -apple-system, "PingFang SC", sans-serif', color: color('text-2'), fontSize: 13 },
    tooltip: { trigger: 'item', confine: true, backgroundColor: color('surface', 'transparent'), borderColor: color('border'), padding: [11, 14], textStyle: { fontSize: 13, color: color('text-2'), lineHeight: 23 }, formatter: (params: unknown) => {
      if (!params || typeof params !== 'object' || !('data' in params)) return ''
      const data = params.data
      if (!data || typeof data !== 'object' || !('stepIndex' in data) || typeof data.stepIndex !== 'number') return ''
      const step = flow.steps[data.stepIndex]
      return step ? `${String(data.stepIndex + 1).padStart(2, '0')}  ${step.title}\n${step.subtitle}\n点击查看输入与输出` : ''
    } },
    aria: { enabled: true, label: { description: `${flow.label}六步示意。当前选择第${selectedStep + 1}步，${flow.steps[selectedStep].title}。下方按钮提供相同的节点选择功能。` } },
    series: [{
      id: `guide-flow-${flow.id}`, type: 'graph', layout: 'none', roam: false, draggable: false, preserveAspect: 'contain', nodeScaleRatio: 0,
      left: layout.padding + layout.nodeWidth / 2, right: layout.padding + layout.nodeWidth / 2,
      top: 24 + layout.nodeHeight / 2, bottom: 24 + layout.nodeHeight / 2,
      edgeSymbol: ['none', 'arrow'], edgeSymbolSize: [0, 7],
      lineStyle: { color: color('border'), width: 1.4, opacity: 1, curveness: 0 },
      emphasis: { disabled: false, scale: false, itemStyle: { borderColor: color('accent'), borderWidth: 1.5 }, lineStyle: { color: color('accent-border'), width: 1.7 } },
      data: flow.steps.map((step, index) => ({
        id: `step-${index}`, name: step.title, stepIndex: index, ...layout.points[index],
        symbol: 'roundRect', symbolSize: [layout.nodeWidth, layout.nodeHeight],
        itemStyle: { color: color(selectedStep === index ? 'accent-soft' : 'surface', 'transparent'), borderColor: color(selectedStep === index ? 'accent' : 'border'), borderWidth: selectedStep === index ? 1.5 : 1 },
        label: { show: true, position: 'inside', formatter: `{number|${String(index + 1).padStart(2, '0')}}\n{title|${step.title}}`, rich: {
          number: { color: color(selectedStep === index ? 'accent' : 'muted'), fontSize: 10, fontWeight: 650, lineHeight: 21 },
          title: { color: color(selectedStep === index ? 'accent' : 'text-2'), fontSize: 13, fontWeight: 550, lineHeight: 23 },
        } },
      })),
      links: flow.steps.slice(0, -1).map((_, index) => ({ id: `flow-link-${index}`, source: `step-${index}`, target: `step-${index + 1}`, lineStyle: { color: color(index < selectedStep ? 'accent-border' : 'border') } })),
    }],
  }
}

export default function GuideFlowExplorer({ initialFlow = 'ingestion' }: { initialFlow?: string }) {
  const { resolvedTheme } = useTheme()
  const [flowId, setFlowId] = useState(initialFlow)
  const [stepIndex, setStepIndex] = useState(0)
  const [canvasWidth, setCanvasWidth] = useState(800)
  const [canvasMeasured, setCanvasMeasured] = useState(false)
  const [chartTokens, setChartTokens] = useState<Record<string, string>>({})
  const [playPreference, setPlayPreference] = useState<'auto' | 'playing' | 'paused'>('auto')
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [inView, setInView] = useState(false)
  const [pageVisible, setPageVisible] = useState(() => typeof document === 'undefined' || !document.hidden)
  const canvasRef = useRef<HTMLDivElement>(null)
  const prefix = `guide-flow-${useId().replace(/:/g, '')}`
  const flow = flows.find(item => item.id === flowId) || flows[0]
  const step = flow.steps[stepIndex]
  const layout = getGuideFlowLayout(canvasWidth)
  const activeLink = stepIndex > 0 ? stepIndex - 1 : -1
  const flowPaths = layout.points.slice(0, -1).map((point, index) => {
    const next = layout.points[index + 1]
    if (Math.abs(point.y - next.y) < 1) {
      const direction = Math.sign(next.x - point.x)
      return `M ${point.x + direction * (layout.nodeWidth / 2 + 3)} ${point.y} L ${next.x - direction * (layout.nodeWidth / 2 + 8)} ${next.y}`
    }
    return `M ${point.x} ${point.y + layout.nodeHeight / 2 + 3} L ${next.x} ${next.y - layout.nodeHeight / 2 - 8}`
  })
  const wantsPlayback = playPreference === 'playing' || (playPreference === 'auto' && canvasMeasured && canvasWidth > 720)
  const playing = wantsPlayback && !reducedMotion && inView && pageVisible
  const option = useMemo(() => buildGuideFlowOption(flow.id, canvasWidth, stepIndex, chartTokens), [flow.id, canvasWidth, stepIndex, chartTokens])
  const icons = [ArrowUpTrayIcon, ArrowDownTrayIcon, BeakerIcon]

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const update = () => {
      const width = Math.round(canvas.clientWidth)
      if (width > 0) { setCanvasWidth(width); setCanvasMeasured(true) }
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (canvasRef.current) setChartTokens(readChartTokens(canvasRef.current))
  }, [resolvedTheme])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => setReducedMotion(preference.matches)
    const updateVisibility = () => setPageVisible(!document.hidden)
    const observer = new IntersectionObserver(entries => setInView(entries.some(entry => entry.isIntersecting)), { threshold: .15 })
    if (canvasRef.current) observer.observe(canvasRef.current)
    preference.addEventListener('change', updateMotion)
    document.addEventListener('visibilitychange', updateVisibility)
    return () => { observer.disconnect(); preference.removeEventListener('change', updateMotion); document.removeEventListener('visibilitychange', updateVisibility) }
  }, [])

  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => setStepIndex(index => (index + 1) % flow.steps.length), 3500)
    return () => window.clearTimeout(timer)
  }, [playing, stepIndex, flow.steps.length])

  const selectFlow = (id: string) => { setPlayPreference('paused'); setFlowId(id); setStepIndex(0) }
  const selectStep = (index: number) => { setPlayPreference('paused'); setStepIndex(index) }

  return <section className="guide-flow-explorer" aria-label="交互式系统流程">
    <div className="guide-flow-topline"><div><span className="guide-flow-eyebrow">交互流程图</span><h2>顺着数据，看懂系统</h2></div><span className="guide-flow-hint">点击步骤，查看输入与输出 <ChevronRightIcon /></span></div>
    <div className="guide-flow-tabs" role="tablist" aria-label="选择系统流程">{flows.map((item, index) => {
      const Icon = icons[index]
      return <button type="button" key={item.id} role="tab" id={`${prefix}-tab-${item.id}`} aria-selected={item.id === flow.id} aria-controls={`${prefix}-panel`} tabIndex={item.id === flow.id ? 0 : -1} onClick={() => selectFlow(item.id)} onKeyDown={event => {
        const next = event.key === 'ArrowRight' ? (index + 1) % flows.length : event.key === 'ArrowLeft' ? (index + flows.length - 1) % flows.length : event.key === 'Home' ? 0 : event.key === 'End' ? flows.length - 1 : -1
        if (next >= 0) { event.preventDefault(); selectFlow(flows[next].id); document.getElementById(`${prefix}-tab-${flows[next].id}`)?.focus() }
      }}><Icon />{item.label}<small>{item.status}</small></button>
    })}</div>
    <div id={`${prefix}-panel`} role="tabpanel" aria-labelledby={`${prefix}-tab-${flow.id}`} className="guide-flow-panel">
      <div className="guide-flow-canvas" ref={canvasRef}>
        <div className="guide-flow-canvas-label"><span className={`guide-flow-status-dot ${flow.status === '规划中' ? 'is-planned' : ''}`} />{flow.status === '规划中' ? '规划示意 · 尚未实现' : '当前实现 · 流程示意'}<div className="guide-flow-playback"><span>{playing ? `正在讲解 ${String(stepIndex + 1).padStart(2, '0')} / ${flow.steps.length}` : `${flow.steps.length} 个步骤`}</span><button type="button" aria-pressed={wantsPlayback && !reducedMotion} aria-controls={`${prefix}-details`} disabled={reducedMotion} title={reducedMotion ? '已遵循系统减少动态效果设置，可手动选择步骤' : '按步骤循环讲解，仅为流程示意'} onClick={() => setPlayPreference(wantsPlayback ? 'paused' : 'playing')}>{wantsPlayback && !reducedMotion ? <PauseIcon /> : <PlayIcon />}{wantsPlayback && !reducedMotion ? '暂停' : '播放流程'}</button></div></div>
        <div className={`guide-flow-chart-wrap ${playing ? 'is-playing' : ''}`} style={{ height: layout.height }}><EChartCanvas option={option} ariaLabel={`${flow.label}六步流程。可点击节点或使用下方步骤按钮查看说明。`} className="guide-flow-chart" onClick={event => {
          const data = event.data
          if (data && typeof data === 'object' && 'stepIndex' in data && typeof data.stepIndex === 'number' && flow.steps[data.stepIndex]) selectStep(data.stepIndex)
        }} /><svg className="guide-flow-motion-layer" viewBox={`0 0 ${canvasWidth} ${layout.height}`} aria-hidden="true">{flowPaths.map((path, index) => <g key={`${flow.id}-${index}`} className={index === activeLink ? 'is-active' : ''}><path d={path} /><circle r="3" style={{ offsetPath: `path('${path}')` }} /></g>)}</svg></div>
      </div>
      <div className="guide-flow-sequence" role="group" aria-label="选择流程步骤">{flow.steps.map((item, index) => <button type="button" key={item.title} aria-pressed={stepIndex === index} aria-controls={`${prefix}-details`} onClick={() => selectStep(index)}><span>{String(index + 1).padStart(2, '0')}</span>{item.title}</button>)}</div>
      <div id={`${prefix}-details`} className="guide-flow-details" aria-live={playing ? 'off' : 'polite'}><div key={`${flow.id}-${stepIndex}`} className="guide-flow-detail-title"><span>步骤 {String(stepIndex + 1).padStart(2, '0')} / {flow.steps.length}</span><div className="guide-flow-detail-heading"><h3>{step.title}</h3><Link to={flow.route}>阅读章节 <ArrowRightIcon /></Link></div><p className="guide-flow-step-subtitle">{step.subtitle}</p><p>{step.detail}</p></div><div className="guide-flow-io"><div key={`${flow.id}-${stepIndex}-input`}><span>输入</span><p>{step.input}</p></div><ArrowRightIcon /><div key={`${flow.id}-${stepIndex}-output`}><span>输出</span><p>{step.output}</p></div></div></div>
    </div>
    <div className="guide-flow-caption"><CheckIcon />流程示意可循环讲解，手动选择步骤即暂停；不代表实时任务或建设状态变化。</div>
  </section>
}
