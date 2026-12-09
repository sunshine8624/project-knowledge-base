import { projectMilestones, type MilestoneStatus } from './progress'

export type AtlasAvailability = 'current' | 'next' | 'planned' | 'mixed'

export interface AtlasNode {
  id: string
  name: string
  graphLabel?: string
  summary: string
  responsibility: string
  boundary: string
  link: string
  milestoneId?: string
  children?: AtlasNode[]
}

export interface AtlasRelation { source: string; target: string; label: string }

export const atlasAvailability: Record<AtlasAvailability, { label: string; color: string; background: string }> = {
  current: { label: '当前实现', color: '#087f7d', background: '#e7f8f5' },
  next: { label: '下一步优先', color: '#a65d04', background: '#fff3dd' },
  planned: { label: '后续规划', color: '#5b6cff', background: '#eef0ff' },
  mixed: { label: '已有基础 · 继续建设', color: '#7252bf', background: '#f2edff' },
}

// Module status follows the shared milestone records; the descriptions qualify its actual scope.
export function getAtlasAvailability(node: AtlasNode): AtlasAvailability {
  if (node.children?.length) {
    const states = node.children.map(getAtlasAvailability)
    if (states.every(state => state === 'current')) return 'current'
    if (states.some(state => state === 'current' || state === 'mixed')) return 'mixed'
    return states.includes('next') ? 'next' : 'planned'
  }
  const status = projectMilestones.find(item => item.id === node.milestoneId)?.status
  return status === 'completed' ? 'current' : status === 'next' ? 'next' : 'planned'
}

export const systemNodes: AtlasNode[] = [
  { id: 'react', name: 'React 工作台', graphLabel: 'React\n工作台', milestoneId: 'P0', summary: '使用者进入知识系统的界面。', responsibility: '负责文档上传、文档详情、模型选择、流式问答和项目文档入口。', boundary: '当前没有用户登录、多知识库管理或服务端会话列表。', link: '/guide/interface' },
  { id: 'api', name: 'FastAPI 服务', graphLabel: 'FastAPI\n服务', milestoneId: 'P0', summary: '连接页面操作、模型服务和数据库。', responsibility: '接收上传、文档查询、配置和问答请求，并组织现有处理链路。', boundary: '图中连线表示逻辑职责；模型与数据访问实际由后端服务编排。', link: '/guide/architecture' },
  { id: 'parsing', name: '解析与分块', graphLabel: '解析与\n分块', milestoneId: 'P0', summary: '把原始文件转换为有序的可检索片段。', responsibility: '提取 PDF、DOCX、TXT、Markdown 文本，PDF 另自动识别截图与扫描页并按页保留来源。', boundary: 'PDF 已支持视觉转录并按页分批；其他格式语义分块仍有 8000 字符限制，DOCX 图片与混合裁剪待完善。', link: '/guide/ingestion' },
  { id: 'embedding', name: 'Embedding', graphLabel: 'Embedding\n向量化', milestoneId: 'P0', summary: '把文档片段和问题转换到对应向量空间。', responsibility: '调用服务商的向量模型，校验维度与批次结果，供向量入库和查询使用。', boundary: '向量模型与聊天模型职责不同；查询需使用与入库一致的向量空间。', link: '/guide/retrieval' },
  { id: 'qdrant', name: 'Qdrant', graphLabel: 'Qdrant\n语义索引', milestoneId: 'P0', summary: '持久保存文档、分块和语义向量。', responsibility: '先写分块再发布文档，按已发布文档过滤，使用 HNSW 和余弦相似度检索。', boundary: '数据库保存元数据和向量；原始文件与导出文件在文件存储中。', link: '/guide/storage' },
  { id: 'llm', name: 'LLM 生成与重排', graphLabel: 'LLM\n生成 / 重排', milestoneId: 'P0', summary: '根据参考资料组织答案，并按开关尝试重排。', responsibility: '接收当前问题与召回内容，输出回答；语义分块也会调用聊天模型。', boundary: '当前重排失败会保留原排序；提示词约束不保证答案一定正确。', link: '/guide/retrieval' },
  { id: 'sse', name: 'SSE 流式交付', graphLabel: 'SSE\n流式交付', milestoneId: 'P0', summary: '让检索详情和回答文本逐步回到页面。', responsibility: '通过 metadata、delta、done 等事件交付检索信息与回答。', boundary: '现有流式输出不是未来 Agent 的完整节点进度协议。', link: '/guide/interface' },
  { id: 'graph', name: 'LangGraph 编排', graphLabel: 'LangGraph\n编排', milestoneId: 'P4', summary: '计划把固定 RAG 链路组织成有状态的节点执行。', responsibility: '管理 State、条件边、有限补检索、检查点和可观察的运行终态。', boundary: '尚未接入；先统一查询服务，再验证接入前后的结果。', link: '/guide/langgraph' },
  { id: 'session', name: '服务端会话', graphLabel: '服务端\n会话', milestoneId: 'P4', summary: '计划让多轮追问拥有可管理的后端上下文。', responsibility: '保存会话、裁剪历史，并与图执行、恢复和取消建立一致边界。', boundary: '当前只保留浏览器聊天记录，历史不会随下一次问题发送至后端。', link: '/guide/langgraph' },
  { id: 'knowledge', name: '知识工程', graphLabel: '知识\n工程', milestoneId: 'P2', summary: '计划把单次上传扩展为可维护的知识资产。', responsibility: '建立知识库、文档版本、导入任务、来源定位与索引生命周期。', boundary: '尚无多知识库、发布撤回或版本重建流程。', link: '/guide/knowledge-platform' },
  { id: 'data-agent', name: '元数据与问数', graphLabel: '元数据\n智能问数', milestoneId: 'P5', summary: '计划利用业务口径和数据结构生成受控查询。', responsibility: '采集表、字段、关系、指标和取值，召回上下文并校验只读 SQL。', boundary: '尚未实现 NL2SQL；先用教学数据验证，再考虑真实业务接入。', link: '/guide/data-agent' },
  { id: 'research', name: '深度研搜', graphLabel: '深度\n研搜', summary: '计划围绕研究任务组合多来源证据。', responsibility: '按需调度网络、内部 RAG 和只读数据子能力，核对冲突并交付报告。', boundary: '属于长期扩展，未纳入当前九个阶段的完成计数。', link: '/guide/deep-research' },
  { id: 'tuning', name: '模型调试与微调', graphLabel: '模型调试\n与微调', summary: '计划针对固定任务验证数据与模型优化。', responsibility: '建立 Prompt 基线、准备训练数据，比较 LoRA 等实验及导出后效果。', boundary: '尚未训练模型；微调不能替代最新业务知识的检索。', link: '/guide/model-tuning' },
  { id: 'access', name: '身份与权限', graphLabel: '身份\n与权限', milestoneId: 'P6', summary: '计划在所有数据和工具入口执行访问控制。', responsibility: '管理用户与对象权限，约束召回、引用、SQL、下载和审计。', boundary: '真实多人试用前必须验证；隐藏前端入口不能代替服务端授权。', link: '/guide/quality-operations#身份与数据访问' },
  { id: 'quality', name: '评测与交付', graphLabel: '评测\n与交付', milestoneId: 'P7', summary: '计划用可复现的指标和工程记录支撑改进。', responsibility: '建设回归集、请求追踪、真实用量记录、发布与恢复验证。', boundary: '已有部分测试和 Docker 运行配置；完整评测与治理平台尚未建立。', link: '/guide/quality-operations' },
]

