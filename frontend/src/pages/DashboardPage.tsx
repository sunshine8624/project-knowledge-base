import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowPathIcon, ArrowRightIcon, ArrowUpTrayIcon, ArrowUpRightIcon, BoltIcon, ChatBubbleLeftRightIcon, CheckCircleIcon, CircleStackIcon, ClockIcon, CpuChipIcon, CubeTransparentIcon, DocumentDuplicateIcon, DocumentTextIcon, FunnelIcon, MagnifyingGlassIcon, ShareIcon, ShieldCheckIcon, SparklesIcon, Squares2X2Icon, PauseIcon, PlayIcon, SculptedIconProvider } from '../components/icons'
import { getDocumentList, getErrorMessage, type DocumentInfo } from '../api/ragApi'
import { projectMilestones } from '../content/guide/progress'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import { useMotionPlayback } from '../hooks/useMotionPlayback'
import '../styles/dashboard.css'

const capabilities = [
  { title: '文档解析与智能分块', description: '支持四种文档格式、token 滑动窗口与 LLM 语义分块；长文与混合模式边界在手册中持续跟进。', tag: 'Ingestion', Icon: DocumentDuplicateIcon, href: '/guide/ingestion' },
  { title: 'Qdrant + HNSW', description: '文档与向量统一保存在 Qdrant，使用余弦相似度召回，先写分块再发布文档。', tag: 'Retrieval', Icon: CircleStackIcon, href: '/guide/storage' },
  { title: 'LLM 相关性重排', description: '按问题与候选片段的相关性重新排序。可按需开启，失败时沿用原始召回顺序。', tag: 'Ranking', Icon: FunnelIcon, href: '/guide/retrieval' },
  { title: 'SSE 流式问答', description: '逐段展示生成内容，查看召回片段、相似度和实际提示词，理解回答来自哪些资料。', tag: 'Streaming', Icon: BoltIcon, href: '/chat' },
  { title: '双服务商模型接入', description: '接入 OpenAI 兼容服务与百炼，上传分析和回答模型分别选择，向量化按服务商使用 Embedding。', tag: 'Models', Icon: CpuChipIcon, href: '/settings' },
  { title: '向量预检与错误反馈', description: '入库前检查向量接口和维度，结合接口错误与请求阶段记录，定位文档处理中的问题。', tag: 'Reliability', Icon: ShieldCheckIcon, href: '/guide/operations' },
]
const pipeline = [
  { title: '文档上传', detail: 'PDF · DOCX · TXT · MD', Icon: ArrowUpTrayIcon, href: '/' },
  { title: '解析与清洗', detail: '提取可检索文本', Icon: DocumentTextIcon, href: '/guide/ingestion' },
  { title: '文本分块', detail: '窗口 / 语义策略', Icon: DocumentDuplicateIcon, href: '/guide/ingestion', accent: true },
  { title: 'Embedding', detail: '1536 / 1024 维', Icon: CpuChipIcon, href: '/guide/rag-concepts' },
  { title: 'Qdrant', detail: 'HNSW · COSINE', Icon: CircleStackIcon, href: '/guide/storage' },
  { title: '语义召回', detail: 'Top K 候选片段', Icon: MagnifyingGlassIcon, href: '/guide/retrieval' },
  { title: '可选重排', detail: 'LLM 相关性评分', Icon: FunnelIcon, href: '/guide/retrieval', accent: true },
  { title: '流式生成', detail: 'SSE 逐段返回', Icon: ChatBubbleLeftRightIcon, href: '/chat' },
]
const chunkModes: Record<string, string> = { sliding: '滑动窗口', semantic: '语义分块', hybrid: '混合模式' }

const pipelineSamples = [
  { sample: '项目手册.md', description: '接收资料文件，校验格式与配置，建立本次入库的起点。' },
  { sample: '文档 → 可检索文本', description: '按格式提取文字、清理空白；扫描 PDF 暂不包含 OCR。' },
  { sample: '[片段 01] [片段 02] …', description: '沿文本移动窗口，用重叠保留相邻知识片段之间的上下文。' },
  { sample: '[0.12, −0.08, 0.31, …]', description: '把片段转换成向量。这里的数值为表示向量形态的示例。' },
  { sample: '文档 + 片段 + 向量', description: '把向量分块写入 Qdrant，全部完成后发布文档记录。' },
  { sample: '问题 → Top K 片段', description: '按问题向量的余弦距离选出候选，分数用于排序。' },
  { sample: '候选 A · C · B → A · B · C', description: '可选地由模型评估问题相关性，在已召回的候选中重新排序。' },
  { sample: 'metadata → delta → done', description: '先返回检索依据，再逐段传递回答文本，直到响应结束。' },
]

