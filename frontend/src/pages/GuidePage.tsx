import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeftIcon, ArrowRightIcon, ArrowUpRightIcon, Bars3Icon, BookOpenIcon,
  CheckCircleIcon, ChevronRightIcon, CodeBracketIcon,
  CommandLineIcon, CubeTransparentIcon, DocumentTextIcon, MagnifyingGlassIcon,
  RocketLaunchIcon, ShareIcon, XMarkIcon, KBaseIcon, FlatIconProvider,
} from '../components/icons'
import { chapterHeadings, guideChapters, guideGroups, guideUpdatedAt } from '../content/guide'
import GuideMarkdown from '../components/guide/GuideMarkdown'
import GuideHero from '../components/guide/GuideHero'
import ProjectOverview from '../components/guide/ProjectOverview'
import ThemeSwitcher from '../components/theme/ThemeSwitcher'
import KnowledgeLab from '../components/guide/KnowledgeLab'
import GuideReadingProgress from '../components/guide/GuideReadingProgress'
import GuideProgressMap, { GuideProgressSummary } from '../components/guide/GuideProgressMap'
import '../styles/guide.css'
import '../styles/guide-reading-theme.css'

const InterviewPractice = lazy(() => import('../components/guide/InterviewPractice'))

const QdrantExplorer = lazy(() => import('../components/guide/QdrantExplorer'))

const GuideVisualAtlas = lazy(() => import('../components/guide/GuideVisualAtlas'))