export const systemRelations: AtlasRelation[] = [
  { source: 'react', target: 'api', label: '请求' },
  { source: 'api', target: 'parsing', label: '上传处理' },
  { source: 'parsing', target: 'embedding', label: '文本片段' },
  { source: 'embedding', target: 'qdrant', label: '向量数据' },
  { source: 'api', target: 'embedding', label: '问题向量化' },
  { source: 'api', target: 'qdrant', label: '语义检索' },
  { source: 'api', target: 'llm', label: '问题与证据' },
  { source: 'llm', target: 'sse', label: '回答片段' },
  { source: 'sse', target: 'react', label: '流式展示' },
  { source: 'api', target: 'graph', label: '计划接入' },
  { source: 'graph', target: 'session', label: '状态与历史' },
  { source: 'graph', target: 'qdrant', label: '复用检索' },
  { source: 'knowledge', target: 'parsing', label: '文档生命周期' },
  { source: 'knowledge', target: 'qdrant', label: '索引版本' },
  { source: 'graph', target: 'data-agent', label: '问数子流程' },
  { source: 'research', target: 'graph', label: '任务组织' },
  { source: 'research', target: 'knowledge', label: '内部证据' },
  { source: 'research', target: 'data-agent', label: '数据证据' },
  { source: 'tuning', target: 'llm', label: '任务效果对照' },
  { source: 'access', target: 'api', label: '访问控制' },
  { source: 'access', target: 'qdrant', label: '检索过滤' },
  { source: 'quality', target: 'graph', label: '评测与追踪' },
]

const leaf = (id: string, name: string, summary: string, responsibility: string, boundary: string, link: string, milestoneId?: string): AtlasNode => ({ id, name, summary, responsibility, boundary, link, milestoneId })

