import type { KnowledgeObject } from '../../components/guide/KnowledgeScene'

export interface ProjectCapability {
  id: string
  title: string
  object: KnowledgeObject
  tags: string[]
  description: string
  features: string[]
  boundary: string
  chapter: string
  action?: { label: string; href: string }
  milestone?: string
}
export interface CapabilityGroup { title: string; subtitle: string; items: ProjectCapability[] }

// Product scope reviewed against the existing guide and P0–P8 milestone records.
// These are capability groups, not task counts or a percentage of completion.
export const currentCapabilityGroups: CapabilityGroup[] = [
  { title: '知识入库', subtitle: '从原始资料到知识片段', items: [
    { id: 'import', title: '多格式文档导入', object: 'document', tags: ['PDF / Word', 'TXT / Markdown', '文本清洗'], description: '把日常资料带进知识库，统一为后续可处理的文本。', features: ['支持 PDF、DOCX、TXT、Markdown 四种文件格式', '文件类型校验、原始文件保存与文档 ID', 'PDF 自动识别图片文字与图意，按页保留来源', '上传时配置分块参数，模型使用 API 默认服务'], boundary: 'PDF 自动识别截图、扫描页和图片表格，需要支持图片输入的视觉模型；DOCX 内嵌图片暂不支持。', chapter: '/guide/ingestion', action: { label: '导入文档', href: '/' } },
    { id: 'chunk', title: '解析与智能分块', object: 'chunks', tags: ['Token 窗口', '重叠上下文', 'LLM 语义分块'], description: '把长文本切成可检索片段，兼顾片段粒度与相邻内容的衔接。', features: ['按 token 计数的滑动窗口分块', '窗口大小与 overlap 参数配置', '基于聊天模型的语义分块', '分块内容预览与导出'], boundary: 'PDF 已按页和长页分批；其他格式语义模式仍有 8000 字符限制，混合模式二次裁剪待补齐。', chapter: '/guide/ingestion' },
  ] },
  { title: '检索与回答', subtitle: '让问题连接到参考资料', items: [
    { id: 'index', title: '向量化与语义索引', object: 'database', tags: ['Embedding', 'Qdrant / HNSW', '1536 / 1024 维'], description: '为片段建立语义坐标，持久保存文档信息与向量数据。', features: ['OpenAI 1536 维与百炼 1024 维向量空间', '向量接口预检、批量向量化与维度校验', 'Qdrant 文档目录、分块 payload 与 HNSW 索引', '先写分块再发布文档，按已发布文档过滤召回'], boundary: '问题与文档必须在同一向量空间；不同服务商的集合分别检索。', chapter: '/guide/storage' },
    { id: 'answer', title: '有据检索与流式问答', object: 'answer', tags: ['Cosine / Top K', 'LLM 重排', 'SSE 流式回答'], description: '先找相关片段，再基于参考资料组织回答，过程与依据都可以展开查看。', features: ['问题向量化、余弦相似度检索与 Top K 配置', '可选 LLM 相关性重排', '基于召回内容构建上下文与提示词', 'metadata → delta → done 流式文本交付', '展开查看召回片段、相似度与实际提示词'], boundary: '重排失败时保留召回顺序；精确页码引用与后端多轮记忆尚未实现。', chapter: '/guide/retrieval', action: { label: '开始知识问答', href: '/chat' } },
  ] },
  { title: '知识工作台', subtitle: '管理资料与模型接入', items: [
    { id: 'documents', title: '文档管理与数据预览', object: 'document', tags: ['文档列表', '分块 / 向量详情', '导出与删除'], description: '从文档列表进入内容和向量详情，核对实际入库的数据。', features: ['文档列表、处理状态与分块数量', '文档分块详情与向量预览', '分块结果导出', '文档及其关联分块删除'], boundary: '当前以单个知识库使用为主，尚无文档版本和多知识库工作流。', chapter: '/guide/storage', action: { label: '查看文档库', href: '/documents' } },
    { id: 'models', title: '模型与 API 配置', object: 'agent', tags: ['OpenAI 兼容', '百炼', '上传 / 回答模型'], description: '集中设置默认模型，问答可随时切换回答模型。', features: ['OpenAI 兼容服务与百炼接入', 'API Key、基础地址和模型配置', '上传沿用默认模型，新对话默认继承并支持切换', '按服务商使用对应 Embedding 模型'], boundary: '切换聊天模型属于推理配置；更换向量空间需要重新建立相应索引。', chapter: '/guide/interface', action: { label: '配置模型', href: '/settings' } },
  ] },
  { title: '应用与运行', subtitle: '连起界面、接口和部署', items: [
    { id: 'workspace', title: '应用工作空间', object: 'stream', tags: ['知识库概况', '本地聊天记录', '项目图解'], description: '在同一个工作空间完成导入、问答、资料查看与项目学习。', features: ['工作台文档数、分块数与已完成文档统计', '浏览器聊天记录与问答界面', '明暗主题、功能搜索与响应式导航', '项目手册、交互实验、系统图谱与建设进展图'], boundary: '统计来自文档列表；效果、耗时和真实用量指标尚待接入。', chapter: '/guide/interface', action: { label: '打开工作台', href: '/dashboard' } },
    { id: 'engineering', title: '全栈接口与部署基础', object: 'database', tags: ['React / FastAPI', 'Docker Compose', '测试与排错'], description: '通过前后端接口连接模型、文件与向量库，提供可运行的项目基线。', features: ['React 页面、FastAPI 文档与问答接口', '模型和向量接口错误反馈', 'Docker Compose 与服务运行配置', '已有 API 回归、数据库集成测试与排错文档'], boundary: '现有运行配置与测试基础，后续仍需完善持续集成、追踪和备份恢复。', chapter: '/guide/operations' },
  ] },
]

