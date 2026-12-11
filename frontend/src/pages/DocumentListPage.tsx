import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowPathIcon, ArrowUpRightIcon, ArrowUpTrayIcon, CircleStackIcon, DocumentDuplicateIcon, DocumentTextIcon, EyeIcon, MagnifyingGlassIcon, TrashIcon, XMarkIcon } from '../components/icons'
import { getDocumentList, deleteDocument, getChunkResults, getVectorData, getErrorMessage, type DocumentInfo, type ChunkResults, type VectorData } from '../api/ragApi'
import DocumentInsights from '../components/visualization/DocumentInsights'
import ConfirmDialog from '../components/ConfirmDialog'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import '../styles/knowledge-workspace.css'

type TabKey = 'chunks' | 'vectors'
const modeLabels: Record<string, string> = { sliding: '滑动窗口', semantic: '语义分块', hybrid: '混合模式' }
const providerName = (provider: string) => provider === 'bailian' ? '百炼' : provider === 'openai' ? 'OpenAI' : provider

export default function DocumentListPage() {
  const [docs, setDocs] = useState<DocumentInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [listFailed, setListFailed] = useState(false)
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DocumentInfo | null>(null)
  const [selectedDoc, setSelectedDoc] = useState<DocumentInfo | null>(null)
  const [chunkData, setChunkData] = useState<ChunkResults | null>(null)
  const [vectorData, setVectorData] = useState<VectorData | null>(null)
  const [modalLoading, setModalLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [activeTab, setActiveTab] = useState<TabKey>('chunks')
  const dialogRef = useRef<HTMLDialogElement>(null)
  const listRequest = useRef(0)
  const detailRequest = useRef(0)

  const fetchDocs = useCallback(async () => {
    const request = ++listRequest.current
    setLoading(true)
    setError('')
    setListFailed(false)
    try {
      const list = await getDocumentList()
      if (request === listRequest.current) setDocs(list)
    } catch (reason) {
      if (request === listRequest.current) {
        setError(`文档列表加载失败：${getErrorMessage(reason)}`)
        setListFailed(true)
      }
    } finally {
      if (request === listRequest.current) setLoading(false)
    }
  }, [])

  useEffect(() => { fetchDocs(); return () => { listRequest.current++; detailRequest.current++ } }, [fetchDocs])

  const handleDelete = async (doc: DocumentInfo) => {
    setDeleting(doc.doc_id)
    setError('')
    setNotice('')
    try {
      await deleteDocument(doc.doc_id)
      setDocs(previous => previous.filter(item => item.doc_id !== doc.doc_id))
      setNotice(`已删除「${doc.filename}」及其分块。`)
    } catch (reason) {
      setError(`删除失败：${getErrorMessage(reason)}`)
    } finally {
      setDeleting(null)
      setDeleteTarget(null)
    }
  }

  const handleViewChunks = async (doc: DocumentInfo) => {
    const request = ++detailRequest.current
    setSelectedDoc(doc)
    setModalLoading(true)
    setDetailError('')
    setChunkData(null)
    setVectorData(null)
    setActiveTab('chunks')
    const [chunks, vectors] = await Promise.allSettled([getChunkResults(doc.doc_id), getVectorData(doc.doc_id)])
    if (request !== detailRequest.current) return
    const failures: string[] = []
    if (chunks.status === 'fulfilled') setChunkData(chunks.value)
    else failures.push(`分块：${getErrorMessage(chunks.reason)}`)
    if (vectors.status === 'fulfilled') setVectorData(vectors.value)
    else failures.push(`向量：${getErrorMessage(vectors.reason)}`)
    setDetailError(failures.join('；'))
    setModalLoading(false)
  }

  const closeModal = useCallback(() => {
    detailRequest.current++
    dialogRef.current?.close()
    setSelectedDoc(null)
    setModalLoading(false)
  }, [])

  useEffect(() => {
    if (selectedDoc && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal()
  }, [selectedDoc])

  const filteredDocs = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return docs.filter(doc => `${doc.filename} ${doc.doc_id} ${providerName(doc.model_provider)} ${modeLabels[doc.chunk_mode] || doc.chunk_mode}`.toLowerCase().includes(needle))
  }, [docs, search])
  const chunkCount = docs.reduce((count, doc) => count + doc.chunk_count, 0)
  const completedCount = docs.filter(doc => doc.status === 'completed').length

  return <div className="workspace-page knowledge-documents">
    <div className="workspace-page-header">
      <div><span className="workspace-eyebrow">KNOWLEDGE LIBRARY</span><h1>让知识，井然有序。</h1><p>管理已入库的文档，检查文本分块与向量，了解每一次检索的起点。</p></div>
      <Link to="/" className="workspace-primary-button"><ArrowUpTrayIcon />上传文档</Link>
    </div>

    <div className="knowledge-library-stats" aria-label="当前文档统计">
      {[{ label: '知识文档', value: docs.length, unit: '份', icon: DocumentDuplicateIcon, desc: '已存储的文档' }, { label: '文本分块', value: chunkCount, unit: '个', icon: CircleStackIcon, desc: '文档中的检索单元' }, { label: '入库完成', value: completedCount, unit: '份', icon: DocumentTextIcon, desc: '已完成入库' }].map(item => <div className="workspace-card knowledge-library-stat" key={item.label}><span className="knowledge-stat-icon"><item.icon /></span><div><span>{item.label}</span><strong>{loading && docs.length === 0 ? '—' : <AnimatedNumber value={item.value} />}<small>{item.unit}</small></strong><p>{item.desc}</p></div></div>)}
    </div>

    <section className="workspace-card knowledge-library-panel" aria-labelledby="document-library-title">
      <div className="knowledge-library-toolbar"><div><h2 id="document-library-title">全部文档 <span>{docs.length}</span></h2><p>所有已保存的文档与向量分块</p></div><div className="knowledge-library-tools"><label className="knowledge-search"><MagnifyingGlassIcon /><input aria-label="搜索文档" placeholder="搜索文件名、ID 或分块模式…" value={search} onChange={event => setSearch(event.target.value)} />{search && <button type="button" aria-label="清除文档搜索" onClick={() => setSearch('')}><XMarkIcon /></button>}</label><button type="button" className="knowledge-icon-button" aria-label="刷新文档列表" title="刷新文档列表" disabled={loading} onClick={fetchDocs}><ArrowPathIcon className={loading ? 'knowledge-spin' : ''} /></button></div></div>
      {error && <div className="knowledge-notice is-error" role="alert"><span>{error}</span><button type="button" onClick={fetchDocs}>重试</button></div>}
      {notice && <div className="knowledge-notice is-success" role="status">{notice}<button type="button" aria-label="关闭提示" onClick={() => setNotice('')}><XMarkIcon /></button></div>}
      {loading && docs.length === 0 ? <div className="knowledge-empty" role="status"><span className="knowledge-loader" /><h3>正在读取知识库</h3><p>获取文档与分块信息…</p></div>
        : docs.length === 0 ? <div className="knowledge-empty"><div className="knowledge-empty-art"><DocumentTextIcon /></div><span className="workspace-eyebrow">YOUR KNOWLEDGE STARTS HERE</span><h3>{error ? '暂时无法读取文档' : '每一份文档，都是知识的起点'}</h3><p>{error ? '检查服务是否可用，重试后查看已入库的资料。' : '上传产品手册、项目资料或团队规范，让分散的内容变成可检索的知识。'}</p>{!error && <Link to="/" className="workspace-primary-button">上传第一份文档 <ArrowUpRightIcon /></Link>}<div className="knowledge-format-tags"><span>PDF</span><span>DOCX</span><span>TXT</span><span>Markdown</span></div></div>
        : filteredDocs.length === 0 ? <div className="knowledge-empty is-search"><MagnifyingGlassIcon /><h3>没有找到匹配的文档</h3><p>试试其他文件名、ID 或分块模式。</p><button type="button" className="workspace-secondary-button" onClick={() => setSearch('')}>清除搜索</button></div>
          : <div className="knowledge-table-scroll"><table className="knowledge-document-table"><thead><tr><th>文档名称</th><th>模型服务商</th><th>分块方式</th><th>文本分块</th><th>状态</th><th><span className="sr-only">操作</span></th></tr></thead><tbody>{filteredDocs.map(doc => <tr key={doc.doc_id}><td><div className="knowledge-file-cell"><span className={`knowledge-file-icon is-${doc.filename.split('.').pop()?.toLowerCase()}`}><DocumentTextIcon /><small className="knowledge-file-format">{doc.filename.split('.').pop()?.toUpperCase().replace('DOCX', 'DOC') || 'DOC'}</small></span><div><button type="button" onClick={() => handleViewChunks(doc)}>{doc.filename}</button><small title={doc.doc_id}>ID · {doc.doc_id.slice(0, 12)}</small></div></div></td><td><span className="knowledge-provider-dot" />{providerName(doc.model_provider)}</td><td>{modeLabels[doc.chunk_mode] || doc.chunk_mode}</td><td><span className="knowledge-chunk-count">{doc.chunk_count.toLocaleString()}</span><small className="knowledge-count-unit"> 个分块</small></td><td><span className={`knowledge-status ${doc.status === 'completed' ? 'is-complete' : 'is-pending'}`}><span />{doc.status === 'completed' ? '已入库' : doc.status}</span></td><td><div className="knowledge-row-actions"><button type="button" onClick={() => handleViewChunks(doc)} className="knowledge-detail-button"><EyeIcon />详情</button><button type="button" onClick={() => setDeleteTarget(doc)} disabled={deleting !== null} className="knowledge-icon-button is-danger" aria-label={`删除 ${doc.filename}`} title="删除文档">{deleting === doc.doc_id ? <ArrowPathIcon className="knowledge-spin" /> : <TrashIcon />}</button></div></td></tr>)}</tbody></table></div>}
      {docs.length > 0 && <div className="knowledge-library-footer"><span>显示 {filteredDocs.length} / {docs.length} 份文档</span><Link to="/guide/storage">了解向量存储 <ArrowUpRightIcon /></Link></div>}
    </section>
    <DocumentInsights docs={docs} loading={loading} error={listFailed} onInspect={handleViewChunks} />
    <div className="knowledge-library-note"><CircleStackIcon /><p>文档信息与向量保存在 Qdrant 中。进入详情，可以核对每个分块的文本与向量数据。</p><Link to="/guide/ingestion">查看入库流程 <ArrowUpRightIcon /></Link></div>

    {deleteTarget && <ConfirmDialog destructive title="删除文档？"
      description={<>将永久删除「<strong>{deleteTarget.filename}</strong>」的原文件及其 {deleteTarget.chunk_count.toLocaleString()} 个向量分块。</>}
      confirmLabel={deleting ? '正在删除…' : '删除文档'} busy={deleting !== null}
      onCancel={() => setDeleteTarget(null)} onConfirm={() => handleDelete(deleteTarget)} />}
    {selectedDoc && <dialog ref={dialogRef} className="workspace-modal knowledge-detail-dialog" aria-labelledby="document-detail-title" onCancel={event => { event.preventDefault(); closeModal() }} onClick={event => { if (event.target === event.currentTarget) closeModal() }}>
      <div className="knowledge-dialog-heading"><div><span className="workspace-eyebrow">DOCUMENT INSPECTOR</span><h2 id="document-detail-title">{selectedDoc.filename}</h2><p>从原始文本到向量记录，检查文档的入库结果。</p></div><button type="button" className="knowledge-icon-button" onClick={closeModal} aria-label="关闭文档详情"><XMarkIcon /></button></div>
      <div className="knowledge-dialog-tabs" role="tablist" aria-label="文档详情内容">{([['chunks', '文本分块', chunkData?.total_chunks], ['vectors', '向量数据', vectorData?.total_records]] as const).map(([key, label, count]) => <button type="button" key={key} id={`document-detail-tab-${key}`} role="tab" aria-selected={activeTab === key} tabIndex={activeTab === key ? 0 : -1} aria-controls="document-detail-panel" onClick={() => setActiveTab(key)} onKeyDown={event => {
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
          event.preventDefault()
          const next = event.key === 'Home' ? 'chunks' : event.key === 'End' ? 'vectors' : activeTab === 'chunks' ? 'vectors' : 'chunks'
          setActiveTab(next)
          document.getElementById(`document-detail-tab-${next}`)?.focus()
        }
      }}>{key === 'chunks' ? <DocumentTextIcon /> : <CircleStackIcon />}{label}{count != null && <span>{count}</span>}</button>)}</div>
      {detailError && <div className="knowledge-notice is-error" role="alert"><span>部分详情加载失败：{detailError}</span><button type="button" onClick={() => handleViewChunks(selectedDoc)}>重试</button></div>}
      <div className="knowledge-dialog-content" id="document-detail-panel" role="tabpanel" aria-labelledby={`document-detail-tab-${activeTab}`}>
        {modalLoading ? <div className="knowledge-empty" role="status"><span className="knowledge-loader" /><p>正在读取文档详情…</p></div> : activeTab === 'chunks' && chunkData ? <ChunksTab data={chunkData} /> : activeTab === 'vectors' && vectorData ? <VectorTab data={vectorData} /> : <div className="knowledge-empty"><p>此项数据暂不可用，请重试。</p></div>}
      </div>
    </dialog>}
  </div>
}

