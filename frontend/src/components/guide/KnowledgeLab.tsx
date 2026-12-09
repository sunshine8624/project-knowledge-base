import { useId, useMemo, useState, type CSSProperties } from 'react'
import { ArrowPathIcon, ArrowRightIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, DocumentTextIcon, MagnifyingGlassIcon, PauseIcon, PlayIcon, AssistantIcon, SculptedIconProvider } from '../icons'
import { chapterScenes, type LabScene } from '../../content/guide/motion-scenes'
import { useMotionPlayback } from '../../hooks/useMotionPlayback'
import KnowledgeScene, { type KnowledgeObject } from './KnowledgeScene'
import '../../styles/knowledge-lab.css'

const sampleWords = ['知识', '来自', '文档', '中的', '真实', '内容', '系统', '先将', '资料', '解析', '切成', '片段', '再将', '片段', '转为', '向量', '提问', '之后', '寻找', '相关', '依据', '组织', '可靠', '回答']
const pipelineStages = ['上传资料', '解析分块', '向量索引', '语义召回', '组织回答', '流式输出']
const pipelineObjects: KnowledgeObject[] = ['document', 'chunks', 'database', 'search', 'answer', 'stream']
const agentObjects: KnowledgeObject[] = ['document', 'search', 'agent', 'answer', 'stream', 'search', 'answer']
const pipelineDetails = [
  ['原始资料 → 文档文件', '文件是知识链路的起点。格式和内容会影响后续文本提取。'],
  ['文档文本 → 有序片段', '保留片段的上下文，才能为后面的检索提供有用的资料。'],
  ['文本片段 → 向量记录', '向量化让文本可以按语义比较；记录与文档信息共同保存。'],
  ['问题向量 → 候选片段', '在同一向量空间中查找相近资料，选出 Top K 个候选。'],
  ['问题 + 参考资料 → 提示词', '把相关片段放入上下文，为生成回答提供参考依据。'],
  ['响应事件 → 界面文本', '先接收检索信息，再逐段显示回答，直至本次响应结束。'],
]
const vectors = [
  { name: '导入文档', x: 22, y: 30, group: 0 }, { name: '解析与分块', x: 30, y: 45, group: 0 }, { name: '上传资料', x: 17, y: 49, group: 0 },
  { name: '退款流程', x: 73, y: 24, group: 1 }, { name: '售后政策', x: 82, y: 39, group: 1 }, { name: '退货条件', x: 64, y: 39, group: 1 },
  { name: '向量索引', x: 52, y: 76, group: 2 }, { name: '语义检索', x: 68, y: 82, group: 2 }, { name: '相似度', x: 42, y: 85, group: 2 },
]
const queries = [
  { label: '如何上传资料？', x: 23, y: 40, answer: '“上传资料”“导入文档”等片段被关联，即使表述不完全相同。' },
  { label: '申请退款有什么条件？', x: 73, y: 34, answer: '问题移动到售后主题附近，相关规则成为更近的候选资料。' },
  { label: '系统怎样找到相关资料？', x: 54, y: 80, answer: '检索和索引主题被关联。真实系统在 1536 / 768 维空间中比较向量。' },
]
const candidates = [
  { id: 'A', name: '退款申请条件', vector: .91, relevance: .98, content: '满足期限与商品状态要求后，可发起退款申请。' },
  { id: 'B', name: '订单与支付方式', vector: .87, relevance: .51, content: '介绍订单查询及可使用的支付渠道。' },
  { id: 'C', name: '退款处理步骤', vector: .84, relevance: .94, content: '提交申请、审核资料，通过后原路退回款项。' },
  { id: 'D', name: '售后联系方式', vector: .77, relevance: .68, content: '列出售后渠道和人工服务时间。' },
  { id: 'E', name: '物流配送说明', vector: .63, relevance: .26, content: '说明商品发货、运输与签收安排。' },
]
const streamParts = ['处理完成后，', '进入「知识问答」，', '输入你的问题。', '系统会检索相关资料，', '并逐段生成回答。']

export function buildSampleWindows(size: number, overlap: number, length = sampleWords.length) {
  const windows: { start: number; end: number }[] = []
  const width = Math.max(1, Math.floor(size))
  const stride = Math.max(1, width - Math.max(0, Math.floor(overlap)))
  for (let start = 0; start < length; start += stride) {
    const end = Math.min(length, start + width)
    windows.push({ start, end })
    if (end === length) break
  }
  return windows
}

export default function KnowledgeLab({ chapter }: { chapter: string }) {
  const scene = chapterScenes[chapter]
  return scene ? <Lab key={chapter} scene={scene} /> : null
}

