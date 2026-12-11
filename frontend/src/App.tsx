import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { BrowserRouter, Routes, Route, NavLink, Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowUpTrayIcon, DocumentTextIcon, ChatBubbleLeftRightIcon, Cog6ToothIcon,
  ArrowUpRightIcon, BookOpenIcon, ChartBarSquareIcon, ChevronRightIcon,
  CubeTransparentIcon, Bars3Icon, XMarkIcon, ArrowRightIcon, ShareIcon,
  Squares2X2Icon, MagnifyingGlassIcon, KBaseIcon, FlatIconProvider,
} from './components/icons'
import UploadPage from './pages/UploadPage'
import DocumentListPage from './pages/DocumentListPage'
import ChatPage from './pages/ChatPage'
import SettingsPage from './pages/SettingsPage'
import DashboardPage from './pages/DashboardPage'
import ThemeSwitcher from './components/theme/ThemeSwitcher'
import ServiceStatus from './components/ServiceStatus'
import MotionEffects from './components/motion/MotionEffects'
import './styles/workspace.css'

const GuidePage = lazy(() => import('./pages/GuidePage'))
const applicationLinks = [
  { to: '/dashboard', label: '工作台总览', icon: Squares2X2Icon },
  { to: '/', label: '知识导入', icon: ArrowUpTrayIcon },
  { to: '/chat', label: '知识问答', icon: ChatBubbleLeftRightIcon },
  { to: '/documents', label: '文档库', icon: DocumentTextIcon },
]
const insightLinks = [
  { to: '/guide/visual-atlas', label: '知识地图', icon: ShareIcon },
  { to: '/guide/progress', label: '项目进展', icon: ChartBarSquareIcon },
]
const systemLinks = [
  { to: '/settings', label: 'API 配置', icon: Cog6ToothIcon },
  { to: '/guide', label: '项目文档', icon: BookOpenIcon },
]
const allLinks = [...applicationLinks, ...insightLinks, ...systemLinks]
const demoUser = { displayName: '开发者', avatar: 'XZ', description: '演示用户' }

function App() {
  return <BrowserRouter>
    <PageTitle />
    <MotionEffects />
    <Suspense fallback={<div className="workspace-app-loading"><CubeTransparentIcon /><p>正在打开项目文档…</p></div>}>
      <Routes><Route path="/guide/*" element={<GuidePage />} /><Route path="*" element={<Workspace />} /></Routes>
    </Suspense>
  </BrowserRouter>
}

function PageTitle() {
  const { pathname } = useLocation()
  useEffect(() => {
    // GuidePage owns chapter titles without loading its Markdown into the app bundle.
    if (pathname === '/guide' || pathname.startsWith('/guide/')) return
    const page = allLinks.find(item => item.to === pathname)
    document.title = `${page?.label || '页面未找到'} · KBase 知识库`
  }, [pathname])
  return null
}

