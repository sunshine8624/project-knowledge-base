import { type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, PauseIcon, PlayIcon } from '../icons'
import { useMotionPlayback } from '../../hooks/useMotionPlayback'
import { currentCapabilityGroups, plannedCapabilityGroups, type CapabilityGroup } from '../../content/guide/capabilities'
import { projectMilestones } from '../../content/guide/progress'
import { KnowledgeObject3D } from './KnowledgeScene'
import '../../styles/project-overview.css'

function CapabilityMap({ groups, planned = false }: { groups: CapabilityGroup[]; planned?: boolean }) {
  const items = groups.flatMap(group => group.items)
  const motion = useMotionPlayback(items.length, 5200)
  const selected = items[motion.step]
  const id = planned ? 'overview-planned' : 'overview-current'
  const milestone = projectMilestones.find(item => item.id === selected.milestone)
  const priority = milestone?.status === 'next'

  return <section ref={motion.ref} className={`overview-capability-section ${planned ? 'is-planned' : 'is-current'}`} aria-labelledby={`${id}-title`}>
    <div className="overview-section-heading"><div><span className="overview-eyebrow">{planned ? 'WHAT COMES NEXT' : 'BUILT & AVAILABLE'}</span><h2 id={`${id}-title`}>{planned ? '规划中的能力' : '已实现的功能'}<span>{items.length} 个能力模块</span></h2><p>{planned ? '从知识工程到企业 AI，沿着依赖逐步扩展。点击节点查看建设内容与前提。' : '文档进入系统、知识被检索、回答交付到界面，一张图展开当前完整能力。'}</p></div><Link to={planned ? '/guide/progress' : '/dashboard'}>{planned ? '查看建设路线' : '打开工作台'}<ArrowUpRightIcon /></Link></div>
    <div className={`overview-capability-map knowledge-demo-theme ${motion.playing ? 'is-playing' : ''}`} style={{ '--scene-play-state': motion.playing ? 'running' : 'paused' } as CSSProperties}>
      <div className="overview-map-toolbar"><span><i />{planned ? 'PLANNED CAPABILITIES' : 'CURRENT CAPABILITIES'}<small>{planned ? '建设蓝图 · 尚未实现' : '当前代码基线'}</small></span><button type="button" disabled={motion.reducedMotion} aria-label={motion.requested ? `暂停${planned ? '规划' : '已实现'}功能导览` : `播放${planned ? '规划' : '已实现'}功能导览`} aria-pressed={motion.requested && !motion.reducedMotion} onClick={motion.toggle}>{motion.requested && !motion.reducedMotion ? <PauseIcon /> : <PlayIcon />}{motion.reducedMotion ? '手动浏览' : motion.requested ? '暂停导览' : '播放导览'}</button></div>
      <div className="overview-map-root"><span>{planned ? '企业知识与数据助手' : 'KBase · 文档 RAG 工作台'}</span><small>{planned ? '知识 × Agent × 数据 × 治理' : '资料 → 知识 → 证据 → 回答'}</small></div>
      <div className="overview-map-groups">{groups.map((group, groupIndex) => <div className="overview-map-group" key={group.title}>
        <div className="overview-group-heading"><span>0{groupIndex + 1}</span><div><h3>{group.title}</h3><p>{group.subtitle}</p></div><i /></div>
        <div className="overview-group-nodes">{group.items.map(item => {
          const index = items.indexOf(item)
          const next = projectMilestones.find(milestone => milestone.id === item.milestone)?.status === 'next'
          return <button type="button" className={`overview-capability-node ${motion.step === index ? 'is-selected' : ''}`} aria-pressed={motion.step === index} aria-controls={`${id}-detail`} key={item.id} onClick={() => motion.select(index)}>
            <span className="overview-node-object"><KnowledgeObject3D kind={item.object} /></span>
            <span className="overview-node-content"><span className="overview-node-status">{planned ? next ? '下一步优先' : item.milestone || '长期拓展' : <><CheckIcon />已实现</>}</span><strong>{item.title}</strong><span className="overview-node-tags">{item.tags.map(tag => <span key={tag}>{tag}</span>)}</span></span>
            <ArrowRightIcon className="overview-node-arrow" />
          </button>
        })}</div>
      </div>)}</div>
      <div className="overview-map-detail" id={`${id}-detail`} aria-live={motion.playing ? 'off' : 'polite'}>
        <div className="overview-detail-copy"><span className={`overview-detail-status ${priority ? 'is-next' : ''}`}>{planned ? priority ? '下一步优先 · 尚未实现' : '规划中 · 尚未实现' : '已实现 · 当前基线'}<small>{String(motion.step + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}</small></span><h3>{selected.title}</h3><p>{selected.description}</p><div className="overview-detail-links">{selected.action && <Link to={selected.action.href}>{selected.action.label}<ArrowRightIcon /></Link>}<Link to={selected.chapter}>查看{planned ? '建设方案' : '实现说明'}<ArrowUpRightIcon /></Link></div></div>
        <div className="overview-detail-features"><span>{planned ? '计划建设' : '功能展开'}</span><ul>{selected.features.map(feature => <li key={feature}><i />{feature}</li>)}</ul><p><strong>{planned ? '建设前提' : '当前边界'}</strong>{selected.boundary}</p></div>
      </div>
      <footer className="overview-map-footnote"><span>连线表示能力组成 · 点击节点展开 · 离开可视区域自动暂停</span><span>{planned ? '规划范围随项目路线维护' : '能力模块数量，不代表完成百分比'}</span></footer>
    </div>
  </section>
}

export default function ProjectOverview() {
  return <div className="project-overview">
    <div className="overview-section-nav" aria-label="功能地图导航"><a href="#overview-current-title"><i />已实现 · {currentCapabilityGroups.reduce((total, group) => total + group.items.length, 0)} 个模块<ArrowRightIcon /></a><a href="#overview-planned-title"><i />规划中 · {plannedCapabilityGroups.reduce((total, group) => total + group.items.length, 0)} 个模块<ArrowRightIcon /></a><span>浏览完整功能，点击节点查看细节</span></div>
    <CapabilityMap groups={currentCapabilityGroups} />
    <CapabilityMap groups={plannedCapabilityGroups} planned />
  </div>
}
