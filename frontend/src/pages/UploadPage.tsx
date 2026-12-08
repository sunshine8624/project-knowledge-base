import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRightIcon, BookOpenIcon, AdjustmentsHorizontalIcon, DocumentTextIcon, CircleStackIcon, ChatBubbleLeftRightIcon, InformationCircleIcon, SparklesIcon } from '@heroicons/react/24/outline'
import SettingPanel from '../components/SettingPanel'
import FileUploader from '../components/FileUploader'
import ModelSelector from '../components/ModelSelector'

export default function UploadPage() {
  const [uploading, setUploading] = useState(false)
  return <div className="workspace-page upload-page">
    <div className="workspace-page-header">
      <div><span className="workspace-eyebrow">KNOWLEDGE INGESTION</span><h1>导入知识文档</h1><p>选择文件与分块策略，完成文本解析、向量化与索引写入。</p></div>
      <Link to="/documents" className="workspace-secondary-button"><DocumentTextIcon />查看文档库 <ArrowRightIcon /></Link>
    </div>
    <div className="upload-layout">
      <div className="upload-primary-column">
        <section className="workspace-card upload-import-card" aria-labelledby="upload-section-title">
          <div className="workspace-section-heading"><div className="upload-section-number">01</div><div><h2 id="upload-section-title">导入知识文档</h2><p>选择一份资料，开始构建你的知识库</p></div><span className="upload-file-badge">4 种格式</span></div>
          <FileUploader onBusyChange={setUploading} />
          <div className="upload-model-section"><div className="upload-model-title"><SparklesIcon /><span>模型与向量化</span><Link to="/settings">管理配置 <ArrowRightIcon /></Link></div><ModelSelector usage="upload" disabled={uploading} /></div>
        </section>
        <section className="upload-pipeline-section" aria-labelledby="upload-pipeline-title">
          <div className="upload-subsection-heading"><h2 id="upload-pipeline-title">一份文档，如何变成答案</h2><Link to="/guide/ingestion">了解处理流程 <ArrowRightIcon /></Link></div>
          <div className="upload-pipeline">
            {[{ Icon: DocumentTextIcon, title: '解析与分块', detail: '提取文本，组织知识片段', n: '01' }, { Icon: CircleStackIcon, title: '构建语义索引', detail: '生成向量，保存可检索知识', n: '02' }, { Icon: ChatBubbleLeftRightIcon, title: '检索与回答', detail: '找到相关资料，生成回答', n: '03' }].map(({ Icon, title, detail, n }) => <div className="upload-pipeline-step" key={n}><span className="upload-pipeline-icon"><Icon /></span><span className="upload-pipeline-number">{n}</span><h3>{title}</h3><p>{detail}</p></div>)}
          </div>
        </section>
        <Link to="/guide/quick-start" className="upload-reading-link"><span className="upload-reading-icon"><BookOpenIcon /></span><span><strong>第一次使用？从这里开始</strong><small>配置模型、导入第一份文档，完成一次知识问答。</small></span><ArrowRightIcon /></Link>
      </div>
      <aside className="upload-config-column" aria-label="文档处理配置">
        <section className="workspace-card upload-config-card"><div className="workspace-section-heading"><span className="upload-config-icon"><AdjustmentsHorizontalIcon /></span><div><h2>处理配置</h2><p>选择适合资料的分块策略</p></div></div><fieldset disabled={uploading} className="upload-config-fields"><SettingPanel usage="upload" /></fieldset></section>
        <div className="upload-tip"><InformationCircleIcon /><div><strong>更好的资料，更可靠的回答</strong><p>优先上传结构清晰、文字可选中的文档。扫描版 PDF 暂不支持文字识别。</p><Link to="/guide/rag-concepts">理解 RAG 与知识库 <ArrowRightIcon /></Link></div></div>
      </aside>
    </div>
  </div>
}