function PipelinePlayer() {
  const playback = useMotionPlayback(pipeline.length, 2700)
  const current = pipeline[playback.step]
  return <section ref={playback.ref} className="dashboard-pipeline-player" aria-labelledby="dashboard-pipeline-title" style={{ '--pipeline-play-state': playback.playing ? 'running' : 'paused' } as CSSProperties}>
    <div className="dashboard-section-heading"><div><h2 id="dashboard-pipeline-title">全链路处理管线</h2><p>沿着数据流，逐步看懂一次文档入库与问答。</p></div><div className="dashboard-pipeline-player-controls"><small>原理回放</small><button type="button" disabled={playback.reducedMotion} aria-label={playback.requested ? '暂停管线演示' : '播放管线演示'} onClick={playback.toggle}>{playback.requested && !playback.reducedMotion ? <PauseIcon /> : <PlayIcon />}{playback.reducedMotion ? '手动浏览' : playback.requested ? '暂停' : '播放'}</button></div></div>
    <div className="workspace-card"><div className="dashboard-pipeline">{pipeline.map(({ title, detail, Icon }, index) => <button type="button" className="dashboard-pipeline-step" aria-pressed={playback.step === index} onClick={() => playback.select(index)} key={title}><span className="dashboard-pipeline-icon"><SculptedIconProvider><Icon /></SculptedIconProvider></span><strong>{title}</strong><small>{detail}</small>{index < pipeline.length - 1 && <ArrowRightIcon className="dashboard-pipeline-arrow" />}</button>)}</div>
      <div className="dashboard-pipeline-narrative" aria-live={playback.playing ? 'off' : 'polite'}><div key={playback.step}><span>STEP {String(playback.step + 1).padStart(2, '0')} / 08 · 固定样本演示</span><strong>{current.title}</strong><p>{pipelineSamples[playback.step].description}</p></div><span className="dashboard-pipeline-sample"><i />{pipelineSamples[playback.step].sample}</span><Link to={current.href}>查看实现 <ArrowUpRightIcon /></Link></div>
    </div>
  </section>
}

const heroStages = [
  { title: '解析与分块', caption: '把文档变成可检索的片段', explanation: '按段落切分示例资料，保留片段间的上下文。', chapter: '/guide/ingestion', Icon: DocumentDuplicateIcon },
  { title: '语义索引', caption: '让相似的表达相互靠近', explanation: '把片段转换成向量，由 Qdrant 保存并建立索引。', chapter: '/guide/storage', Icon: CircleStackIcon },
  { title: '寻找证据', caption: '先找资料，再组织答案', explanation: '示例问题召回相关片段，为生成提供参考内容。', chapter: '/guide/retrieval', Icon: MagnifyingGlassIcon },
  { title: '流式回答', caption: '依据资料，逐段生成回答', explanation: '模型参考入选片段组织回答，以 SSE 逐段返回。', chapter: '/guide/interface', Icon: SparklesIcon },
]

