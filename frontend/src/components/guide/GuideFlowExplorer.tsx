import { useId, useState } from 'react'
import { ArrowDownTrayIcon, ArrowRightIcon, ArrowUpTrayIcon, BeakerIcon, CheckIcon, ChevronRightIcon, PauseIcon, PlayIcon } from '../icons'
import { Link } from 'react-router-dom'
import { useMotionPlayback } from '../../hooks/useMotionPlayback'
import KnowledgeScene, { type KnowledgeObject } from './KnowledgeScene'
import '../../styles/guide-flow.css'

type FlowStep = { title: string; subtitle: string; detail: string; input: string; output: string }
const flows: { id: string; label: string; status: string; route: string; steps: FlowStep[] }[] = [
  {
    id: 'ingestion', label: '文档入库', status: '当前实现', route: '/guide/ingestion', steps: [
      { title: '上传文档', subtitle: 'PDF / DOCX / TXT / MD', detail: '接收文件与分块配置，校验文件类型、窗口大小和重叠参数，为这份文档创建唯一 ID，并保存原始文件。', input: '文件 + 分块参数 + 服务商', output: '文档 ID 与原始文件' },
      { title: '解析与清洗', subtitle: '让不同文件变成纯文本', detail: '按文件格式提取文本；PDF 自动识别截图、扫描页与图片表格，视觉结果按页合并正文并参与检索，无需手动描述。', input: '原始文档', output: '清洗后的文本' },
      { title: '向量接口预检', subtitle: '先检查权限与维度', detail: '用短文本调用 Embedding，确认接口可用且返回正确维度，避免完成耗时语义分析后才发现无法入库。', input: '服务商配置 + 短测试文本', output: '接口可用与维度校验' },
      { title: '文本分块', subtitle: '滑动窗口 / 语义策略', detail: '把文本组织成可检索片段。滑动窗口使用 token 计数和 overlap；PDF 按页及长页分批处理；其他格式的语义模式仍有 8000 字符限制，混合模式仍待补齐。', input: '文本 + 分块策略', output: '有序文本片段' },
      { title: '生成 Embedding', subtitle: 'OpenAI 每批 32 个 · 百炼最多 10 个', detail: '将分块批量转换为向量，并检查接口结果数量与顺序。文档和问题需要使用同一向量空间才能正确比较。', input: '文本片段列表', output: '1536 / 1024 维向量' },
      { title: '写入并发布', subtitle: 'Qdrant', detail: '先分批写入 Qdrant 分块，完成后发布文档记录。写入失败时尽力清理，未发布分块不会被召回；导出文件独立生成。', input: '文档信息 + 片段 + 向量', output: '可查询的文档与向量索引' },
    ],
  },
  {
    id: 'retrieval', label: '检索问答', status: '当前实现', route: '/guide/retrieval', steps: [
      { title: '接收问题', subtitle: '问题 + 模型 + Top K', detail: '前端发送当前问题、服务商、聊天模型、Top K 和重排开关。现阶段不会把浏览器聊天历史发送到后端。', input: '自然语言问题', output: '经过参数校验的请求' },
      { title: '问题向量化', subtitle: '与入库模型保持一致', detail: '调用对应服务商的 Embedding 模型生成问题向量，维度与目标向量集合一致；不同服务商的数据不跨集合检索。', input: '问题 + 服务商', output: '查询向量' },
      { title: '语义检索', subtitle: 'HNSW · Cosine · Top K', detail: '在 Qdrant 对应集合中检索已发布文档的分块，直接返回余弦相似度。没有结果时直接提示先上传文档。', input: '查询向量 + Top K', output: '候选片段与相似度' },
      { title: '可选重排', subtitle: '用聊天模型再评一次分', detail: '开启后尝试按问题相关性给候选片段评分。当前重排失败会保留原有顺序继续生成，降级状态尚未显式展示。', input: '问题 + 候选片段', output: '排序后的片段' },
      { title: '构建上下文', subtitle: '参考资料 + 用户问题', detail: '把召回内容拼入提示词，并要求模型依据参考资料回答；这一步尚未实现独立的上下文 token 预算。', input: '候选片段 + 问题', output: '生成提示词' },
      { title: '流式回答', subtitle: 'metadata → delta → done', detail: '先返回检索详情，再逐段发送回答文本。界面可查看召回片段、相似度和提示词，新 PDF 片段带文件名与页码；答案中的精确点击引用待实现。', input: '生成提示词', output: '回答 + 检索详情' },
    ],
  },
  {
    id: 'agent', label: '未来 Agent', status: '规划中', route: '/guide/langgraph', steps: [
      { title: '会话与状态', subtitle: 'State / Context', detail: '计划明确区分节点共享数据与运行依赖，逐步设计服务端会话、历史裁剪和执行状态。当前尚未实现。', input: '问题 + 会话信息', output: '工作流初始状态' },
      { title: '检索节点', subtitle: '复用现有 Qdrant 服务', detail: '计划将问题向量化和检索包装成节点，先保持与现有查询链路相同的行为，再评估混合检索。', input: '工作流状态', output: '候选证据' },
      { title: '证据检查', subtitle: '用评测定义通过标准', detail: '计划检查候选资料是否足以回答问题。判断标准需要评测，不能把余弦分数当作正确率。', input: '问题 + 候选资料', output: '生成 / 改写 / 澄清分支' },
      { title: '有限次补检索', subtitle: '改写问题，控制尝试上限', detail: '证据不足时计划改写问题并补检索；达到次数上限后请求澄清。循环和退出条件都需要明确实现。', input: '证据不足 + 尝试次数', output: '更新的检索问题' },
      { title: '生成与引用', subtitle: '让结论连接到原文', detail: '计划保留文档和分块来源，将回答中的结论与实际片段关联；页码定位需要解析阶段先保存元数据。', input: '通过检查的证据', output: '有来源标记的回答' },
      { title: '追踪与恢复', subtitle: '逐步引入 checkpoint', detail: '在需要长任务或人工介入时评估检查点。图编排并不会自动完成持久化、重试幂等与会话隔离。', input: '执行状态与事件', output: '可观测、可恢复的任务' },
    ],
  },
]

