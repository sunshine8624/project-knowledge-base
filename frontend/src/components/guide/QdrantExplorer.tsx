import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowPathIcon, ArrowRightIcon, CircleStackIcon, PauseIcon, PlayIcon } from '../icons'
import { getDocumentList, getVectorData, getErrorMessage, type DocumentInfo, type VectorData } from '../../api/ragApi'
import { useMotionPlayback } from '../../hooks/useMotionPlayback'
import '../../styles/qdrant-explorer.css'

const samples = [
  { id: 'A', title: '导入资料', angle: 12, type: '手册' },
  { id: 'B', title: '上传文档', angle: 36, type: '手册' },
  { id: 'C', title: '分块策略', angle: 78, type: '手册' },
  { id: 'D', title: '访问规则', angle: 125, type: '制度' },
  { id: 'E', title: '账号权限', angle: 168, type: '制度' },
  { id: 'F', title: '费用报销', angle: 230, type: '制度' },
  { id: 'G', title: '服务部署', angle: 302, type: '手册' },
]
const lifecycle = [
  { title: '校验', api: 'validate', description: '检查文本、分块数量、向量维度、非零与有限值。此时没有写入数据库。', points: 0, published: false },
  { title: '写第一批', api: 'upsert · wait=True', description: '分块 A 已存入向量集合，但目录还没有文档记录，检索过滤会排除它。', points: 1, published: false },
  { title: '写后续批', api: 'upsert · wait=True', description: '所有分块均写入成功，再进入文档发布步骤。真实批大小默认为 64，此处缩小为 3 点演示。', points: 3, published: false },
  { title: '发布文档', api: 'upsert document', description: '在文档目录发布 completed 记录。后续检索将该 doc_id 加入允许的候选范围。', points: 3, published: true },
  { title: '可检索', api: 'query_points + filter', description: '目录与分块都已就绪，问题向量只会在已发布文档中寻找候选。文件导出独立生成。', points: 3, published: true },
]
const fields = {
  id: { name: 'id · 点的身份', description: 'Qdrant 接受 UUID 或无符号整数。本项目按文档 ID 和分块顺序生成稳定的 UUIDv5，重试不会新增重复点。' },
  vector: { name: 'vector · 语义坐标', description: '来自 Embedding 模型。OpenAI 为 1536 维，百炼为 1024 维。COSINE 集合存储归一化后的向量。' },
  payload: { name: 'payload · 业务上下文', description: '和向量一起保存的 JSON。当前分块包含 doc_id、chunk_index、content，doc_id 建立 keyword 索引供过滤和删除。' },
}
const tabs = [{ id: 'anatomy', label: '集合与点' }, { id: 'cosine', label: '余弦实验' }, { id: 'publish', label: '写入与发布' }, { id: 'engines', label: 'Qdrant 与 ES' }] as const
const polar = (angle: number, radius = 124) => ({ x: 180 + Math.cos(angle * Math.PI / 180) * radius, y: 180 - Math.sin(angle * Math.PI / 180) * radius })

export default function QdrantExplorer() {
  const [tab, setTab] = useState<typeof tabs[number]['id']>('anatomy')
  return <section className="qdrant-explorer" aria-labelledby="qdrant-explorer-title">
    <div className="qd-heading"><div><span className="qd-eyebrow">QDRANT · 从概念到项目</span><h2 id="qdrant-explorer-title">让向量存储，看得见。</h2><p>拆开一条记录，改变查询方向，再看数据何时真正可以被检索。</p></div><span className="qd-source-badge">交互式图解</span></div>
    <div className="qd-tabs" role="tablist" aria-label="Qdrant 图解主题">{tabs.map((item, index) => <button type="button" key={item.id} id={`qd-tab-${item.id}`} role="tab" aria-selected={tab === item.id} aria-controls="qd-panel" tabIndex={tab === item.id ? 0 : -1} onClick={() => setTab(item.id)} onKeyDown={event => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
        event.preventDefault()
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
        setTab(tabs[next].id)
        document.getElementById(`qd-tab-${tabs[next].id}`)?.focus()
      }
    }}><span>0{index + 1}</span>{item.label}</button>)}</div>
    <div className="qd-panel knowledge-demo-theme" id="qd-panel" role="tabpanel" aria-labelledby={`qd-tab-${tab}`}>
      {tab === 'anatomy' && <PointAnatomy />}
      {tab === 'cosine' && <CosineLab />}
      {tab === 'publish' && <Publication />}
      {tab === 'engines' && <EngineRoles />}
    </div>
    <p className="qd-footnote">图解结合本项目实现展开。二维实验为教学计算；ES 与业务问数尚未接入。</p>
  </section>
}

