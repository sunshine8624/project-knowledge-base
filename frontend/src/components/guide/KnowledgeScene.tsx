import { type CSSProperties } from 'react'
import '../../styles/knowledge-scene.css'

export type KnowledgeObject = 'document' | 'chunks' | 'database' | 'search' | 'answer' | 'stream' | 'agent'
export type KnowledgeStage = { title: string; label?: string; object: KnowledgeObject }

/** Small CSS solids keep the explanation sharp at every size without a WebGL loop. */
export function KnowledgeObject3D({ kind }: { kind: KnowledgeObject }) {
  return <span className={`knowledge-object is-${kind}`} aria-hidden="true">
    <span className="knowledge-object-shadow" />
    <span className="knowledge-object-solid">
      {kind === 'document' && <><i className="knowledge-paper is-back" /><i className="knowledge-paper is-middle" /><span className="knowledge-paper is-front"><b /><i /><i /><i /><i /><small>DOC</small></span></>}
      {kind === 'chunks' && [0, 1, 2].map(index => <span className="knowledge-chunk" key={index} style={{ '--object-index': index } as CSSProperties}><i /><i /><small>0{index + 1}</small></span>)}
      {kind === 'database' && <>{[0, 1, 2].map(index => <span className="knowledge-disk" key={index} style={{ '--object-index': index } as CSSProperties}><i /><b /></span>)}<span className="knowledge-database-scan" /></>}
      {kind === 'search' && <><span className="knowledge-search-grid">{Array.from({ length: 9 }, (_, index) => <i key={index} />)}</span><span className="knowledge-search-lens"><i /></span></>}
      {(kind === 'answer' || kind === 'agent') && <><span className="knowledge-ai-core"><i /><b>✦</b></span><i className="knowledge-ai-spark is-one" /><i className="knowledge-ai-spark is-two" /></>}
      {kind === 'stream' && <span className="knowledge-stream-card"><b /><span>{[0, 1, 2, 3].map(index => <i key={index} style={{ '--object-index': index } as CSSProperties} />)}</span><small>•••</small></span>}
    </span>
    <span className="knowledge-object-plinth"><i /></span>
  </span>
}

export default function KnowledgeScene({ stages, active, onSelect, playing, label = '选择数据流节点' }: {
  stages: KnowledgeStage[]
  active: number
  onSelect: (index: number) => void
  playing: boolean
  label?: string
}) {
  return <div className={`knowledge-scene ${playing ? 'is-playing' : ''}`} style={{ '--scene-count': stages.length, '--scene-play-state': playing ? 'running' : 'paused' } as CSSProperties}>
    <div className="knowledge-scene-floor" aria-hidden="true" />
    <div className="knowledge-scene-stages" role="group" aria-label={label}>
      {stages.map((stage, index) => <button type="button" key={`${stage.title}-${index}`} className={`knowledge-scene-stage ${active === index ? 'is-current' : ''} ${active > index ? 'is-passed' : ''}`} aria-pressed={active === index} onClick={() => onSelect(index)}>
        <span className="knowledge-scene-object"><KnowledgeObject3D kind={stage.object} /></span>
        <span className="knowledge-scene-number">{String(index + 1).padStart(2, '0')}<i /></span>
        <strong>{stage.title}</strong>
        {stage.label && <span className="knowledge-scene-label">{stage.label}</span>}
        {index < stages.length - 1 && <span className="knowledge-scene-wire" aria-hidden="true"><i /><b /><em /></span>}
      </button>)}
    </div>
  </div>
}
