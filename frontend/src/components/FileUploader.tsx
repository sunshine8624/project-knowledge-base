import { useState, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { CloudArrowUpIcon, DocumentTextIcon, XMarkIcon, ArrowRightIcon, CheckCircleIcon, ExclamationCircleIcon } from '@heroicons/react/24/outline'
import { uploadDocument, getErrorMessage } from '../api/ragApi'
import { useAppStore } from '../store/appStore'

type UploadResult = { type: 'success' | 'error'; message: string; chunkCount?: number; filename?: string }

export default function FileUploader({ onBusyChange }: { onBusyChange?: (busy: boolean) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [result, setResult] = useState<UploadResult | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const busyRef = useRef(false)
  const store = useAppStore()

  const selectFile = useCallback((selected: File | null) => {
    if (busyRef.current) return
    setResult(null)
    if (selected && !/\.(pdf|docx|txt|md)$/i.test(selected.name)) {
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
      setResult({ type: 'error', message: '请选择 PDF、DOCX、TXT 或 Markdown 文档。' })
      return
    }
    setFile(selected)
  }, [])

  const handleUpload = async () => {
    if (!file || busyRef.current) return
    busyRef.current = true
    setUploading(true)
    onBusyChange?.(true)
    setResult(null)
    try {
      const data = await uploadDocument(file, {
        chunk_mode: store.chunkMode, chunk_size: store.chunkSize, overlap: store.overlap,
        model_provider: store.modelProvider, chat_model: store.uploadModels[store.modelProvider],
      })
      if (data.error) {
        setResult({ type: 'error', message: `处理失败：${data.error}` })
      } else {
        setResult({ type: 'success', message: '文档已成功加入知识库', filename: file.name, chunkCount: data.chunk_count })
        setFile(null)
        if (inputRef.current) inputRef.current.value = ''
      }
    } catch (error: unknown) {
      setResult({ type: 'error', message: `处理失败：${getErrorMessage(error)}` })
    } finally {
      busyRef.current = false
      setUploading(false)
      onBusyChange?.(false)
    }
  }

  return <div className="upload-file-area" aria-busy={uploading}>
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
    <div className="upload-action-row"><p>{uploading ? '正在上传、解析并建立索引，请保持页面打开。' : '一次导入一份文档，处理完成后即可提问。'}</p><button type="button" className="workspace-primary-button" disabled={!file || uploading} onClick={handleUpload}>{uploading ? <><span className="workspace-spinner" />正在处理…</> : <>开始导入 <ArrowRightIcon /></>}</button></div>
    {uploading && <div className="upload-processing" role="status"><span className="workspace-spinner" /><div><strong>正在将资料转为知识</strong><p>处理时间取决于文档长度、分块策略与模型响应速度。</p></div></div>}
    {result && <div className={`upload-result is-${result.type}`} role={result.type === 'error' ? 'alert' : 'status'}>{result.type === 'success' ? <CheckCircleIcon /> : <ExclamationCircleIcon />}<div><strong>{result.message}</strong>{result.type === 'success' && <><p>{result.filename} · 已生成 {result.chunkCount} 个知识片段</p><div className="upload-result-links"><Link to="/documents">查看文档 <ArrowRightIcon /></Link><Link to="/chat">开始提问 <ArrowRightIcon /></Link></div></>}</div></div>}
  </div>
}
