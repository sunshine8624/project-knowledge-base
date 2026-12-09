import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRightIcon, CheckIcon, CheckCircleIcon, CodeBracketIcon, CubeTransparentIcon, FlagIcon, PauseIcon, PlayIcon, RectangleGroupIcon } from '../icons'
import { milestoneStatus, progressCounts, progressReviewedAt, projectMilestones } from '../../content/guide/progress'
import '../../styles/guide-progress-banner.css'

export function GuideProgressSummary() {
  return <Link className="guide-progress-summary" to="/guide/progress">
    <span className="guide-progress-summary-icon"><CubeTransparentIcon /></span>
    <div><small>PROJECT JOURNEY</small><strong>当前：文档 RAG 基线已跑通</strong><p>下一步补可靠性与证据，再走向知识管理、Agent 和智能问数。</p></div>
    <span className="guide-progress-summary-action">打开进展图 <ArrowRightIcon /></span>
  </Link>
}

const gridPositions = [[1, 1], [2, 1], [3, 1], [3, 2], [2, 2], [1, 2], [1, 3], [2, 3], [3, 3]]
const connections = ['M150 50H450', 'M450 50H750', 'M750 50V168', 'M750 168H450', 'M450 168H150', 'M150 168V286', 'M150 286H450', 'M450 286H750']

