export type LabKind = 'chunks' | 'vectors' | 'retrieval' | 'pipeline' | 'stream' | 'agent'
export interface LabScene { kind: LabKind; title: string; description: string; planned?: boolean; stages?: string[] }

export const chapterScenes: Record<string, LabScene> = {
  overview: { kind: 'pipeline', title: '一份资料，如何变成一次回答', description: '点击节点或播放过程，观察数据在模块之间的传递。' },
  'visual-atlas': { kind: 'pipeline', title: '让系统关系沿着数据展开', description: '先沿主链路看数据流，再用下方图谱探索模块关系。' },
  progress: { kind: 'agent', title: '从可运行，到可交付', description: '沿建设路径理解各阶段的依赖，演示不会改变项目进展。', planned: true, stages: ['可运行基线', '可靠性与证据', '知识工程', 'Agent 编排', '评测与交付'] },
  'rag-concepts': { kind: 'vectors', title: '相近的含义，如何被找到', description: '切换示例问题，看相近知识在语义空间中被关联。' },
  'quick-start': { kind: 'pipeline', title: '从第一次上传开始', description: '按步骤预览第一次使用知识库的完整过程。' },
  architecture: { kind: 'pipeline', title: '看见请求穿过整个系统', description: '沿前端、接口、检索和模型节点，追踪请求与响应。' },
  ingestion: { kind: 'chunks', title: '亲手移动一次分块窗口', description: '调整窗口和重叠，观察片段边界如何变化。示例单位为词组，不是真实 tokenizer 结果。' },
  retrieval: { kind: 'retrieval', title: '从候选片段，到回答依据', description: '改变 Top K 与重排选项，对比入选片段与排序变化。' },
  storage: { kind: 'vectors', title: '向量存储里的邻近关系', description: '二维位置用于解释语义关系，不是实际向量的降维结果。' },
  interface: { kind: 'stream', title: '让一条 SSE 响应逐段展开', description: '播放 metadata、delta 与 done，观察证据和文本如何到达界面。' },
  operations: { kind: 'pipeline', title: '沿着请求定位服务问题', description: '逐站查看运行链路，理解服务之间的依赖。', stages: ['浏览器', '前端代理', 'FastAPI', 'Qdrant', '模型接口', '返回结果'] },
  roadmap: { kind: 'agent', title: '沿依赖推进，而不是同时开工', description: '以动画串起建设阶段；实际完成情况以下方里程碑为准。', planned: true, stages: ['可靠性', '知识工程', 'Agent', '智能问数', '企业交付'] },
  langgraph: { kind: 'agent', title: '让工作流在条件之间流动', description: '切换证据充分与不足两种场景，观察分支和有限次补检索。', planned: true },
  enterprise: { kind: 'agent', title: '从一个问题，到受控的交付', description: '逐步理解企业能力的依赖；以下为建设规划示意。', planned: true, stages: ['身份与权限', '知识范围', '任务编排', '证据检查', '审计交付'] },
  'knowledge-platform': { kind: 'chunks', title: '知识片段如何保留上下文', description: '通过滑动窗口实验，观察分块粒度与上下文衔接。' },
  'data-agent': { kind: 'agent', title: '让自然语言走向受控查询', description: '观察查询规划的各个检查点，示意不会执行 SQL。', planned: true, stages: ['理解问题', '匹配元数据', '生成 SQL', '权限与校验', '结果解释'] },
  'quality-operations': { kind: 'retrieval', title: '把召回和排序放在一起比较', description: '用固定样本观察 Top K 和重排的作用，分数不代表正确率。' },
  'learning-atlas': { kind: 'agent', title: '沿一条能力路径持续生长', description: '点击节点查看能力路径；以下为学习与实践规划。', planned: true, stages: ['RAG 基础', '工具与编排', '智能问数', '深度研搜', '模型优化'] },
  'deep-research': { kind: 'agent', title: '让研究任务形成证据闭环', description: '从分解到交付，逐步预览研究工作流。', planned: true, stages: ['限定研究范围', '主智能体分派', '专家取证', '证据与冲突核对', '报告与文件交付'] },
  'model-tuning': { kind: 'agent', title: '让一次实验成为可比较的结果', description: '按顺序理解实验阶段；不会启动训练或生成评测指标。', planned: true, stages: ['基线评测', '准备数据', 'LoRA 训练', '保留集评估', '导出部署'] },
  'project-story': { kind: 'pipeline', title: '用数据链路讲清这个项目', description: '从资料进入系统开始，把业务、架构与回答依据连成一条线。' },
}