function ChunksTab({ data }: { data: ChunkResults }) {
  return <><div className="knowledge-detail-metadata"><div><span>分块策略</span><strong>{modeLabels[data.config.chunk_mode] || data.config.chunk_mode}</strong></div><div><span>分块大小 / 重叠</span><strong>{data.config.chunk_size} / {data.config.overlap}</strong></div><div><span>模型服务商</span><strong>{providerName(data.config.model_provider)}</strong></div><div><span>处理时间</span><strong>{data.created_at}</strong></div></div>
    {data.extraction && <section className="knowledge-chunk-card knowledge-pdf-extraction" aria-label="PDF 图片识别结果"><header><span>PDF 图片识别</span><small>{data.extraction.pages.length} 页 · {data.extraction.vision_model}</small></header><p>图片文字和图意已加入下方知识片段，点击对应页可核对原图。</p>{data.extraction.pages.filter(page => page.image_url).map(page => <details key={page.page}><summary>第 {page.page} 页 · 查看图片与识别内容</summary><a href={page.image_url!} target="_blank" rel="noreferrer">打开该页原图 ↗</a><img src={page.image_url!} alt={`PDF 第 ${page.page} 页原图`} loading="lazy" /><p>{page.visual_description}</p></details>)}</section>}
    <div className="knowledge-chunk-list">{data.chunks.map(chunk => <section className="knowledge-chunk-card" key={chunk.index}><header><span><small>CHUNK</small> {String(chunk.index).padStart(2, '0')}</span><div><span>{chunk.token_count} tokens</span><span>{chunk.char_count} 字符</span><span>{chunk.embedding_dim} 维</span></div></header><p>{chunk.content}</p><footer>向量预览 <code>[{chunk.embedding_preview.map(value => value.toFixed(4)).join(', ')} …]</code></footer></section>)}</div></>
}

function VectorTab({ data }: { data: VectorData }) {
  return <><div className="knowledge-detail-metadata"><div><span>存储引擎</span><strong>{data.database}</strong></div><div><span>集合</span><strong>{data.collection}</strong></div><div><span>记录数量</span><strong>{data.total_records}</strong></div><div><span>向量索引</span><strong>{data.schema.index?.type} / {data.schema.index?.metric}</strong></div></div><div className="knowledge-chunk-list"><section className="knowledge-chunk-card"><header><span>集合结构</span><small>SCHEMA</small></header><JsonBlock data={data.schema} /></section>{data.records.map((record, index) => <section className="knowledge-chunk-card" key={String(record.id ?? index)}><header><span>向量记录 {index + 1}</span><small>ID · {record.id}</small></header><JsonBlock data={record} /></section>)}</div></>
}

function JsonBlock({ data }: { data: unknown }) {
  return <pre className="knowledge-json"><code>{JSON.stringify(data, null, 2)}</code></pre>
}
