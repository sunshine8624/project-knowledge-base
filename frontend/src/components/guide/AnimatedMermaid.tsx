import { useEffect, useMemo, useRef } from 'react'
import { ArrowLeftIcon, ArrowRightIcon, PauseIcon, PlayIcon } from '@heroicons/react/24/outline'
import { useMotionPlayback } from '../../hooks/useMotionPlayback'
import GuideFigure from './GuideFigure'
import '../../styles/diagram-motion.css'

const nodeSelector = 'g.node, g.stateGroup, g.mindmap-node, g[id^="entity-"], text.messageText'

function MermaidCanvas({ svg, selected, playing }: { svg: string; selected: number; playing: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelectorAll(nodeSelector).forEach((node, index) => {
      node.setAttribute('data-guide-active', String(index === selected))
    })
    ref.current?.querySelectorAll('.messageLine0, .messageLine1').forEach((line, index) => {
      line.setAttribute('data-guide-line-active', String(index === selected))
    })
  }, [svg, selected])
  return <div ref={ref} className={`guide-mermaid guide-mermaid-motion ${playing ? 'is-playing' : ''}`} dangerouslySetInnerHTML={{ __html: svg }} />
}

export default function AnimatedMermaid({ svg, title }: { svg: string; title: string }) {
  const nodes = useMemo(() => {
    // Mermaid embeds HTML labels in foreignObject (including HTML <br> tags).
    // Match innerHTML's HTML parsing mode; strict XML can truncate the node list.
    const document = new DOMParser().parseFromString(svg, 'text/html')
    return Array.from(document.querySelectorAll(nodeSelector)).map((node, index) => ({
      index,
      message: node.matches('text.messageText'),
      label: (node.querySelector('.nodeLabel, text')?.textContent || node.textContent || `节点 ${index + 1}`).replace(/\s+/g, ' ').trim().slice(0, 70),
    }))
  }, [svg])
  const motion = useMotionPlayback(nodes.length, 2300)
  const selected = nodes[motion.step]
  const isSequence = nodes.some(node => node.message)
  const toolbar = nodes.length > 1 ? <div className="guide-diagram-tour" aria-label={`${title}的节点导览`}>
    <div className="guide-diagram-tour-label"><span className={motion.playing ? 'is-playing' : ''} />{isSequence ? '消息导览' : '节点导览'}<small>{isSequence ? '示例消息 · 非实时请求' : '图示阅读 · 非执行顺序'}</small></div>
    <div className="guide-diagram-tour-actions">
      <button type="button" disabled={motion.step === 0} aria-label="上一个图表节点" onClick={() => motion.select(motion.step - 1)}><ArrowLeftIcon /></button>
      <select aria-label="选择图表节点" value={motion.step} onChange={event => motion.select(Number(event.target.value))}>{nodes.map(node => <option value={node.index} key={node.index}>{String(node.index + 1).padStart(2, '0')} · {node.label}</option>)}</select>
      <button type="button" disabled={motion.step === nodes.length - 1} aria-label="下一个图表节点" onClick={() => motion.select(motion.step + 1)}><ArrowRightIcon /></button>
      <button className="guide-diagram-tour-play" type="button" disabled={motion.reducedMotion} aria-pressed={motion.requested && !motion.reducedMotion} title={motion.reducedMotion ? '已遵循系统减少动态效果设置，可手动选择节点' : undefined} onClick={motion.toggle}>{motion.requested && !motion.reducedMotion ? <PauseIcon /> : <PlayIcon />}{motion.reducedMotion ? '手动浏览' : motion.requested ? '暂停' : '播放'}</button>
    </div>
    <div className="guide-diagram-tour-progress" aria-hidden="true">{nodes.map(node => <i key={node.index} className={node.index === motion.step ? 'is-current' : node.index < motion.step ? 'is-read' : ''} />)}</div>
  </div> : undefined
  return <section ref={motion.ref} className="guide-animated-diagram" aria-label={title}>
    <GuideFigure title={title} toolbar={toolbar}><MermaidCanvas svg={svg} selected={motion.step} playing={motion.playing} /></GuideFigure>
    {selected && <p className="guide-diagram-tour-caption" aria-live={motion.playing ? 'off' : 'polite'}><span>{motion.step + 1} / {nodes.length}</span>{selected.label}</p>}
  </section>
}