const flowObjects: Record<string, KnowledgeObject[]> = {
  ingestion: ['document', 'chunks', 'search', 'chunks', 'agent', 'database'],
  retrieval: ['document', 'agent', 'search', 'chunks', 'answer', 'stream'],
  agent: ['document', 'search', 'agent', 'search', 'answer', 'database'],
}

export default function GuideFlowExplorer({ initialFlow = 'ingestion' }: { initialFlow?: string }) {
  const [flowId, setFlowId] = useState(initialFlow)
  const motion = useMotionPlayback(6, 3500)
  const prefix = `guide-flow-${useId().replace(/:/g, '')}`
  const flow = flows.find(item => item.id === flowId) || flows[0]
  const step = flow.steps[motion.step]
  const icons = [ArrowUpTrayIcon, ArrowDownTrayIcon, BeakerIcon]
  const stages = flow.steps.map((item, index) => ({ title: item.title, object: flowObjects[flow.id][index] }))
  const selectFlow = (id: string) => { motion.select(0); setFlowId(id) }

  return <section ref={motion.ref} className="guide-flow-explorer" aria-label="交互式系统流程">
    <div className="guide-flow-topline"><div><span className="guide-flow-eyebrow">交互流程图</span><h2>顺着数据，看懂系统</h2></div><span className="guide-flow-hint">点击步骤，查看输入与输出 <ChevronRightIcon /></span></div>
    <div className="guide-flow-tabs" role="tablist" aria-label="选择系统流程">{flows.map((item, index) => {
      const Icon = icons[index]
      return <button type="button" key={item.id} role="tab" id={`${prefix}-tab-${item.id}`} aria-selected={item.id === flow.id} aria-controls={`${prefix}-panel`} tabIndex={item.id === flow.id ? 0 : -1} onClick={() => selectFlow(item.id)} onKeyDown={event => {
        const next = event.key === 'ArrowRight' ? (index + 1) % flows.length : event.key === 'ArrowLeft' ? (index + flows.length - 1) % flows.length : event.key === 'Home' ? 0 : event.key === 'End' ? flows.length - 1 : -1
        if (next >= 0) { event.preventDefault(); selectFlow(flows[next].id); document.getElementById(`${prefix}-tab-${flows[next].id}`)?.focus() }
      }}><Icon />{item.label}<small>{item.status}</small></button>
    })}</div>
    <div id={`${prefix}-panel`} role="tabpanel" aria-labelledby={`${prefix}-tab-${flow.id}`} className="guide-flow-panel knowledge-demo-theme">
      <div className="guide-flow-canvas">
        <div className="guide-flow-canvas-label"><span className={`guide-flow-status-dot ${flow.status === '规划中' ? 'is-planned' : ''}`} />{flow.status === '规划中' ? '规划示意 · 尚未实现' : '当前实现 · 流程示意'}<div className="guide-flow-playback"><span>{motion.playing ? `正在讲解 ${String(motion.step + 1).padStart(2, '0')} / ${flow.steps.length}` : `${flow.steps.length} 个步骤`}</span><button type="button" aria-pressed={motion.requested && !motion.reducedMotion} aria-controls={`${prefix}-details`} disabled={motion.reducedMotion} title={motion.reducedMotion ? '已遵循系统减少动态效果设置，可手动选择步骤' : '按步骤循环讲解，仅为流程示意'} onClick={motion.toggle}>{motion.requested && !motion.reducedMotion ? <PauseIcon /> : <PlayIcon />}{motion.reducedMotion ? '手动浏览' : motion.requested ? '暂停' : '播放流程'}</button></div></div>
        <KnowledgeScene stages={stages} active={motion.step} onSelect={motion.select} playing={motion.playing} label="选择流程步骤" />
      </div>
      <div id={`${prefix}-details`} className="guide-flow-details" aria-live={motion.playing ? 'off' : 'polite'}><div key={`${flow.id}-${motion.step}`} className="guide-flow-detail-title"><span>步骤 {String(motion.step + 1).padStart(2, '0')} / {flow.steps.length}</span><div className="guide-flow-detail-heading"><h3>{step.title}</h3><Link to={flow.route}>阅读章节 <ArrowRightIcon /></Link></div><p className="guide-flow-step-subtitle">{step.subtitle}</p><p>{step.detail}</p></div><div className="guide-flow-io"><div key={`${flow.id}-${motion.step}-input`}><span>输入</span><p>{step.input}</p></div><ArrowRightIcon /><div key={`${flow.id}-${motion.step}-output`}><span>输出</span><p>{step.output}</p></div></div></div>
    </div>
    <div className="guide-flow-caption"><CheckIcon />流程示意可循环讲解，手动选择步骤即暂停；不代表实时任务或建设状态变化。</div>
  </section>
}