function DashboardHero() {
  const heroRef = useRef<HTMLElement>(null)
  const [stage, setStage] = useState(0)
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [compact, setCompact] = useState(() => typeof window === 'undefined' || window.innerWidth < 1200)
  const [playRequested, setPlayRequested] = useState(() => typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && window.innerWidth >= 1200)
  const [inView, setInView] = useState(false)
  const [pageVisible, setPageVisible] = useState(() => typeof document === 'undefined' || !document.hidden)
  const playing = playRequested && !reducedMotion && !compact && inView && pageVisible
  const step = heroStages[stage]
  const StageIcon = step.Icon

  useEffect(() => {
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => { setReducedMotion(motionQuery.matches); if (motionQuery.matches) setPlayRequested(false) }
    const updateSize = () => {
      const isCompact = (heroRef.current?.clientWidth ?? window.innerWidth) <= 900
      setCompact(isCompact)
      if (isCompact) setPlayRequested(false)
    }
    const updateVisibility = () => setPageVisible(!document.hidden)
    motionQuery.addEventListener('change', updateMotion)
    const resizeObserver = new ResizeObserver(updateSize)
    if (heroRef.current) resizeObserver.observe(heroRef.current)
    updateSize()
    document.addEventListener('visibilitychange', updateVisibility)
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: .2 })
    if (heroRef.current) observer.observe(heroRef.current)
    return () => { motionQuery.removeEventListener('change', updateMotion); resizeObserver.disconnect(); document.removeEventListener('visibilitychange', updateVisibility); observer.disconnect() }
  }, [])
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setStage(value => (value + 1) % heroStages.length), 4400)
    return () => window.clearInterval(timer)
  }, [playing, stage])

  return <section ref={heroRef} className={`dashboard-hero ${playing ? 'is-playing' : ''} ${compact ? 'is-compact' : ''}`} aria-labelledby="dashboard-title">
    <div className="dashboard-hero-copy"><span className="dashboard-eyebrow">RAG WORKSPACE · KNOWLEDGE INTO ACTION</span><h1 id="dashboard-title">让资料成为<br /><em>可用的知识</em></h1><p>文档解析、语义检索、流式回答。<br />在一个工作空间，连接你的资料与 AI。</p><div className="dashboard-hero-actions"><Link to="/" className="workspace-primary-button"><ArrowUpTrayIcon width={20} height={20} />导入知识文档</Link><Link to="/guide/visual-atlas" className="dashboard-outline-button"><ShareIcon width={20} height={20} />探索知识链路</Link></div><div className="dashboard-hero-chips"><Link to="/guide/architecture">FastAPI</Link><Link to="/guide/storage">Qdrant</Link><Link to="/guide/interface">SSE</Link></div></div>
    <SculptedIconProvider><div className="dashboard-demo" aria-label="文档到答案的交互式原理演示">
      <div className="dashboard-demo-heading"><span><span className="dashboard-demo-indicator" />原理演示 <small>固定示例 · 非真实查询</small></span><button type="button" disabled={reducedMotion || compact} onClick={() => setPlayRequested(value => !value)} aria-label={reducedMotion || compact ? '当前为手动浏览模式，请点击阶段切换' : playRequested ? '暂停原理演示自动播放' : '播放原理演示'}>{reducedMotion || compact ? <><PauseIcon width={20} height={20} />手动浏览</> : playRequested ? <><PauseIcon width={20} height={20} />暂停</> : <><PlayIcon width={20} height={20} />播放</>}</button></div>
      <div className="dashboard-demo-stages" role="group" aria-label="选择演示阶段">{heroStages.map((item, index) => <button type="button" key={item.title} className={stage === index ? 'is-active' : ''} aria-pressed={stage === index} onClick={() => { setStage(index); setPlayRequested(false) }}><span>{String(index + 1).padStart(2, '0')}</span>{item.title}<i key={`${stage}-${index}`} /></button>)}</div>
      {!compact && <div className={`dashboard-demo-scene is-stage-${stage}`} key={stage}>
        <svg className="dashboard-demo-connections" viewBox="0 0 760 180" preserveAspectRatio="none" aria-hidden="true"><path className="dashboard-demo-wire" d="M210 82 C280 82 270 92 330 92 M430 92 C490 92 470 82 540 82" /><path className="dashboard-demo-flow" d="M210 82 C280 82 270 92 330 92 M430 92 C490 92 470 82 540 82" /><circle className="dashboard-demo-particle" r="3" /></svg>
        <div className={`dashboard-demo-document ${stage === 0 ? 'is-focused' : ''}`}><div className="dashboard-demo-node-heading"><DocumentTextIcon width={20} height={20} /><span>项目手册.md</span><small>示例资料</small></div><div className="dashboard-demo-document-body"><div className="dashboard-demo-doc-title">知识库使用说明</div><div className="dashboard-demo-text-line" /><div className="dashboard-demo-text-line is-short" /><div className={`dashboard-demo-chunk ${stage >= 2 ? 'is-evidence' : ''}`}><span>片段 01</span>文档处理完成后，<br />可以在知识问答中提问。</div><div className="dashboard-demo-chunk is-secondary"><span>片段 02</span>回答前会检索相关资料。</div></div></div>
        <div className={`dashboard-demo-index ${stage === 1 ? 'is-focused' : ''}`}><span className="dashboard-demo-core"><CircleStackIcon width={20} height={20} /></span><strong>语义索引</strong><small>Qdrant</small><div className="dashboard-demo-vectors" aria-hidden="true">{Array.from({ length: 12 }, (_, index) => <i style={{ animationDelay: `${index * 70}ms` }} key={index} />)}</div></div>
        <div className={`dashboard-demo-result ${stage >= 2 ? 'is-focused' : ''}`}><div className="dashboard-demo-question"><span>示例问题</span>资料上传后，如何提问？</div>{stage < 2 ? <div className="dashboard-demo-waiting"><StageIcon width={20} height={20} /><strong>{stage === 0 ? '整理知识片段' : '建立语义连接'}</strong><span>{stage === 0 ? '保留上下文，让资料可检索' : '相似表达 → 相近向量'}</span><div className="dashboard-demo-preview-dots"><i /><i /><i /></div></div> : stage === 2 ? <div className="dashboard-demo-evidence"><span><MagnifyingGlassIcon width={20} height={20} />召回示例片段</span><strong>知识库使用说明 · 片段 01</strong><p>“文档处理完成后，可以在知识问答中提问。”</p><small>选取相关内容作为参考资料</small></div> : <div className="dashboard-demo-answer"><span><SparklesIcon width={20} height={20} />示例回答</span><p><span className="dashboard-demo-answer-line">处理完成后，进入「知识问答」，</span><span className="dashboard-demo-answer-line">输入你的问题。系统会先检索</span><span className="dashboard-demo-answer-line">相关资料，再逐段生成回答。</span></p><small>内容仅展示 RAG 原理</small></div>}</div>
      </div>}
      {compact && <div className="dashboard-demo-mobile-sample"><DocumentTextIcon width={16} height={16} /><span>{stage < 2 ? '示例资料：项目手册.md → 可检索的知识片段' : stage === 2 ? '示例问题：资料上传后，如何提问？' : '示例回答：进入「知识问答」，输入你的问题。'}</span></div>}
      <div className="dashboard-demo-caption"><div aria-live={playRequested ? 'off' : 'polite'}><strong>{step.caption}</strong><span>{step.explanation}</span></div><Link to={step.chapter}>查看实现 <ArrowUpRightIcon width={20} height={20} /></Link></div>
    </div></SculptedIconProvider>
  </section>
}