function PointAnatomy() {
  const [provider, setProvider] = useState('openai')
  const [field, setField] = useState<keyof typeof fields>('payload')
  const [documents, setDocuments] = useState<DocumentInfo[] | null>(null)
  const [selected, setSelected] = useState('')
  const [live, setLive] = useState<VectorData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const available = documents?.filter(doc => doc.model_provider === provider) ?? []
  useEffect(() => {
    let active = true
    setLive(null)
    if (!selected) { setReading(false); return }
    setReading(true)
    setError('')
    getVectorData(selected).then(data => { if (active) setLive(data) }).catch(reason => { if (active) setError(getErrorMessage(reason)) }).finally(() => { if (active) setReading(false) })
    return () => { active = false }
  }, [selected])
  async function readDocuments() {
    setLoading(true); setError('')
    try { const docs = await getDocumentList(); setDocuments(docs); setSelected(docs.find(doc => doc.model_provider === provider)?.doc_id ?? '') }
    catch (reason) { setError(getErrorMessage(reason)) }
    finally { setLoading(false) }
  }
  const dimension = provider === 'openai' ? 1536 : 1024
  return <>
    <div className="qd-toolbar"><div className="qd-segment" role="group" aria-label="向量模型空间">{['openai', 'bailian'].map(value => <button type="button" key={value} disabled={loading} aria-pressed={provider === value} onClick={() => { setProvider(value); setSelected(documents?.find(doc => doc.model_provider === value)?.doc_id ?? ''); setError('') }}>{value === 'openai' ? 'OpenAI · 1536 维' : '百炼 · 1024 维'}</button>)}</div><span>不同维度，独立集合</span></div>
    <div className="qd-anatomy">
      <div className="qd-collection"><CircleStackIcon /><small>COLLECTION · 默认名称</small><h3>rag_chunks_{provider}</h3><p>size = {dimension}<br />distance = COSINE</p><div className="qd-point-stack"><i /><i /><span>point</span></div><p>一个点 = 身份 + 向量 + 上下文</p></div>
      <div className="qd-point-body"><span className="qd-code-label">POINT · 示意结构</span>{(Object.keys(fields) as (keyof typeof fields)[]).map(key => <button className={`qd-point-field ${key === field ? 'is-active' : ''}`} key={key} type="button" aria-pressed={key === field} onClick={() => setField(key)}><code>{key}</code><span>{key === 'id' ? 'cc25f431-4ed3-5d9d-a095-95ccbe55e58a' : key === 'vector' ? `[0.012, −0.008, 0.031, …]  × ${dimension}` : '{ doc_id, chunk_index, content }'}</span><ArrowRightIcon /></button>)}<div className="qd-field-explanation" aria-live="polite"><strong>{fields[field].name}</strong><p>{fields[field].description}</p></div></div>
    </div>
    <div className="qd-live"><div className="qd-live-heading"><div><strong>看看知识库里真实的点</strong><p>只读当前文档与向量预览，和上方教学示例对照。</p></div><button type="button" disabled={loading || reading} onClick={readDocuments}><ArrowPathIcon />{loading ? '读取中…' : '读取当前知识库'}</button></div>
      {error && <p role="alert" className="qd-error">读取失败：{error}</p>}
      {documents !== null && <div className="qd-live-result">{available.length ? <><label>已发布文档<select value={selected} onChange={event => setSelected(event.target.value)}>{available.map(doc => <option key={doc.doc_id} value={doc.doc_id}>{doc.filename} · {doc.chunk_count} 个分块</option>)}</select></label>{reading ? <p role="status">正在读取向量预览…</p> : live && <><span className="qd-live-label">真实接口结果 · {live.collection} · {live.total_records} 个点</span><pre>{JSON.stringify(live.records[0] ?? {}, null, 2)}</pre></>}</> : <p>当前服务商暂无已发布文档。<Link to="/">上传一份资料</Link>后，可回到这里查看真实向量。</p>}</div>}
    </div>
  </>
}