export default function GuideProgressMap() {
  const location = useLocation()
  const initialIndex = projectMilestones.findIndex(item => `#${item.id.toLowerCase()}` === location.hash)
  const [selectedIndex, setSelectedIndex] = useState(initialIndex >= 0 ? initialIndex : 0)
  const [playing, setPlaying] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const selected = projectMilestones[selectedIndex]

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => { setReducedMotion(preference.matches); if (preference.matches) setPlaying(false) }
    update()
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    const index = projectMilestones.findIndex(item => `#${item.id.toLowerCase()}` === location.hash)
    if (index >= 0) { setSelectedIndex(index); setPlaying(false) }
  }, [location.hash])

  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => {
      if (selectedIndex === projectMilestones.length - 1) setPlaying(false)
      else setSelectedIndex(index => index + 1)
    }, 5500)
    return () => window.clearTimeout(timer)
  }, [playing, selectedIndex])

  const select = (index: number) => { setPlaying(false); setSelectedIndex(index) }

  return <section className={`guide-progress ${playing ? 'is-playing' : ''}`} aria-label="交互式项目进展图">
    <div className="guide-progress-metrics"><div><strong>{String(progressCounts.completed).padStart(2, '0')}</strong><span>已完成的基线</span></div><div><strong>{String(progressCounts.next).padStart(2, '0')}</strong><span>下一步优先阶段</span></div><div><strong>{String(progressCounts.planned).padStart(2, '0')}</strong><span>后续规划阶段</span></div><p>状态核对于 {progressReviewedAt}<br /><span>按阶段计数，非工作量完成率</span></p></div>
    <div className="guide-progress-map-heading"><div><h3>项目演进地图</h3><p>主线按顺序推进，权限与评测贯穿建设过程。</p></div><button type="button" className="guide-progress-play" aria-pressed={playing} aria-controls="guide-milestone-detail" disabled={reducedMotion} title={reducedMotion ? '已按系统减少动态效果设置关闭自动播放，可手动选择节点' : undefined} onClick={() => { if (!playing) setSelectedIndex(0); setPlaying(!playing) }}>{playing ? <PauseIcon /> : <PlayIcon />}{playing ? '暂停导览' : '播放路线导览'}</button></div>
    <div className="guide-progress-map">
      <div className="guide-progress-map-grid">
        <svg className="guide-progress-connectors" viewBox="0 0 900 336" preserveAspectRatio="none" aria-hidden="true">{connections.map((path, index) => <path key={path} d={path} className={`${index === 0 ? 'is-next' : ''} ${playing && index < selectedIndex ? 'is-traversed' : ''}`} />)}</svg>
        {projectMilestones.map((item, index) => <button type="button" key={item.id} id={`milestone-${item.id.toLowerCase()}`} className={`guide-milestone is-${item.status} ${selectedIndex === index ? 'is-selected' : ''}`} style={{ gridColumn: gridPositions[index][0], gridRow: gridPositions[index][1] }} aria-pressed={selectedIndex === index} aria-controls="guide-milestone-detail" onClick={() => select(index)} onKeyDown={event => {
          if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) {
            event.preventDefault()
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? projectMilestones.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : projectMilestones.length - 1)) % projectMilestones.length
            select(next)
            document.getElementById(`milestone-${projectMilestones[next].id.toLowerCase()}`)?.focus()
          }
        }}><span className="guide-milestone-top"><span>{item.id}</span><small>{item.status === 'completed' && <CheckIcon />}{milestoneStatus[item.status].short}</small></span><strong>{item.title}</strong><span className="guide-milestone-subtitle">{item.subtitle}</span></button>)}
      </div>
      <div className="guide-progress-legend"><span><i className="is-completed" />已完成</span><span><i className="is-next" />下一步优先</span><span><i />后续规划</span><small>{playing ? '正在演示规划路线，不会改变实际状态' : '节点可点击 · 支持左右方向键'}</small></div>
    </div>
    <div id="guide-milestone-detail" className="guide-milestone-detail" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
      <div className="guide-milestone-detail-heading"><span>{selected.id}</span><div><small className={`guide-progress-status is-${selected.status}`}>{milestoneStatus[selected.status].label}</small><h3>{selected.title}</h3></div><Link to={selected.chapter}>阅读方案 <ArrowRightIcon /></Link></div>
      <p className="guide-milestone-outcome">{selected.outcome}</p>
      <div className="guide-progress-deliverables">{[[RectangleGroupIcon, '前端交付', selected.frontend], [CodeBracketIcon, '后端与数据', selected.backend], [CubeTransparentIcon, 'AI 与检索', selected.intelligence]].map(([Icon, title, detail]) => { const DeliveryIcon = Icon as typeof RectangleGroupIcon; return <div key={String(title)}><DeliveryIcon /><strong>{String(title)}</strong><p>{String(detail)}</p></div> })}</div>
      <div className="guide-progress-acceptance"><h4><FlagIcon />{selected.status === 'completed' ? '当前验证与边界' : '完成时如何验收'}</h4><ul>{selected.acceptance.map(item => <li key={item}><CheckCircleIcon />{item}</li>)}</ul></div>
      <div className="guide-progress-evidence"><strong>{selected.status === 'completed' ? '查看实现依据' : '待积累的实施证据'}</strong>{selected.evidence.length ? <div>{selected.evidence.map(item => <Link key={item.href} to={item.href}>{item.label}<ArrowRightIcon /></Link>)}</div> : <p>完成后补充对应代码、测试结果、评测记录和演示案例，再更新状态。</p>}<small>{selected.dependency}</small></div>
    </div>
    <div className="guide-progress-extensions"><div><span className="guide-section-eyebrow">BEYOND THE CORE</span><h3>长期能力，也放进这张地图</h3><p>主线之外的学习与实验方向，随业务需求逐步接入。</p></div><div>{[['开发框架与 AI 基础', 'LangChain · LangGraph · MCP · Skills', '/guide/learning-atlas'], ['深度研搜与多智能体', '任务委派 · 多来源证据 · 研究报告', '/guide/deep-research'], ['模型调试与微调', 'Prompt · 数据 · LoRA · 评估与部署', '/guide/model-tuning'], ['企业质量与交付', '权限 · 评测 · 可观测 · 发布与恢复', '/guide/quality-operations']].map(([title, desc, href]) => <Link key={href} to={href}><span><strong>{title}</strong><small>{desc}</small></span><ArrowRightIcon /></Link>)}</div></div>
    <p className="guide-progress-note">进展由仓库内的里程碑数据维护，和页面一起更新。导览动画用于讲解演进路线，不代表后台任务或运行监控。</p>
  </section>
}