function Lab({ scene }: { scene: LabScene }) {
  const [size, setSize] = useState(8)
  const [overlap, setOverlap] = useState(2)
  const [topK, setTopK] = useState(3)
  const [rerank, setRerank] = useState(true)
  const [sufficient, setSufficient] = useState(true)
  const id = useId()
  const windows = useMemo(() => buildSampleWindows(size, overlap), [size, overlap])
  const stages = scene.stages || (scene.kind === 'agent' ? ['接收问题', '检索证据', '检查证据', '组织回答', '完成交付'] : pipelineStages)
  const count = scene.kind === 'chunks' ? windows.length : scene.kind === 'vectors' ? queries.length : scene.kind === 'retrieval' ? 3 : scene.kind === 'stream' ? 7 : scene.kind === 'agent' && !scene.stages && !sufficient ? 7 : stages.length
  const motion = useMotionPlayback(count, scene.kind === 'stream' ? 1200 : 2800)
  const { step } = motion
  const pauseFor = (action: () => void) => { motion.select(0); action() }
  const selectedWindow = windows[Math.min(step, windows.length - 1)]
  const ranked = [...candidates.slice(0, topK)].sort((a, b) => rerank && step >= 2 ? b.relevance - a.relevance : b.vector - a.vector)
  const vectorQuery = queries[Math.min(step, 2)]
  const agentStages = !scene.stages && !sufficient ? ['接收问题', '检索证据', '证据不足', '改写问题', '补检索一次', '再次检查', '请求澄清'] : stages
  const flowStages = (scene.kind === 'agent' ? agentStages : stages).map((title, index) => ({ title, object: (scene.kind === 'agent' ? agentObjects : pipelineObjects)[index % (scene.kind === 'agent' ? agentObjects.length : pipelineObjects.length)] }))

  let caption = ''
  let detail = ''
  if (scene.kind === 'chunks') {
    caption = `片段 ${step + 1} / ${windows.length} · 第 ${selectedWindow.start + 1}—${selectedWindow.end} 个词组`
    detail = `窗口包含最多 ${size} 个示例词组，相邻窗口保留 ${overlap} 个重叠词组。调整参数可以看到片段数量和边界的变化。`
  } else if (scene.kind === 'vectors') {
    caption = vectorQuery.label
    detail = vectorQuery.answer
  } else if (scene.kind === 'retrieval') {
    caption = ['先理解问题', `召回前 ${topK} 个候选`, rerank ? '再按问题相关性重排' : '保留向量召回顺序'][step]
    detail = '候选和分数为固定讲解样本。重排只改变已召回的候选顺序，不能补回未被 Top K 选中的片段。'
  } else if (scene.kind === 'stream') {
    caption = step === 0 ? 'metadata · 检索依据先到达' : step === 6 ? 'done · 本次响应结束' : `delta · 第 ${step} 段文本到达`
    detail = '这里按固定样本播放协议过程；实际问答页仅根据真实的服务端事件更新状态。'
  } else if (scene.kind === 'agent') {
    caption = agentStages[step]
    detail = !scene.stages ? sufficient ? '证据充分时进入生成分支，输出回答与来源信息。' : step >= 3 ? '一次补检索后仍缺少证据，本示例进入澄清分支，避免无限循环。' : '证据不足时先检查是否能补充资料，再决定下一步。' : `规划中的第 ${step + 1} 个环节：${agentStages[step]}。具体实现、验收与边界请结合本章正文。`
  } else {
    caption = stages[step]
    detail = scene.stages ? `请求经过「${stages[step]}」，再将结果传递给后续模块。` : pipelineDetails[step][1]
  }

  return <section ref={motion.ref} className={`guide-lab is-${scene.kind} ${motion.playing ? 'is-playing' : ''}`} aria-labelledby={`${id}-title`} style={{ '--lab-play-state': motion.playing ? 'running' : 'paused' } as CSSProperties}>
    <header className="guide-lab-heading"><div><span className="guide-lab-eyebrow"><span />INTERACTIVE EXPLAINER <small>{scene.planned ? '规划演示' : '原理实验'}</small></span><h2 id={`${id}-title`}>{scene.title}</h2><p>{scene.description}</p></div><div className="guide-lab-playback"><button type="button" disabled={motion.reducedMotion} aria-label={motion.requested && !motion.reducedMotion ? '暂停原理动画' : '播放原理动画'} title={motion.reducedMotion ? '已遵循系统减少动态效果设置，请手动选择步骤' : undefined} onClick={motion.toggle}>{motion.requested && !motion.reducedMotion ? <PauseIcon /> : <PlayIcon />}<span>{motion.reducedMotion ? '手动浏览' : motion.requested ? '暂停' : '播放'}</span></button><button type="button" aria-label="从头演示" onClick={motion.restart}><ArrowPathIcon /></button></div></header>

    <SculptedIconProvider><div className="guide-lab-surface knowledge-demo-theme">
      <div className="guide-lab-surface-label"><span><i />{scene.kind === 'pipeline' || scene.kind === 'agent' ? 'KNOWLEDGE FLOW' : scene.kind === 'chunks' ? 'DOCUMENT CHUNKING' : scene.kind === 'vectors' ? 'SEMANTIC SPACE' : scene.kind === 'retrieval' ? 'RETRIEVAL & RANKING' : 'STREAMING RESPONSE'}</span><small>{scene.planned ? '规划链路示意' : '固定样本 · 原理演示'}</small></div>
      {scene.kind === 'chunks' && <>
        <div className="guide-lab-controls"><label htmlFor={`${id}-size`}>窗口大小 <strong>{size}</strong><input id={`${id}-size`} type="range" min={4} max={12} value={size} onChange={event => pauseFor(() => { const next = Number(event.target.value); setSize(next); setOverlap(current => Math.min(current, next - 1)) })} /></label><label htmlFor={`${id}-overlap`}>重叠词组 <strong>{overlap}</strong><input id={`${id}-overlap`} type="range" min={0} max={Math.min(5, size - 1)} value={overlap} onChange={event => pauseFor(() => setOverlap(Number(event.target.value)))} /></label><span className="guide-lab-unit">24 个示例词组 → {windows.length} 个片段</span></div>
        <div className="guide-lab-token-grid" aria-label="分块窗口中的示例文本">{sampleWords.map((word, index) => <span key={index} className={`${index >= selectedWindow.start && index < selectedWindow.end ? 'is-in-window' : ''} ${step > 0 && index >= selectedWindow.start && index < selectedWindow.start + overlap ? 'is-overlap' : ''}`}><small>{String(index + 1).padStart(2, '0')}</small>{word}</span>)}</div>
        <div className="guide-lab-chunk-rail" aria-label="选择示例分块">{windows.map((window, index) => <button type="button" key={window.start} aria-pressed={step === index} onClick={() => motion.select(index)}><span>片段 {String(index + 1).padStart(2, '0')}</span><span className="guide-lab-range-track"><i style={{ left: `${window.start / 24 * 100}%`, width: `${(window.end - window.start) / 24 * 100}%` }} /></span><small>{window.start + 1}—{window.end}</small></button>)}</div>
        <div className="guide-lab-legend"><span><i />当前窗口</span><span><i className="is-overlap" />保留的重叠上下文</span></div>
      </>}

      {scene.kind === 'vectors' && <><div className="guide-lab-query-switch" role="group" aria-label="选择语义问题">{queries.map((query, index) => <button type="button" key={query.label} aria-pressed={step === index} onClick={() => motion.select(index)}>{query.label}</button>)}</div><div className="guide-lab-vector-layout"><div className="guide-lab-vector-space" aria-label="二维语义空间示意"><span className="guide-lab-space-label">SEMANTIC SPACE · 示意</span><div className="guide-lab-query-orbit" style={{ left: `${vectorQuery.x}%`, top: `${vectorQuery.y}%` }}><span /><i /><b>问题</b></div>{vectors.map(point => <div key={point.name} className={`guide-lab-vector-dot ${point.group === step ? 'is-near' : ''}`} style={{ left: `${point.x}%`, top: `${point.y}%` }}><i /><span>{point.name}</span></div>)}</div><div className="guide-lab-neighbors"><small>语义邻近片段</small>{vectors.filter(point => point.group === step).map((point, index) => <div className="guide-lab-neighbor" key={point.name}><span>0{index + 1}</span><strong>{point.name}</strong><ArrowRightIcon /></div>)}<p>语义接近的表达可以关联到一起。真实结果取决于 Embedding 模型与实际文档。</p></div></div></>}

      {scene.kind === 'retrieval' && <><div className="guide-lab-controls"><label htmlFor={`${id}-topk`}>Top K <strong>{topK}</strong><input id={`${id}-topk`} type="range" min={1} max={5} value={topK} onChange={event => pauseFor(() => { setTopK(Number(event.target.value)); motion.select(1) })} /></label><button type="button" className="guide-lab-toggle" aria-pressed={rerank} onClick={() => { setRerank(value => !value); motion.select(2) }}><span><i /></span>相关性重排 {rerank ? '已开启' : '已关闭'}</button></div><div className="guide-lab-question"><MagnifyingGlassIcon /><span>示例问题</span><strong>申请退款，需要满足什么条件？</strong></div><div className={`guide-lab-ranking ${step === 0 ? 'is-pending' : ''}`}>{candidates.map(candidate => {
        const rank = ranked.findIndex(item => item.id === candidate.id)
        const included = rank >= 0
        const displayRank = included ? rank : topK + candidates.filter(item => item.vector > candidate.vector).length - topK
        return <div key={candidate.id} className={`guide-lab-rank-row ${included ? 'is-selected' : ''}`} style={{ top: `${displayRank * 58}px` }}><span>{candidate.id}</span><div><strong>{candidate.name}</strong><div className="guide-lab-score-track"><i style={{ width: `${(step >= 2 && rerank ? candidate.relevance : candidate.vector) * 100}%` }} /></div></div><small>{included ? step >= 2 && rerank ? `示例评分 ${candidate.relevance.toFixed(2)}` : `示例相似度 ${candidate.vector.toFixed(2)}` : '未入选'}</small>{included && <CheckIcon />}</div>
      })}</div><div className="guide-lab-retrieval-result"><span>{step < 2 ? '候选资料' : '回答上下文'}</span>{step === 0 ? '等待问题向量化…' : ranked.map(item => item.name).join(' → ')}</div></>}

      {scene.kind === 'stream' && <div className="guide-lab-stream"><div className="guide-lab-event-log"><div><span>EVENT STREAM</span><small>示例事件</small></div>{['metadata', ...streamParts.map(() => 'delta'), 'done'].map((event, index) => <div className={`guide-lab-event ${index <= step ? 'has-arrived' : ''} ${index === step ? 'is-current' : ''}`} key={index}><span>{String(index + 1).padStart(2, '0')}</span><code>{event}</code><small>{index === 0 ? '检索片段 × 2' : index === 6 ? '响应结束' : `文本片段 ${index}`}</small><i /></div>)}</div><div className="guide-lab-stream-answer"><div><AssistantIcon /><strong>知识助手</strong><span>{step === 6 ? '已完成' : '生成示意'}</span></div><span className="guide-lab-evidence"><DocumentTextIcon />项目手册 · 2 个参考片段</span><p>{step === 0 ? <span className="guide-lab-waiting">检索信息已到达，等待回答文本…</span> : streamParts.slice(0, Math.min(step, 5)).map((part, index) => <span className="guide-lab-text-part" key={`${step === 0 ? 'reset' : 'part'}-${index}`}>{part}</span>)}{step > 0 && step < 6 && <i className="guide-lab-caret" />}</p></div></div>}

      {(scene.kind === 'pipeline' || scene.kind === 'agent') && <>{scene.kind === 'agent' && !scene.stages && <div className="guide-lab-query-switch" role="group" aria-label="选择证据场景"><button type="button" aria-pressed={sufficient} onClick={() => pauseFor(() => setSufficient(true))}>证据充分 · 生成回答</button><button type="button" aria-pressed={!sufficient} onClick={() => pauseFor(() => setSufficient(false))}>证据不足 · 补检索与澄清</button></div>}
        <KnowledgeScene stages={flowStages} active={step} onSelect={motion.select} playing={motion.playing} />
        <div className="guide-lab-packet"><span className="guide-lab-packet-marker" aria-hidden="true">{String(step + 1).padStart(2, '0')}</span><div><small>{scene.kind === 'agent' ? '规划节点' : '数据转换'}</small><strong>{scene.kind === 'pipeline' && !scene.stages ? pipelineDetails[step][0] : `${agentStages[step] || stages[step]} → ${agentStages[step + 1] || stages[step + 1] || '本次流程结束'}`}</strong></div><span className="guide-lab-packet-bars" aria-hidden="true">{Array.from({ length: 14 }, (_, index) => <i key={index} style={{ '--bar-height': `${12 + (index * 7 % 22)}px`, '--bar-delay': `${index * 70}ms` } as CSSProperties} />)}</span></div></>}
    </div></SculptedIconProvider>

    <div className="guide-lab-caption" aria-live={motion.playing ? 'off' : 'polite'}><div key={caption}><span>{String(step + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}</span><strong>{caption}</strong><p>{detail}</p></div><div className="guide-lab-stepper"><button type="button" aria-label="上一步原理演示" disabled={step === 0} onClick={() => motion.select(step - 1)}><ChevronLeftIcon /></button><button type="button" aria-label="下一步原理演示" disabled={step === count - 1} onClick={() => motion.select(step + 1)}><ChevronRightIcon /></button></div></div>
    <footer className="guide-lab-footnote">{scene.planned ? '规划示意 · 不代表能力已上线' : '固定样本 · 非真实任务或运行指标'}<span>{motion.reducedMotion ? '减少动态效果已开启，可手动逐步浏览' : '手动选择即暂停 · 离开可视区域自动暂停'}</span></footer>
  </section>
}