export const plannedCapabilityGroups: CapabilityGroup[] = [
  { title: '知识工程', subtitle: '让知识长期可维护', items: [
    { id: 'reliability', title: '可靠性与来源证据', object: 'search', tags: ['长文全覆盖', '引用定位', '降级可见'], description: '优先补齐当前链路边界，让失败可解释、回答可追溯。', features: ['长文和混合分块边界修复', '回退参数保留、失败清理与重试反馈', '来源元数据、片段预览与引用核对', '重排降级状态与首批评测样本'], boundary: '下一步优先，仍属于待建设能力。', chapter: '/guide/roadmap', milestone: 'P1' },
    { id: 'lifecycle', title: '多知识库与文档生命周期', object: 'document', tags: ['多知识库', '版本与队列', '索引重建'], description: '从一次性上传，扩展为有版本、可发布、可恢复的知识资产。', features: ['知识库工作台与文档版本', '后台导入任务、队列与失败重试', '索引发布、撤回与受控重建', '任务幂等、配置和 Embedding 版本记录'], boundary: '依赖可靠的来源链路，并同步设计对象归属与访问范围。', chapter: '/guide/knowledge-platform', milestone: 'P2' },
    { id: 'hybrid', title: '混合检索与上下文优化', object: 'database', tags: ['关键词 + 向量', 'RRF 融合', '上下文预算'], description: '同时处理精确术语与语义表达，用对照实验改善证据质量。', features: ['关键词与向量双通路召回', 'RRF 融合、去重与相关性重排', '上下文 token 预算与策略版本', '候选、融合、重排与最终证据对比'], boundary: '现有系统仍使用单路向量召回，需用固定评测集验证新策略。', chapter: '/guide/knowledge-platform', milestone: 'P3' },
  ] },
  { title: 'Agent 与业务', subtitle: '从固定链路到任务执行', items: [
    { id: 'orchestration', title: 'LangGraph 与服务端会话', object: 'agent', tags: ['状态与分支', '多轮上下文', 'Checkpoint'], description: '把检索和生成组织为有状态、可观察、可恢复的执行流程。', features: ['State / Context、条件分支与有限补检索', '服务端会话、历史裁剪与会话隔离', '检查点、人工中断和恢复', '节点进度、超时、取消与一致终态'], boundary: '浏览器现有聊天记录不等于后端会话记忆；图编排尚未接入。', chapter: '/guide/langgraph', milestone: 'P4' },
    { id: 'tools', title: '工具协议与能力扩展', object: 'chunks', tags: ['Tools / MCP', 'A2A', 'Skills'], description: '用明确的调用契约连接外部能力，逐步验证 Agent 的工具执行边界。', features: ['工具发现、参数校验与结果观察', 'MCP 工具接入与认证边界', 'A2A 跨 Agent 协作实验', 'Skills 能力包与按需上下文加载'], boundary: '属于长期能力拓展，协议接入仍需项目级授权和错误处理。', chapter: '/guide/learning-atlas' },
    { id: 'data', title: '元数据知识库与智能问数', object: 'search', tags: ['Schema / 指标', 'NL2SQL', '表格与图表'], description: '让自然语言连接业务口径和数据结构，交付可核对的数据结果。', features: ['表、字段、指标、关系与取值元数据', '多路召回、口径精筛与上下文合并', 'SQL 生成、只读校验与有限修正', 'SQL 预览、结果表格和数据图表'], boundary: '尚未执行业务问数；先用教学数据验证权限、口径与查询正确性。', chapter: '/guide/data-agent', milestone: 'P5' },
  ] },
  { title: '长期 AI 拓展', subtitle: '扩展资料、研究与模型能力', items: [
    { id: 'multimodal', title: '多模态知识深化', object: 'document', tags: ['扫描件 OCR', '图文 / 表格', '结构化解析'], description: '让扫描文档和复杂图文也能保留可检索的结构与来源。', features: ['扫描 PDF 的文字识别', '图文、表格与版面结构提取', '页码和位置元数据保留', '难样本解析与下游检索质量核对'], boundary: 'PDF 已支持自动图片理解与页码；此处规划 DOCX 图片、精确版面坐标、图像向量及难样本质量评测。', chapter: '/guide/learning-atlas' },
    { id: 'research', title: '深度研搜与多智能体', object: 'answer', tags: ['主子任务', '证据与冲突', '报告交付'], description: '围绕研究目标组织多来源证据，完成可回溯的报告与文件交付。', features: ['研究规划、专家分派与上下文隔离', '网络、内部知识与只读数据取证', '证据合并、来源记录和冲突核对', '任务预算、取消、实时事件与报告产物'], boundary: '属于长期扩展，应先验收独立子能力，再组合研究流程。', chapter: '/guide/deep-research' },
    { id: 'tuning', title: '模型调试、微调与推理', object: 'agent', tags: ['SFT / LoRA', '独立评估', '本地推理'], description: '围绕固定任务建立基线，比较训练、导出和独立推理后的实际效果。', features: ['Prompt 基线、数据清洗与训练测试划分', 'SFT、LoRA / QLoRA 与资源约束实验', '基座、Adapter 与导出后效果对比', 'vLLM、Ollama、Xinference 推理与接口验证'], boundary: '当前没有训练产物；模型切换与接口接入不代表完成微调。', chapter: '/guide/model-tuning' },
  ] },
  { title: '治理与交付', subtitle: '面向真实多人使用', items: [
    { id: 'access', title: '身份、权限与访问治理', object: 'database', tags: ['用户 / 角色', '知识库授权', '审计与隔离'], description: '让知识、数据和工具的访问范围都由服务端明确执行。', features: ['登录、成员、角色与对象级权限', '各召回通路、引用、下载的范围过滤', 'SQL 数据范围与工具白名单', '关键操作审计、敏感信息与注入防护'], boundary: '真实多人使用前须完成跨用户、跨知识库及直接 API 访问验证。', chapter: '/guide/quality-operations', milestone: 'P6' },
    { id: 'evaluation', title: '质量评测与运行观测', object: 'search', tags: ['回归集', 'Trace / 耗时', '成本与反馈'], description: '通过可重复的评测与运行记录，定位问题并比较每个版本的收益。', features: ['检索与回答回归集、离线评测和人工复核', '结构化日志、trace ID 与节点耗时', '真实用量、延迟、配额与成本统计', '用户反馈、模型 / Prompt / 数据版本对照'], boundary: '已有工程测试基础，完整评测平台和真实运行指标尚待建设。', chapter: '/guide/quality-operations', milestone: 'P7' },
    { id: 'delivery', title: '持续集成、发布与恢复', object: 'stream', tags: ['CI / 回归', '备份与回滚', '独立环境交付'], description: '把演示项目扩展为可部署、可恢复、可持续维护的交付版本。', features: ['CI 与发布前回归、数据库迁移', '备份恢复演练与发布回滚', '独立环境启动、运行手册与试用反馈', '关键操作、错误、空态和移动端验收'], boundary: '已有 Docker 配置，完整发布治理与恢复演练仍在规划。', chapter: '/guide/operations', milestone: 'P8' },
  ] },
]