function Workspace() {
  const location = useLocation()
  const navigate = useNavigate()
  const [navOpen, setNavOpen] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [commandQuery, setCommandQuery] = useState('')
  const [commandIndex, setCommandIndex] = useState(0)
  const sidebarRef = useRef<HTMLElement>(null)
  const commandRef = useRef<HTMLDialogElement>(null)
  const commandInputRef = useRef<HTMLInputElement>(null)
  const currentPage = allLinks.find(item => item.to === location.pathname)
  const commands = allLinks.filter(item => item.label.toLowerCase().includes(commandQuery.trim().toLowerCase()))

  useEffect(() => { setNavOpen(false); setCommandOpen(false) }, [location.pathname])
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        if (document.querySelector('.workspace-modal[open]')) return
        event.preventDefault(); setNavOpen(false); setCommandQuery(''); setCommandIndex(0); setCommandOpen(value => !value)
      }
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])
  useEffect(() => {
    const dialog = commandRef.current
    if (!dialog) return
    if (commandOpen && !dialog.open) { dialog.showModal(); commandInputRef.current?.focus() }
    if (!commandOpen && dialog.open) dialog.close()
  }, [commandOpen])
  useEffect(() => {
    if (!navOpen) return
    const previous = document.body.style.overflow
    const previousFocus = document.activeElement as HTMLElement | null
    document.body.style.overflow = 'hidden'
    const getFocusable = () => Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') || [])
    const frame = requestAnimationFrame(() => getFocusable()[0]?.focus())
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNavOpen(false)
      if (event.key !== 'Tab') return
      const elements = getFocusable()
      const first = elements[0], last = elements[elements.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    window.addEventListener('keydown', handleKey)
    return () => { cancelAnimationFrame(frame); document.body.style.overflow = previous; window.removeEventListener('keydown', handleKey); previousFocus?.focus() }
  }, [navOpen])

  const renderNav = (label: string, links: typeof allLinks) => <nav className="workspace-navigation" aria-label={label}><span className="workspace-nav-label">{label}</span>{links.map(({ to, label: title, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `workspace-nav-item ${isActive ? 'is-active' : ''}`}><Icon /><span>{title}</span>{to.startsWith('/guide') && <ArrowUpRightIcon />}</NavLink>)}</nav>
  const openCommand = () => { setCommandQuery(''); setCommandIndex(0); setCommandOpen(true) }
  const chooseCommand = (to: string) => { setCommandOpen(false); navigate(to) }

  return <div className="workspace-shell">
    <a className="workspace-skip-link" href="#workspace-content">跳转到主要内容</a>
    {navOpen && <button type="button" className="workspace-nav-backdrop" aria-label="关闭导航" onClick={() => setNavOpen(false)} />}
    <FlatIconProvider><aside ref={sidebarRef} className={`workspace-sidebar ${navOpen ? 'is-open' : ''}`} id="workspace-navigation" aria-label="工作台导航" role={navOpen ? 'dialog' : undefined} aria-modal={navOpen ? true : undefined}>
      <button type="button" className="workspace-drawer-close" aria-label="关闭导航" onClick={() => setNavOpen(false)}><XMarkIcon /></button>
      <Link to="/dashboard" className="workspace-brand" aria-label="KBase 知识库，返回工作台总览"><span className="workspace-brand-mark"><KBaseIcon /></span><span><strong>KBase 知识库</strong><small>RAG WORKSPACE</small></span></Link>
      <div className="workspace-nav-scroll">{renderNav('工作空间', applicationLinks)}{renderNav('洞察与演进', insightLinks)}{renderNav('系统', systemLinks)}</div>
      <div className="workspace-sidebar-footer"><div className="workspace-project-card"><span className="workspace-avatar"><CubeTransparentIcon /></span><div><strong>RAG 全栈项目</strong><small>FastAPI · qdrant · HNSW</small></div></div><div className="workspace-footer-links"><Link to="/guide/architecture">架构手册</Link><Link to="/guide/storage">存储设计</Link></div></div>
    </aside></FlatIconProvider>
    <div className="workspace-body">
      <FlatIconProvider><header className="workspace-topbar">
        <button type="button" className="workspace-menu-button" onClick={() => setNavOpen(!navOpen)} aria-label={navOpen ? '关闭导航' : '打开导航'} aria-expanded={navOpen} aria-controls="workspace-navigation">{navOpen ? <XMarkIcon /> : <Bars3Icon />}</button>
        <div className="workspace-breadcrumb"><Link to="/dashboard">KBase</Link><ChevronRightIcon /><strong>{currentPage?.label || '页面未找到'}</strong></div>
        <div className="workspace-topbar-actions"><button type="button" className="workspace-command-trigger" onClick={openCommand} aria-label="搜索功能，快捷键 Command 或 Control K"><MagnifyingGlassIcon /><span>搜索文档、功能或命令…</span><kbd>⌘ K</kbd></button><div className="workspace-account-actions" aria-label="服务与外观"><ServiceStatus /><ThemeSwitcher /><div className="workspace-demo-user" role="img" aria-label={`${demoUser.displayName}，${demoUser.description}`} title={`${demoUser.displayName} · ${demoUser.description}`}><span className="workspace-demo-avatar">{demoUser.avatar}</span></div></div></div>
      </header></FlatIconProvider>
      <main id="workspace-content" className="workspace-main" tabIndex={-1}><div className="workspace-content-width"><Routes>
        <Route path="/dashboard" element={<DashboardPage />} /><Route path="/" element={<UploadPage />} /><Route path="/documents" element={<DocumentListPage />} /><Route path="/chat" element={<ChatPage />} /><Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<div className="workspace-page"><div className="workspace-page-header"><div><span className="workspace-eyebrow">PAGE NOT FOUND</span><h1>这个页面还不存在</h1><p>回到工作台，继续管理知识与资料。</p></div></div><Link to="/dashboard" className="workspace-primary-button">返回工作台 <ArrowRightIcon /></Link></div>} />
      </Routes></div></main>
    </div>
    <FlatIconProvider><dialog ref={commandRef} className="workspace-command-dialog" aria-label="快捷导航" onCancel={() => setCommandOpen(false)} onClick={event => { if (event.target === event.currentTarget) setCommandOpen(false) }}>
      <div className="workspace-command-panel"><div className="workspace-command-input"><MagnifyingGlassIcon /><input ref={commandInputRef} id="workspace-command-title" aria-label="搜索页面名称" placeholder="输入页面名称快速跳转…" value={commandQuery} onChange={event => { setCommandQuery(event.target.value); setCommandIndex(0) }} onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); setCommandIndex(value => Math.min(value + 1, commands.length - 1)) }
        if (event.key === 'ArrowUp') { event.preventDefault(); setCommandIndex(value => Math.max(value - 1, 0)) }
        if (event.key === 'Enter' && commands[commandIndex]) chooseCommand(commands[commandIndex].to)
      }} /><button type="button" onClick={() => setCommandOpen(false)} aria-label="关闭快捷导航"><kbd>ESC</kbd></button></div><div className="workspace-command-list" aria-label="页面搜索结果">{commands.map(({ to, label, icon: Icon }, index) => <button type="button" className={commandIndex === index ? 'is-selected' : ''} key={to} onClick={() => chooseCommand(to)} onMouseEnter={() => setCommandIndex(index)}><Icon /><span>{label}</span><ArrowRightIcon /></button>)}{commands.length === 0 && <p>没有匹配的页面，试试「问答」「文档」或「进展」。</p>}</div><footer>↑ ↓ 选择页面 <span>↵ 打开</span></footer></div>
    </dialog></FlatIconProvider>
  </div>
}

export default App
