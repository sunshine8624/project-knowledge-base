import { type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRightIcon, ArrowUpRightIcon, PauseIcon, PlayIcon } from '../icons'
import { useMotionPlayback } from '../../hooks/useMotionPlayback'
import KnowledgeScene, { type KnowledgeStage } from './KnowledgeScene'
import '../../styles/guide-hero.css'

const knowledgePath = [
  { title: '准备知识', label: '解析与分块', object: 'document', detail: '把资料整理成可检索的片段，保留相邻内容的上下文。', href: '/guide/ingestion' },
  { title: '建立索引', label: 'Qdrant · HNSW', object: 'database', detail: '统一保存文档、片段与向量，让相近的语义彼此连接。', href: '/guide/storage' },
  { title: '有据回答', label: '检索与流式生成', object: 'answer', detail: '先寻找相关内容作为参考，再逐段组织并返回回答。', href: '/guide/retrieval' },
] satisfies (KnowledgeStage & { detail: string; href: string })[]

export default function GuideHero() {
  const motion = useMotionPlayback(knowledgePath.length, 4400)
  const current = knowledgePath[motion.step]

  return <section ref={motion.ref} className="guide-overview-hero knowledge-demo-theme" aria-labelledby="guide-overview-title" style={{ '--scene-play-state': motion.playing ? 'running' : 'paused' } as CSSProperties}>
    <div className="guide-overview-hero-layout">
      <div className="guide-overview-hero-copy">
        <span className="guide-overview-hero-eyebrow">PROJECT GUIDE · KNOWLEDGE INTO ACTION</span>
        <h1 id="guide-overview-title">让知识可用，<br /><span>让系统可解释。</span></h1>
        <p>从一份文档到一次回答，讲清真实实现、<br />设计取舍，以及走向 Agent 的每一步。</p>
        <div className="guide-overview-hero-actions"><Link to="/guide/quick-start">开始探索 <ArrowRightIcon width={15} height={15} /></Link><Link to="/guide/progress">查看建设路线 <ArrowUpRightIcon width={14} height={14} /></Link></div>
        <div className="guide-overview-hero-chips"><Link to="/guide/architecture">FastAPI</Link><Link to="/guide/storage">Qdrant</Link><Link to="/guide/interface">SSE</Link></div>
      </div>
      <div className="guide-overview-path">
        <div className="guide-overview-path-heading"><span><i />当前 RAG 主链路 <small>原理演示</small></span><button type="button" disabled={motion.reducedMotion} aria-pressed={motion.requested && !motion.reducedMotion} aria-label={motion.reducedMotion ? '已遵循系统减少动态效果设置' : motion.requested ? '暂停知识链路动画' : '播放知识链路动画'} onClick={motion.toggle}>{motion.requested && !motion.reducedMotion ? <PauseIcon width={13} height={13} /> : <PlayIcon width={13} height={13} />}{motion.reducedMotion ? '手动浏览' : motion.requested ? '暂停动画' : '播放动画'}</button></div>
        <KnowledgeScene stages={knowledgePath} active={motion.step} onSelect={motion.select} playing={motion.playing} label="选择知识链路阶段" />
        <div className="guide-overview-path-detail" aria-live={motion.playing ? 'off' : 'polite'}><div><small>STEP {String(motion.step + 1).padStart(2, '0')} / 03</small><p>{current.detail}</p></div><Link to={current.href}>查看实现 <ArrowUpRightIcon width={12} height={12} /></Link></div>
        <div className="guide-overview-path-footer"><span>链路原理示意</span><Link to="/guide/langgraph">下一阶段 · LangGraph 与会话 <ArrowUpRightIcon width={12} height={12} /></Link></div>
      </div>
    </div>
  </section>
}
