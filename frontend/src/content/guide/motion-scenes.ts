export type LabKind = 'chunks' | 'vectors' | 'retrieval' | 'stream' | 'agent'
export interface LabScene { kind: LabKind; title: string; description: string; planned?: boolean }

// Keep experiments that add a distinct interaction to their chapter. General
// process overviews live in the chapter diagrams, atlas and milestone map.
export const chapterScenes: Record<string, LabScene> = {
  'rag-concepts': { kind: 'vectors', title: '相近的含义，如何被找到', description: '切换示例问题，看相近知识在语义空间中被关联。' },
  ingestion: { kind: 'chunks', title: '亲手移动一次分块窗口', description: '调整窗口和重叠，观察片段边界如何变化。示例单位为词组，不是真实 tokenizer 结果。' },
  retrieval: { kind: 'retrieval', title: '从候选片段，到回答依据', description: '改变 Top K 与重排选项，对比入选片段与排序变化。' },
  interface: { kind: 'stream', title: '让一条 SSE 响应逐段展开', description: '播放 metadata、delta 与 done，观察证据和文本如何到达界面。' },
  langgraph: { kind: 'agent', title: '让工作流在条件之间流动', description: '切换证据场景，点击同一条链路查看分支、节点输入输出与恢复边界。', planned: true },
}