export const knowledgeTree: AtlasNode = {
  id: 'knowledge-root', name: '全栈 AI 能力地图', summary: '把技术知识连接到本项目可交付的能力。', responsibility: '沿着框架、知识、数据、研究、模型与工程六条学习线，建立小实验、验收和证据。', boundary: '这是知识与建设范围；不表达个人熟练度或学习完成率。', link: '/guide/learning-atlas',
  children: [
    { id: 'frameworks', name: '核心开发框架', summary: '从模型调用走到可控制的执行流程。', responsibility: '先理解输入输出与组合，再引入图状态、工具协议与恢复。', boundary: '当前 RAG 使用直接 SDK；框架接入尚在规划。', link: '/guide/learning-atlas', children: [
      leaf('model-io', 'Model I/O · LCEL', '统一消息、模板、结构化输出和链式组合。', '比较 Runnable 的同步、异步、批量和流式调用，验证解析错误与取消。', '先保留直接 SDK 基线，再判断框架迁移收益。', '/guide/learning-atlas#langchain-把调用组织成可组合单元'),
      leaf('graph-state', 'State · Runtime', '理解图状态、节点、条件边与运行依赖。', '将检索服务封装为节点，设计 Reducer、边界和有界重试。', '图运行机制仍需小实验与故障验证。', '/guide/langgraph', 'P4'),
      leaf('graph-advanced', 'Checkpoint · HITL', '按需求加入检查点、人工中断与子图。', '验证恢复后状态一致、会话隔离，以及有副作用操作的幂等。', '检查点不自动提供全部长期记忆或任务持久化。', '/guide/learning-atlas#langgraph-让执行状态有边界', 'P4'),
      leaf('protocols', 'MCP · A2A · Skills', '区分工具协议、跨 Agent 协作与能力包。', '用只读工具和独立小实验验证发现、调用、认证与资源边界。', '协议接入不能替代项目权限与错误处理。', '/guide/learning-atlas#工具mcpa2a-与-skills-各有职责'),
    ] },
    { id: 'rag-engineering', name: 'RAG 与知识工程', summary: '从已有文档链路走向可维护的知识平台。', responsibility: '补齐解析、来源、版本、召回和上下文质量。', boundary: '基础已跑通，治理与混合检索仍是后续工作。', link: '/guide/knowledge-platform', children: [
      leaf('rag-ingestion', '解析 · 分块 · 入库', '把文档转换为可检索片段并写入数据库。', '已有格式解析、分块与向量写入，后续修复长文和混合模式边界。', '尚无 OCR；语义处理有 8000 字符限制。', '/guide/ingestion', 'P0'),
      leaf('rag-retrieval', '检索 · 重排 · 回答', '基于候选证据生成流式回答。', '已有余弦检索和可选 LLM 重排，可查看召回信息。', '重排降级与引用定位仍需完善。', '/guide/retrieval', 'P0'),
      leaf('rag-evidence', '可靠性与证据', '优先修复当前链路中的内容和状态问题。', '完成长文覆盖、失败清理、来源元数据与降级可见性。', '下一步建议优先级，不代表已经交付。', '/guide/roadmap#阶段一-可靠的-rag-基础', 'P1'),
      leaf('rag-lifecycle', '版本与任务生命周期', '让资料修订、删除和索引重建可追踪。', '建立知识库、DocumentVersion、IngestionJob 和索引发布机制。', '当前只有基础文档对象，没有版本工作流。', '/guide/knowledge-platform', 'P2'),
      leaf('rag-hybrid', '混合召回与评测', '结合术语精确匹配与语义相似表达。', '比较关键词、向量、RRF、精排和上下文预算的收益。', '同一数据集对照后再决定是否引入独立搜索服务。', '/guide/knowledge-platform#混合检索的目标链路', 'P3'),
      leaf('rag-multimodal', 'OCR 与多模态解析', 'PDF 已支持扫描件和图片表格识别，后续扩展更多格式与结构。', '用难样本文档核对解析质量、页码与下游召回。', 'PDF 已可用；DOCX 图片、精确版面坐标和图像向量仍待扩展。', '/guide/learning-atlas#推理文档解析与低代码对照'),
    ] },
    { id: 'structured-data', name: '元数据与智能问数', summary: '让数据查询具备业务语义与执行边界。', responsibility: '建立元数据、召回上下文、校验和结果交付。', boundary: '尚未实现 NL2SQL，先使用明确标注的教学数据。', link: '/guide/data-agent', children: [
      leaf('data-metadata', '表 · 字段 · 指标 · 取值', '建立可检索的业务口径与数据结构。', '同步 Schema、关系、指标定义与受控取值，为 SQL 生成提供依据。', '需要确认数据来源、刷新策略和访问范围。', '/guide/data-agent#四类知识分别回答什么', 'P5'),
      leaf('data-sql', 'SQL 生成与校验', '把候选 SQL 放进有界校验修正闭环。', '检查语法、对象、只读范围、超时与行数，修正后再次校验。', '可执行率不能代替业务正确率。', '/guide/data-agent#用-langgraph-组织问数', 'P5'),
      leaf('data-results', '表格 · 图表 · 口径', '把结构化数据交付成可核对的结果。', '展示 SQL、指标口径、结果表格与适合该数据的图形。', '图表来自实际查询结果，不制造业务数据。', '/guide/data-agent#前端交付同样重要', 'P5'),
    ] },
    { id: 'deep-research', name: '深度研搜与多智能体', summary: '用多来源证据完成一份研究交付。', responsibility: '拆解任务、隔离上下文、合并证据并生成文件。', boundary: '属于长期扩展；独立子能力通过验收后再组合。', link: '/guide/deep-research', children: [
      leaf('research-planning', '规划 · 子任务 · 上下文', '学习 DeepAgents 的任务与子智能体组织。', '让主智能体保留目标与证据索引，子智能体处理局部细节。', '上下文隔离不等同于权限隔离。', '/guide/deep-research#deepagents-的价值与上下文边界'),
      leaf('research-evidence', '证据合并与冲突核对', '对齐不同来源的日期、对象和指标定义。', '记录来源、原始摘录与结论对应关系，有限补查并保留未知项。', '多个转载网页不构成独立验证。', '/guide/deep-research#证据合并和冲突验证'),
      leaf('research-delivery', '预算 · 取消 · 报告', '把长任务交付到前端和受控文件空间。', '验证任务终态、资源预算、人工确认、Markdown 与 PDF 下载。', '当前 SSE 可以复用；按双向交互需求评估 WebSocket。', '/guide/deep-research#长任务管理-取消和预算要真实生效'),
    ] },
    { id: 'model-practice', name: '模型调试与微调', summary: '用固定任务检验数据与模型优化。', responsibility: '建立基线、训练实验、独立评测和推理验证。', boundary: '当前没有训练产物，不预先承诺效果提升。', link: '/guide/model-tuning', children: [
      leaf('model-baseline', 'Prompt 与数据基线', '先区分知识不足、格式错误和任务能力问题。', '冻结样本、模型和参数，准备训练验证测试划分。', '业务知识更新优先用知识库解决。', '/guide/model-tuning'),
      leaf('model-training', 'SFT · LoRA · QLoRA', '理解高效微调的数据与资源约束。', '完成短跑训练，核对日志、显存与 Adapter 产物。', '按兼容模型与硬件选择方案。', '/guide/model-tuning'),
      leaf('model-evaluation', '评测 · 导出 · vLLM', '验证训练结果能否稳定独立加载和服务。', '比较基座、Adapter 与导出后结果，核对格式和任务质量。', '导出或接口成功不等于效果合格。', '/guide/model-tuning'),
      leaf('model-local', 'Ollama · Xinference', '学习本地推理和独立模型服务。', '检查消息、流式、资源与 Embedding 维度，比较运行成本。', '更换向量模型需要重建对应索引。', '/guide/learning-atlas#推理文档解析与低代码对照'),
    ] },
    { id: 'delivery', name: '全栈交付与治理', summary: '让功能成为可部署、可验证的系统。', responsibility: '打通交互、接口、权限、观测、测试与恢复。', boundary: '已有基础前后端与 Docker 配置，企业治理继续建设。', link: '/guide/quality-operations', children: [
      leaf('delivery-interface', 'React · API · SSE', '现有全栈文档上传与问答入口。', '通过 FastAPI 和 SSE 连接知识管理、模型调用与页面交互。', '完善页面不意味着企业权限与运行平台已完成。', '/guide/interface', 'P0'),
      leaf('delivery-access', '身份与访问控制', '服务端约束数据、工具和下载范围。', '验证跨用户、跨知识库及直接 API 调用不能越权。', '真实多人试用前完成验证。', '/guide/quality-operations#身份与数据访问', 'P6'),
      leaf('delivery-observation', '评测 · 追踪 · 成本', '把效果、失败和实际用量记录下来。', '建立回归集、trace ID、节点耗时与版本对照。', '观测指标来自实际运行，估算必须标明。', '/guide/quality-operations', 'P7'),
      leaf('delivery-release', 'CI · 备份 · 恢复', '形成可重复部署与回退的交付流程。', '核对迁移、备份恢复、独立环境启动与发布记录。', '当前 Docker 配置不是完整发布治理平台。', '/guide/operations', 'P8'),
    ] },
  ],
}

export function flattenAtlas(node: AtlasNode): AtlasNode[] {
  return [node, ...(node.children || []).flatMap(flattenAtlas)]
}

export const milestoneChartColors: Record<MilestoneStatus, string> = {
  completed: '#0ea5a4', next: '#f0a43a', planned: '#dce1f8',
}