function CosineLab() {
  const [angle, setAngle] = useState(20)
  const [topK, setTopK] = useState(3)
  const [type, setType] = useState('全部')
  const [selected, setSelected] = useState('A')
  const ranked = useMemo(() => samples.filter(point => type === '全部' || point.type === type).map(point => ({ ...point, score: Math.cos((point.angle - angle) * Math.PI / 180) })).sort((a, b) => b.score - a.score).slice(0, topK), [angle, topK, type])
  const query = polar(angle)
  const point = ranked.find(item => item.id === selected) ?? ranked[0]
  return <>
    <div className="qd-lab-intro"><strong>转动问题向量，观察候选次序如何变化</strong><p>所有点都在单位圆上，分数由二维向量的余弦实时计算。这些坐标为教学设定，未调用 Embedding，也未运行 HNSW。</p></div>
    <div className="qd-controls"><label>查询方向 <output>{angle}°</output><input type="range" aria-label="查询向量方向" min="0" max="359" value={angle} onChange={event => setAngle(Number(event.target.value))} /></label><label>Top K<select value={topK} onChange={event => setTopK(Number(event.target.value))}>{[1, 2, 3, 5, 7].map(k => <option key={k}>{k}</option>)}</select></label><label>payload 类型过滤<select value={type} onChange={event => setType(event.target.value)}>{['全部', '手册', '制度'].map(value => <option key={value}>{value}</option>)}</select></label></div>
    <div className="qd-cosine-layout"><div className="qd-vector-space"><svg viewBox="0 0 360 360" role="img" aria-label={`二维单位圆，查询方向 ${angle} 度；当前召回 ${ranked.map(item => item.id).join('、')}`}><circle className="qd-unit-circle" cx="180" cy="180" r="124" /><path className="qd-axis" d="M24 180H336 M180 24V336" /><text x="325" y="198">x</text><text x="190" y="29">y</text>{samples.map(item => {
      const p = polar(item.angle), inFilter = type === '全部' || item.type === type, hit = ranked.some(result => result.id === item.id)
      return <g key={item.id} className={`qd-vector-point ${hit ? 'is-hit' : ''} ${inFilter ? '' : 'is-filtered'}`}><line x1="180" y1="180" x2={p.x} y2={p.y} /><circle cx={p.x} cy={p.y} r={point.id === item.id ? 8 : 6} /><text x={p.x + (p.x < 180 ? -13 : 13)} y={p.y + 4} textAnchor={p.x < 180 ? 'end' : 'start'}>{item.id}</text></g>
    })}<line className="qd-query-ray" x1="180" y1="180" x2={query.x} y2={query.y} /><circle className="qd-query-tip" cx={query.x} cy={query.y} r="5" /><circle className="qd-origin" cx="180" cy="180" r="4" /></svg><div className="qd-chart-legend"><span><i />查询向量</span><span><i />Top K 命中</span><span>淡色 = 已过滤</span></div></div>
      <div className="qd-ranked"><div className="qd-ranked-heading"><strong>候选分块</strong><span>score · 越大越相似</span></div><ol aria-live="polite">{ranked.map((item, index) => <li key={item.id}><button type="button" aria-pressed={point.id === item.id} onClick={() => setSelected(item.id)}><span className="qd-rank">{index + 1}</span><span><strong>{item.id} · {item.title}</strong><small>{item.type} · {item.angle}°</small></span><span className="qd-score">{item.score.toFixed(3)}</span><i style={{ width: `${(item.score + 1) * 50}%` }} /></button></li>)}</ol><div className="qd-selected-payload"><small>选中点 {point.id} · payload 示例</small><code>{JSON.stringify({ content: point.title, type: point.type })}</code></div></div>
    </div><p className="qd-note">先用 payload 约束候选范围，再在范围内求 Top K。当前产品按服务商与已发布 doc_id 过滤；上方“类型”过滤仅用于解释。相似度不是回答正确率。</p>
  </>
}

