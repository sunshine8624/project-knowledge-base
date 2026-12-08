import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRightIcon, ArrowUpRightIcon, CircleStackIcon, DocumentTextIcon, PauseIcon, PlayIcon, SparklesIcon } from '@heroicons/react/24/outline'
import '../../styles/guide-hero.css'

const knowledgePath = [
  { number: '01', title: '准备知识', label: '解析与分块', detail: '把资料整理成可检索的片段', href: '/guide/ingestion', Icon: DocumentTextIcon },
  { number: '02', title: '建立索引', label: 'PostgreSQL + pgvector', detail: '统一保存文档、片段与向量', href: '/guide/storage', Icon: CircleStackIcon },
  { number: '03', title: '有据回答', label: '检索与流式生成', detail: '先寻找相关内容，再组织回答', href: '/guide/retrieval', Icon: SparklesIcon },
]

export default function GuideHero() {
  const bannerRef = useRef<HTMLElement>(null)
  const [playRequested, setPlayRequested] = useState(true)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [inView, setInView] = useState(false)
  const [pageVisible, setPageVisible] = useState(() => typeof document === 'undefined' || !document.hidden)

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => setReducedMotion(preference.matches)
    const updateVisibility = () => setPageVisible(!document.hidden)
    updateMotion()
    preference.addEventListener('change', updateMotion)
    document.addEventListener('visibilitychange', updateVisibility)
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: .1 })
    if (bannerRef.current) observer.observe(bannerRef.current)
    return () => {
      preference.removeEventListener('change', updateMotion)
      document.removeEventListener('visibilitychange', updateVisibility)
      observer.disconnect()
    }
  }, [])

  return <section ref={bannerRef} className="guide-overview-hero" aria-labelledby="guide-overview-title" style={{ '--guide-hero-motion': playRequested && !reducedMotion && inView && pageVisible ? 'running' : 'paused' } as CSSProperties}>
    <div className="guide-overview-hero-layout">
      <div className="guide-overview-hero-copy">
        <span className="guide-overview-hero-eyebrow">项目手册 · 随代码持续维护</span>
        <h1 id="guide-overview-title">让知识可用，<br /><span>让系统可解释。</span></h1>
        <p>从一份文档到一次回答，讲清真实实现、<br />设计取舍，以及走向 Agent 的每一步。</p>
        <div className="guide-overview-hero-actions"><Link to="/guide/quick-start">开始探索 <ArrowRightIcon width={15} height={15} /></Link><Link to="/guide/progress">查看建设路线 <ArrowUpRightIcon width={14} height={14} /></Link></div>
      </div>
      <div className="guide-overview-path">
        <div className="guide-overview-path-heading"><span><i />当前 RAG 主链路</span><button type="button" disabled={reducedMotion} aria-pressed={playRequested && !reducedMotion} aria-label={reducedMotion ? '已遵循系统减少动态效果设置' : playRequested ? '暂停知识链路动画' : '播放知识链路动画'} onClick={() => setPlayRequested(value => !value)}>{playRequested && !reducedMotion ? <PauseIcon width={13} height={13} /> : <PlayIcon width={13} height={13} />}{reducedMotion ? '静态展示' : playRequested ? '暂停动画' : '播放动画'}</button></div>
        <div className="guide-overview-path-nodes">{knowledgePath.map(({ number, title, label, detail, href, Icon }) => <Link to={href} className="guide-overview-path-node" key={number} style={{ '--guide-node-order': Number(number) - 1 } as CSSProperties}>
          <div className="guide-overview-path-node-top"><span><Icon width={22} height={22} /></span><small>{number}</small></div><strong>{title}</strong><span className="guide-overview-path-label">{label}</span><p>{detail}</p><span className="guide-overview-path-read">查看实现 <ArrowUpRightIcon width={12} height={12} /></span>
        </Link>)}</div>
        <div className="guide-overview-path-footer"><span>链路原理示意</span><Link to="/guide/langgraph">下一阶段 · LangGraph 与会话 <ArrowUpRightIcon width={12} height={12} /></Link></div>
      </div>
    </div>
  </section>
}