export default function DashboardPage() {
  const [documents, setDocuments] = useState<DocumentInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadedAt, setLoadedAt] = useState('')
  const requestRef = useRef(0)
  const load = useCallback(async () => {
    const request = ++requestRef.current
    setLoading(true); setError('')
    try {
      const data = await getDocumentList()
      if (request !== requestRef.current) return
      setDocuments(data)
      setLoadedAt(new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }))
    } catch (reason) { if (request === requestRef.current) setError(getErrorMessage(reason)) }
    finally { if (request === requestRef.current) setLoading(false) }
  }, [])
  useEffect(() => { load(); return () => { requestRef.current++ } }, [load])
  const totals = useMemo(() => ({ chunks: documents.reduce((sum, item) => sum + item.chunk_count, 0), ready: documents.filter(item => item.status === 'completed').length }), [documents])
  const statValue = (value: number) => loading ? '…' : error ? '—' : value
  const nextMilestone = projectMilestones.find(item => item.status === 'next')

  return <div className="dashboard-page">
    <DashboardHero />

    <div className="dashboard-data-heading"><span><Squares2X2Icon />知识库概况</span><div><small>{loadedAt ? `列表快照 · ${loadedAt} 更新` : '来自当前文档列表'}</small><button type="button" onClick={load} disabled={loading} aria-label="刷新知识库数据"><ArrowPathIcon className={loading ? 'is-spinning' : ''} />刷新</button></div></div>
    {error && <div className="dashboard-error" role="alert">文档统计加载失败：{error}<button type="button" onClick={load}>重试</button></div>}
    <div className="dashboard-stats" aria-label="知识库统计" aria-busy={loading}>
      {[{ label: '已入库文档', value: statValue(documents.length), hint: '当前列表中的文档', Icon: DocumentTextIcon }, { label: '向量分块总数', value: statValue(totals.chunks), hint: '所有文档分块之和', Icon: CircleStackIcon }, { label: '已完成文档', value: statValue(totals.ready), hint: '已完成处理与入库', Icon: CheckCircleIcon }, { label: '效果与耗时', value: '待接入', hint: '评测与运行指标尚未采集', Icon: ClockIcon }].map(({ label, value, hint, Icon }) => <div className="workspace-card dashboard-stat" key={label}><span className="dashboard-stat-icon"><Icon /></span><div><span>{label}</span><strong>{typeof value === 'number' ? <AnimatedNumber value={value} /> : value}</strong><small>{hint}</small></div></div>)}
    </div>

    <section aria-labelledby="dashboard-capabilities-title"><div className="dashboard-section-heading"><div><span className="dashboard-eyebrow">BUILT FOR YOUR KNOWLEDGE</span><h2 id="dashboard-capabilities-title">从知识入库，到有据可查</h2><p>当前代码已具备的能力，点击查看实现与边界。</p></div><Link to="/guide/roadmap">查看演进路线 <ArrowUpRightIcon /></Link></div><div className="dashboard-capabilities">{capabilities.map(({ title, description, tag, Icon, href }) => <Link className="workspace-card dashboard-capability" to={href} key={title}><span className="dashboard-capability-icon"><Icon /></span><span className="dashboard-capability-tag">{tag}</span><h3>{title}</h3><p>{description}</p><span className="dashboard-capability-link">了解更多 <ArrowRightIcon /></span></Link>)}</div></section>

    <PipelinePlayer />

    <div className="dashboard-bottom"><section className="workspace-card dashboard-documents" aria-labelledby="dashboard-documents-title"><div className="dashboard-panel-heading"><h2 id="dashboard-documents-title">文档速览</h2><Link to="/documents">查看全部 <ArrowRightIcon /></Link></div>{loading ? <div className="dashboard-empty" role="status"><span className="workspace-spinner" /><p>正在读取知识库…</p></div> : error ? <div className="dashboard-empty"><DocumentTextIcon /><p>暂时无法读取文档，请刷新重试。</p></div> : documents.length === 0 ? <div className="dashboard-empty"><DocumentTextIcon /><strong>你的知识库，从第一份资料开始</strong><p>导入项目文档、产品说明或团队规范，开始问答。</p><Link to="/" className="workspace-secondary-button">导入第一份文档 <ArrowRightIcon /></Link></div> : <div className="dashboard-document-list">{documents.slice(0, 4).map(doc => { const extension = doc.filename.split('.').pop()?.toUpperCase() || 'DOC'; return <Link to="/documents" className="dashboard-document-row" key={doc.doc_id}><span className={`dashboard-file-icon is-${extension.toLowerCase()}`} aria-label={`${extension} 文档`}><DocumentTextIcon /><small className="dashboard-file-format">{extension === 'DOCX' ? 'DOC' : extension}</small></span><div><strong>{doc.filename}</strong><small>{chunkModes[doc.chunk_mode] || doc.chunk_mode} · {doc.chunk_count} 分块 · {doc.model_provider === 'bailian' ? '百炼' : doc.model_provider === 'openai' ? 'OpenAI' : doc.model_provider}</small></div><span className={`dashboard-document-status ${doc.status === 'completed' ? 'is-ready' : ''}`}>{doc.status === 'completed' ? '已完成' : doc.status}</span><ArrowUpRightIcon /></Link> })}</div>}</section>
      <section className="workspace-card dashboard-next" aria-labelledby="dashboard-next-title"><div className="dashboard-panel-heading"><h2 id="dashboard-next-title">下一步，继续生长</h2><span className="dashboard-static-label">项目规划</span></div><div className="dashboard-next-body"><span className="dashboard-next-icon"><SparklesIcon /></span><span className="dashboard-eyebrow">{nextMilestone?.id || 'NEXT'} · 下一步优先</span><h3>{nextMilestone?.title || '完善知识与数据助手'}</h3><p>{nextMilestone?.outcome || '沿着项目路线，逐步交付可验证的能力。'}</p><ul>{nextMilestone?.acceptance.map(item => <li key={item}><span />{item}</li>)}</ul><Link to="/guide/progress" className="workspace-secondary-button">查看完整进展图 <ArrowRightIcon /></Link></div></section>
    </div><footer className="dashboard-footer">基于真实文档列表展示统计 · 规划状态随项目文档维护<Link to="/guide/project-story">了解这个全栈 AI 项目 <ArrowUpRightIcon /></Link></footer>
  </div>
}