function Publication() {
  const motion = useMotionPlayback(lifecycle.length, 2800, true)
  const [failed, setFailed] = useState(false)
  const state = lifecycle[motion.step]
  const published = !failed && state.published
  return <section ref={motion.ref} className={`qd-publication ${motion.playing && !failed ? 'is-playing' : ''}`}>
    <div className="qd-toolbar"><span>以 3 个分块演示实际写入顺序</span><button type="button" disabled={motion.reducedMotion} aria-pressed={motion.playing} onClick={() => { setFailed(false); motion.toggle() }}>{motion.playing ? <PauseIcon /> : <PlayIcon />}{motion.reducedMotion ? '已减少动态效果' : motion.playing ? '暂停动画' : '播放流程'}</button></div>
    <div className="qd-publish-steps">{lifecycle.map((step, index) => <button type="button" key={step.title} aria-pressed={!failed && motion.step === index} onClick={() => { setFailed(false); motion.select(index) }}><small>0{index + 1}</small>{step.title}</button>)}</div>
    <div className="qd-publication-visual"><div className="qd-store-unit"><span>分块集合</span><div className="qd-stored-points">{['A', 'B', 'C'].map((name, index) => <i key={name} className={index < state.points ? 'is-stored' : ''}>{name}</i>)}</div><small>{state.points} / 3 个分块已写入</small></div><div className={`qd-publish-connector ${published ? 'is-open' : ''}`}><ArrowRightIcon /><span>{failed ? '发布未完成' : published ? '文档已发布' : '等待发布'}</span></div><div className={`qd-store-unit ${published ? 'is-published' : ''}`}><span>检索入口</span><CircleStackIcon /><strong>{published ? 'doc_id 在可见目录中' : 'doc_id 不在可见目录中'}</strong><small>{published ? '分块可参与候选召回' : '分块暂不参与召回'}</small></div></div>
    <div className="qd-publication-detail" aria-live="polite"><code>{failed ? 'write failed → best-effort cleanup' : state.api}</code><p>{failed ? '模拟批次写入失败：目录未发布。即使网络故障导致清理失败，遗留分块也不会被召回。恢复后可重新提交或清理孤立点。' : state.description}</p></div>
    <button className="qd-failure-button" type="button" onClick={() => { motion.select(1); setFailed(true) }}>模拟写入失败</button><p className="qd-note">这是发布协议演示，不执行数据库写入。Qdrant 没有跨集合事务；发布请求超时可能已成功，应刷新目录确认。已开始的并发查询不保证立刻观察到后续删除。</p>
  </section>
}

function EngineRoles() {
  const [example, setExample] = useState('semantic')
  const examples = {
    semantic: { question: '怎么把资料放进知识库？', semantic: '“上传文档”“导入资料”等意思接近的分块', keyword: '需要验证分词与术语匹配，单纯字面相等可能漏召回' },
    code: { question: '错误码 E1042 表示什么？', semantic: '可以找到相关故障说明，但相近编号仍需核对', keyword: '按错误码精确匹配，并结合正文关键词检索' },
    values: { question: '华北地区的销售额是多少？', semantic: '召回“区域”“销售额”等字段 / 指标描述', keyword: '匹配实际值“华北地区”，再由独立业务库执行 SQL' },
  }
  const current = examples[example as keyof typeof examples]
  return <>
    <div className="qd-lab-intro"><strong>同一个问题，需要什么检索证据？</strong><p>这里对照两类检索职责。Qdrant 也支持 payload 过滤与混合检索，ES 也支持向量能力；下图强调本项目的分工选择。</p></div>
    <div className="qd-question-options" role="group" aria-label="检索分工示例">{Object.entries(examples).map(([key, value]) => <button type="button" key={key} aria-pressed={example === key} onClick={() => setExample(key)}>{value.question}</button>)}</div>
    <div className="qd-engine-layout"><div className="qd-engine"><span className="qd-engine-status">当前已接入 · 文档 RAG</span><h3>Qdrant</h3><strong>找语义接近的内容</strong><div className="qd-engine-diagram"><span>问题</span><ArrowRightIcon /><span>Embedding</span><ArrowRightIcon /><span>向量近邻</span></div><dl><dt>容器</dt><dd>collection</dd><dt>记录</dt><dd>point = id + vector + payload</dd><dt>常用参数</dt><dd>size / distance / filter / limit</dd></dl><p aria-live="polite">{current.semantic}</p></div><div className="qd-engine is-planned"><span className="qd-engine-status">参考方案 · 尚未接入</span><h3>Elasticsearch</h3><strong>找关键词与真实取值</strong><div className="qd-engine-diagram"><span>文本</span><ArrowRightIcon /><span>分词</span><ArrowRightIcon /><span>倒排索引</span></div><dl><dt>容器</dt><dd>index</dd><dt>记录</dt><dd>document = fields</dd><dt>结构</dt><dd>mapping · text / keyword</dd></dl><p aria-live="polite">{current.keyword}</p></div></div>
    <p className="qd-note">未来混合召回需要对齐来源 ID 和权限，再通过 RRF 等方式融合排名。COSINE 与 BM25 分数不在同一量纲，不能直接相加。Qdrant 与 ES 都不替代权威业务库。</p>
  </>
}
