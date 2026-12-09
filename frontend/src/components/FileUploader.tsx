import { useState, useRef, useCallback, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { CloudArrowUpIcon, DocumentTextIcon, XMarkIcon, ArrowRightIcon, CheckCircleIcon, ExclamationCircleIcon, ClockIcon, ArrowPathIcon } from '@heroicons/react/24/outline'
import { uploadDocument, getErrorMessage } from '../api/ragApi'
import { useAppStore } from '../store/appStore'
import '../styles/ingestion-motion.css'

type UploadResult = { type: 'success' | 'error'; message: string; chunkCount?: number; filename?: string }

export default function FileUploader({ onBusyChange }: { onBusyChange?: (busy: boolean) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [result, setResult] = useState<UploadResult | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [transfer, setTransfer] = useState<{ loaded: number; total?: number; complete: boolean }>({ loaded: 0, complete: false })
  const [elapsed, setElapsed] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const busyRef = useRef(false)
  const mountedRef = useRef(true)
  const store = useAppStore()
  const parametersValid = Number.isInteger(store.chunkSize) && store.chunkSize >= 50 && store.chunkSize <= 5000 && Number.isInteger(store.overlap) && store.overlap >= 0 && store.overlap < store.chunkSize
  const progress = transfer.total ? Math.min(100, Math.round(transfer.loaded / transfer.total * 100)) : undefined

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])
  useEffect(() => {
    if (!uploading) return
    const start = performance.now()
    const timer = window.setInterval(() => setElapsed(Math.floor((performance.now() - start) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [uploading])

  const selectFile = useCallback((selected: File | null) => {
    if (busyRef.current) return
    setResult(null)
    if (selected && !/\.(pdf|docx|txt|md)$/i.test(selected.name)) {
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
      setResult({ type: 'error', message: '请选择 PDF、DOCX、TXT 或 Markdown 文档。' })
      return
    }
    if (selected && selected.size === 0) {
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
      setResult({ type: 'error', message: '这个文件没有内容，请选择一份非空文档。' })
      return
    }
    setFile(selected)
  }, [])

  const handleUpload = async () => {
    if (!file || busyRef.current || !parametersValid) return
    busyRef.current = true
    setUploading(true)
    onBusyChange?.(true)
    setResult(null)
    setTransfer({ loaded: 0, complete: false })
    setElapsed(0)
    try {
      const data = await uploadDocument(file, {
        chunk_mode: store.chunkMode, chunk_size: store.chunkSize, overlap: store.overlap,
        model_provider: store.modelProvider, chat_model: store.uploadModels[store.modelProvider],
      }, progress => { if (mountedRef.current) setTransfer(progress) })
      if (!mountedRef.current) return
      if (data.error) {
        setResult({ type: 'error', message: `处理失败：${data.error}` })
      } else {
        setResult({ type: 'success', message: '文档已成功加入知识库', filename: file.name, chunkCount: data.chunk_count })
        setFile(null)
        if (inputRef.current) inputRef.current.value = ''
      }
    } catch (error: unknown) {
      if (mountedRef.current) setResult({ type: 'error', message: `处理失败：${getErrorMessage(error)}` })
    } finally {
      busyRef.current = false
      if (mountedRef.current) { setUploading(false); onBusyChange?.(false) }
    }
  }

  return <div className={`upload-file-area upload-interactive ${uploading ? 'is-processing' : ''} ${file ? 'has-selection' : ''}`} aria-busy={uploading}>
    <input ref={inputRef} type="file" accept=".pdf,.docx,.txt,.md" aria-label="选择知识文档" onChange={event => selectFile(event.target.files?.[0] || null)} disabled={uploading} hidden />
    <button type="button" disabled={uploading} className={`upload-dropzone ${dragOver ? 'is-dragging' : ''} ${file ? 'has-file' : ''}`} onClick={() => inputRef.current?.click()}
      onDrop={event => { event.preventDefault(); setDragOver(false); if (!busyRef.current && event.dataTransfer.files[0]) selectFile(event.dataTransfer.files[0]) }}
      onDragOver={event => { event.preventDefault(); if (!busyRef.current) setDragOver(true) }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false) }} aria-label={uploading ? '正在处理文档，请稍候' : '拖拽文档到此处，或点击选择文件'}>
      <span className="upload-drop-icon"><CloudArrowUpIcon /></span>
      <strong>{file ? '文档已准备好' : '将文档拖到这里'}</strong>
      <span>{file ? '确认处理配置后，即可开始导入' : <>或 <b>浏览文件</b>，从你的设备中选择</>}</span>
      <span className="upload-format-list"><span>PDF</span><span>DOCX</span><span>TXT</span><span>MARKDOWN</span></span>
    </button>
    {file && <div className="upload-selected-file"><span className="upload-selected-icon"><DocumentTextIcon /></span><div><strong>{file.name}</strong><span>{file.size < 1024 * 1024 ? `${(file.size / 1024).toFixed(1)} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`} · {uploading ? '正在处理' : '准备导入'}</span></div><button type="button" disabled={uploading} onClick={() => { selectFile(null); if (inputRef.current) inputRef.current.value = '' }} aria-label="移除选中的文件"><XMarkIcon /></button></div>}
    <div className="upload-action-row"><p>{uploading ? '正在上传、解析并建立索引，请保持页面打开。' : !parametersValid ? '请先修正分块长度和重叠长度。' : '一次导入一份文档，处理完成后即可提问。'}</p><button type="button" className="workspace-primary-button" disabled={!file || uploading || !parametersValid} onClick={handleUpload}>{uploading ? <><span className="workspace-spinner" />正在处理…</> : <>开始导入 <ArrowRightIcon /></>}</button></div>
    {uploading && <div className={`upload-transfer-state ${transfer.complete ? 'is-awaiting' : ''}`}>
      <div className="upload-transfer-heading">{transfer.complete ? <CheckCircleIcon /> : <CloudArrowUpIcon />}<strong role="status">{transfer.complete ? '文件已发送，后端正在处理' : '正在传输文件'}</strong><span><ClockIcon />{elapsed} 秒</span></div>
      <div className={`upload-transfer-track ${transfer.complete || progress === undefined ? 'is-indeterminate' : ''}`} role="progressbar" aria-label={transfer.complete ? '后端正在解析、分块和建立索引，完成比例未知' : '文件传输进度'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={!transfer.complete ? progress : undefined}>{!transfer.complete && progress !== undefined ? <i style={{ width: `${progress}%` }} /> : <i />}</div>
      <div className="upload-transfer-caption"><span>{transfer.complete ? '解析、分块、向量化与入库的细分进度暂未由服务端返回。' : transfer.total ? `${(transfer.loaded / 1024).toFixed(1)} / ${(transfer.total / 1024).toFixed(1)} KB` : '正在发送文档，请稍候。'}</span>{!transfer.complete && progress !== undefined && <strong>{progress}%</strong>}</div>
    </div>}
    {result && <div className={`upload-result is-${result.type}`} role={result.type === 'error' ? 'alert' : 'status'}>{result.type === 'success' ? <CheckCircleIcon /> : <ExclamationCircleIcon />}<div><strong>{result.message}</strong>{result.type === 'success' ? <><p>{result.filename} · 已生成 {result.chunkCount} 个知识片段</p><div className="upload-result-links"><Link to="/documents">查看文档 <ArrowRightIcon /></Link><Link to="/chat">开始提问 <ArrowRightIcon /></Link></div></> : file && <div className="upload-result-links"><button type="button" onClick={handleUpload} disabled={!parametersValid}><ArrowPathIcon />重试导入</button><Link to="/settings">检查模型配置 <ArrowRightIcon /></Link></div>}</div></div>}
  </div>
}