export default function GuidePage() {
  const location = useLocation()
  const navigate = useNavigate()
  const slug = location.pathname.replace(/^\/guide\/?/, '').replace(/\/$/, '') || 'overview'
  const chapter = guideChapters.find(item => item.slug === slug)
  const [search, setSearch] = useState('')
  const [mobileNav, setMobileNav] = useState(false)
  const [activeHeading, setActiveHeading] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const articleRef = useRef<HTMLElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const headings = useMemo(() => [
    ...(slug === 'overview' ? [{ title: '已实现的功能', id: 'overview-current-title', level: 2 }, { title: '规划中的能力', id: 'overview-planned-title', level: 2 }] : []),
    ...chapterHeadings(chapter?.content || ''),
  ], [chapter, slug])
  const matches = useMemo(() => {
    const needle = search.trim().toLowerCase()
    if (!needle) return []
    return guideChapters.filter(item => `${item.title} ${item.description} ${item.content}`.toLowerCase().includes(needle)).map(item => {
      const plain = item.content.replace(/```[\s\S]*?```/g, '').replace(/[\[\]#*`]/g, '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ')
      const index = Math.max(0, plain.toLowerCase().indexOf(needle))
      return { ...item, excerpt: `${index > 20 ? '…' : ''}${plain.slice(Math.max(0, index - 20), index + 85)}…` }
    })
  }, [search])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); searchRef.current?.focus() }
      if (event.key === 'Escape') { setSearch(''); setMobileNav(false) }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  useEffect(() => {
    if (!mobileNav) return
    const previousOverflow = document.body.style.overflow
    const previousFocus = document.activeElement as HTMLElement | null
    document.body.style.overflow = 'hidden'
    const links = () => Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') || [])
    const frame = requestAnimationFrame(() => links()[0]?.focus())
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const items = links()
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    window.addEventListener('keydown', trapFocus)
    return () => { cancelAnimationFrame(frame); document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', trapFocus); previousFocus?.focus() }
  }, [mobileNav])

  useEffect(() => {
    setMobileNav(false)
    setActiveHeading('')
    document.title = `${chapter?.title || '项目文档'} · KBase 知识库`
  }, [chapter])

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (location.hash) {
        try { document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ block: 'start' }) } catch { /* Invalid URL hash. */ }
      } else window.scrollTo({ top: 0, behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [location.pathname, location.hash])

  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (visible[0]) setActiveHeading(visible[0].target.id)
    }, { rootMargin: '-90px 0px -60% 0px', threshold: 0 })
    document.querySelectorAll('#guide-content h2[id], #guide-content h3[id]').forEach(element => observer.observe(element))
    return () => observer.disconnect()
  }, [chapter])

  if (!chapter) return <Navigate to="/guide" replace />
  const index = guideChapters.indexOf(chapter)
  const previous = guideChapters[index - 1]
  const next = guideChapters[index + 1]

  return <div className="guide-app">
    <GuideReadingProgress chapter={slug} />
    <a className="guide-skip-link" href="#guide-content">跳转到正文</a>
    <FlatIconProvider><header className="guide-topbar">
      <Link to="/guide" className="guide-brand" aria-label="KBase 知识库 · 项目文档"><span className="guide-brand-symbol"><KBaseIcon /></span><span><strong>KBase 知识库</strong><small>项目说明与实践指南</small></span></Link>
      <div className="guide-topbar-divider" /><span className="guide-topbar-label">文档中心</span>
      <div className="guide-search-wrap">
        <MagnifyingGlassIcon />
        <input ref={searchRef} aria-label="搜索项目文档" placeholder="搜索文档…" value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => {
          if (event.key === 'Enter' && matches[0]) { navigate(`/guide/${matches[0].slug}`); setSearch('') }
        }} />
        {search ? <button type="button" aria-label="清除搜索" onClick={() => setSearch('')}><XMarkIcon /></button> : <kbd>⌘ K</kbd>}
        {search.trim() && <div className="guide-search-results" aria-label="文档搜索结果"><div className="guide-search-count">找到 {matches.length} 个章节</div>{matches.map(match => <Link key={match.slug} to={`/guide/${match.slug}`} onClick={() => setSearch('')}><BookOpenIcon /><div><strong>{match.title}</strong><p>{match.excerpt}</p></div><ChevronRightIcon /></Link>)}{matches.length === 0 && <p className="guide-search-empty">没有匹配内容，试试「向量」「分块」或「LangGraph」。</p>}</div>}
      </div>
      <ThemeSwitcher />
      <a className="guide-repo-link" href="https://github.com/sunshine8624/project-knowledge-base" target="_blank" rel="noopener noreferrer"><CodeBracketIcon /><span>源码</span><ArrowUpRightIcon /></a>
      <Link to="/" className="guide-back-app" aria-label="返回应用"><ArrowLeftIcon /><span>返回应用</span></Link>
      <button type="button" className="guide-mobile-menu" aria-label={mobileNav ? '关闭章节目录' : '打开章节目录'} aria-expanded={mobileNav} aria-controls="guide-sidebar" onClick={() => setMobileNav(!mobileNav)}>{mobileNav ? <XMarkIcon /> : <Bars3Icon />}</button>
    </header></FlatIconProvider>

    {mobileNav && <button type="button" className="guide-nav-backdrop" aria-label="关闭章节目录" onClick={() => setMobileNav(false)} />}
    <FlatIconProvider><aside ref={sidebarRef} id="guide-sidebar" className={`guide-sidebar ${mobileNav ? 'is-open' : ''}`} aria-label="项目文档章节" role={mobileNav ? 'dialog' : undefined} aria-modal={mobileNav ? true : undefined}>
      <div className="guide-sidebar-intro"><BookOpenIcon /><span>探索项目</span><span className="guide-sidebar-version">指南</span></div>
      <Link to="/guide/progress" className={`guide-sidebar-progress ${slug === 'progress' ? 'is-active' : ''}`}><CubeTransparentIcon /><div><strong>项目进展图</strong><small>当前基线 → 企业 AI 蓝图</small></div><ArrowUpRightIcon /></Link>
      <nav>{guideGroups.map((group, groupIndex) => <div className="guide-nav-group" key={group}><h2><span>0{groupIndex + 1}</span>{group}</h2>{guideChapters.filter(item => item.group === group).map(item => <Link key={item.slug} to={item.slug === 'overview' ? '/guide' : `/guide/${item.slug}`} className={item.slug === slug ? 'is-active' : ''} aria-current={item.slug === slug ? 'page' : undefined}><span className="guide-nav-indicator" /><span>{item.title}</span>{item.status === 'planned' && <small>规划</small>}{item.slug === slug && <ChevronRightIcon />}</Link>)}</div>)}</nav>
      <div className="guide-sidebar-bottom"><span className="guide-status-dot" /><div><strong>与项目一起生长</strong><p>当前实现 · 已知边界 · 后续规划</p></div></div>
    </aside></FlatIconProvider>

    <div className="guide-page-layout">
      <main id="guide-content" className="guide-main" tabIndex={-1}>
        <div className="guide-breadcrumb"><Link to="/guide">项目文档</Link><ChevronRightIcon /><span>{chapter.group}</span></div>
        {slug === 'overview' ? <GuideHero /> : <div className="guide-chapter-heading"><div className={`guide-status-badge ${chapter.status === 'planned' ? 'is-planned' : ''}`}>{chapter.status === 'planned' ? <RocketLaunchIcon /> : <CheckCircleIcon />}{chapter.status === 'planned' ? '后续规划 · 尚未实现' : chapter.status === 'tracking' ? '项目状态 · 含后续规划' : chapter.status === 'reference' ? '实践与复盘指南' : '当前实现'}</div><h1>{chapter.title}</h1><p>{chapter.description}</p></div>}
        <div className="guide-article-meta"><span><DocumentTextIcon />{slug === 'overview' ? '项目总览' : `第 ${String(index).padStart(2, '0')} 章`}</span><span>更新于 {guideUpdatedAt}</span><span>约 {Math.max(2, Math.ceil(chapter.content.length / 600))} 分钟阅读</span></div>
        {slug === 'project-story' ? <Suspense fallback={<div className="guide-diagram-loading" role="status">正在加载项目面试演练…</div>}><InterviewPractice content={chapter.content} /></Suspense> : slug === 'storage' ? <Suspense fallback={<div className="guide-diagram-loading" role="status">正在加载 Qdrant 交互图解…</div>}><QdrantExplorer /></Suspense> : slug !== 'overview' && <KnowledgeLab key={`lab-${slug}`} chapter={slug} />}
        {slug === 'overview' && <ProjectOverview />}
        {slug === 'roadmap' && <GuideProgressSummary />}
        {slug === 'visual-atlas' && <Suspense fallback={<div className="guide-diagram-loading" role="status">正在加载可视化图谱…</div>}><GuideVisualAtlas /></Suspense>}
        {slug === 'progress' && <GuideProgressMap />}
        <div className="guide-reading-sheet">
          <article ref={articleRef} className="guide-article" key={`article-${chapter.slug}`}><GuideMarkdown content={chapter.content} /></article>
          <nav className="guide-chapter-nav" aria-label="章节导航">
            {previous && <Link rel="prev" to={previous.slug === 'overview' ? '/guide' : `/guide/${previous.slug}`}>
              <span className="guide-chapter-arrow"><ArrowLeftIcon /></span>
              <span><small>上一章</small><strong>{previous.title}</strong></span>
            </Link>}
            {next ? <Link rel="next" to={`/guide/${next.slug}`}>
              <span><small>下一章</small><strong>{next.title}</strong></span>
              <span className="guide-chapter-arrow"><ArrowRightIcon /></span>
            </Link> : <Link className="guide-chapter-home" to="/guide"><BookOpenIcon />文档首页</Link>}
          </nav>
        </div>
      </main>
      <aside className="guide-toc" aria-label="本页目录"><h2>本页导航</h2><nav>{headings.map(heading => <Link className={`${activeHeading === heading.id ? 'is-active' : ''} ${heading.level === 3 ? 'is-subheading' : ''}`} key={heading.id} to={`${location.pathname}#${heading.id}`}>{heading.title}</Link>)}</nav><div className="guide-toc-card"><CommandLineIcon /><strong>边读边实践</strong><p>回到应用，上传一份文档，观察完整检索过程。</p><Link to="/">打开应用 <ArrowUpRightIcon /></Link></div></aside>
    </div>
  </div>
}
