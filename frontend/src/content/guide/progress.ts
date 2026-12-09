export type MilestoneStatus = 'completed' | 'next' | 'planned'

export interface ProjectMilestone {
  id: string
  title: string
  subtitle: string
  status: MilestoneStatus
  outcome: string
  frontend: string
  backend: string
  intelligence: string
  acceptance: string[]
  evidence: { label: string; href: string }[]
  dependency: string
  chapter: string
}

// Reviewed against the repository. This is editorial project status, not runtime telemetry.
export const progressReviewedAt = '2026-12-09'
export const milestoneStatus = {
  completed: { label: '基线已完成', short: '已完成' },
  next: { label: '下一步优先', short: '下一步' },
  planned: { label: '后续规划', short: '规划' },
} satisfies Record<MilestoneStatus, { label: string; short: string }>

export const projectMilestones: ProjectMilestone[] = [
  {
    id: 'P0', title: '文档 RAG 基线', subtitle: '从文档到流式回答', status: 'completed',
    outcome: '上传资料、建立向量索引、检索片段并生成回答，形成第一条可运行的全栈链路。',
    frontend: '文档上传、图片识别进度、PDF 原图与转录核对、分块与向量详情、流式问答、模型配置。',
    backend: 'FastAPI 接口、PDF 文本与图片解析、页码来源、Qdrant 分块发布、文件清理与 Docker 部署配置。',
    intelligence: 'PDF 自动 OCR 与图片理解、Embedding、Qdrant 余弦检索、可选 LLM 重排与参考资料提示词。',
    acceptance: ['可完成上传 → 文档详情 → 检索 → 流式回答的操作路径。', '保留当前长文分块、引用和重排降级等边界，进入 P1 修复。'],
    evidence: [{ label: '当前架构', href: '/guide/architecture' }, { label: '存储与发布', href: '/guide/storage' }, { label: '已有测试与运行方式', href: '/guide/operations' }],
    dependency: '当前代码基线；不代表后续企业化能力已完成。', chapter: '/guide/overview',
  },
  {
    id: 'P1', title: '可靠性与证据', subtitle: '先让现有链路可信', status: 'next',
    outcome: '修复已知内容丢失与静默降级问题，让答案能追溯、失败能解释。',
    frontend: '来源片段预览、明确的降级提示、上传失败与重试反馈。',
    backend: '长文全覆盖、混合分块裁剪、回退参数保留、来源元数据与失败清理。',
    intelligence: '建立首批含无答案问题的评测样本，记录当前召回和回答基线。',
    acceptance: ['长文后半部分可检索；故障回退符合用户设置。', '能核对回答依据；重排失败可见且不伪装为成功。'],
    evidence: [], dependency: '基于 P0；这是建议优先级，尚未标记为开发完成。', chapter: '/guide/roadmap#阶段一-可靠的-rag-基础',
  },
  {
    id: 'P2', title: '知识管理工作台', subtitle: '资料成为可维护资产', status: 'planned',
    outcome: '把单次上传扩展为知识库、文档版本、后台任务与索引的完整生命周期。',
    frontend: '知识库工作台、导入队列、版本详情、失败重试、发布与撤回。',
    backend: 'KnowledgeBase、DocumentVersion、IngestionJob、迁移脚本和任务幂等。',
    intelligence: '保存解析与分块配置、Embedding 版本，支持受控重建索引。',
    acceptance: ['重复导入、修订和删除不会留下可检索的失效片段。', '任务重启或重试后结果一致，前端显示真实状态。'],
    evidence: [], dependency: 'P1 来源链路；访问范围与 P6 同时设计。', chapter: '/guide/knowledge-platform',
  },
  {
    id: 'P3', title: '混合检索与评测', subtitle: '用实验改善回答质量', status: 'planned',
    outcome: '解决精确术语与语义表达的召回差异，验证每项检索改动的实际收益。',
    frontend: '候选、融合、重排、最终证据的对比视图和反馈入口。',
    backend: '关键词与向量通路、RRF 融合、去重、上下文预算与检索策略版本。',
    intelligence: '固定数据集比较 Recall@K、证据命中、回答依据、延迟与成本。',
    acceptance: ['同一评测集可复现基线和新策略的差异。', '无答案、精确编号与同义问题各有案例和失败分析。'],
    evidence: [], dependency: 'P1 评测样本、P2 可追踪的数据与索引版本。', chapter: '/guide/knowledge-platform#混合检索的目标链路',
  },
  {
    id: 'P4', title: 'LangGraph 与会话', subtitle: '从固定链路到有状态执行', status: 'planned',
    outcome: '复用检索服务，支持可见的节点执行、有限补检索和服务端多轮上下文。',
    frontend: '节点进度、运行错误、取消操作、会话列表与上下文说明。',
    backend: 'QueryService、类型化 SSE 事件、会话存储、trace ID 和超时取消。',
    intelligence: 'State / Context、证据分支、有界重试，按恢复需求接入 checkpoint。',
    acceptance: ['成功、失败、取消均产生一致的终态，重试不无限循环。', '不同会话互不混用，追问能正确使用后端历史。'],
    evidence: [], dependency: '稳定的 P1 / P3 服务接口，先保持接入前后的结果可比较。', chapter: '/guide/langgraph',
  },
  {
    id: 'P5', title: '元数据与智能问数', subtitle: '知识与业务数据连接', status: 'planned',
    outcome: '在明确的教学业务场景中，让用户查询指标，看到可核对的表格与口径。',
    frontend: '问数入口、指标说明、SQL 预览、结果表格与适合数据的图表。',
    backend: 'Schema / 指标 / 关系 / 取值元数据、同步任务、受限只读查询接口。',
    intelligence: '多路元数据召回、SQL 生成、校验、有限修正、再次校验与执行。',
    acceptance: ['典型问题与人工 SQL 对照，核对关联关系和指标口径。', '拒绝越权、写操作和资源超限；错误修正有次数上限。'],
    evidence: [], dependency: 'P4 图编排；只读和权限边界必须在执行前落实。', chapter: '/guide/data-agent',
  },
  {
    id: 'P6', title: '身份与访问治理', subtitle: '为真实多人使用设边界', status: 'planned',
    outcome: '让不同角色访问自己的知识与数据，并使关键操作可审计。',
    frontend: '登录、成员与角色、知识库授权、无权访问状态与审计查询。',
    backend: '服务端身份、对象级授权、所有召回通路过滤、SQL 数据范围和审计。',
    intelligence: '工具白名单、敏感信息控制、提示注入案例与输出访问检查。',
    acceptance: ['跨用户、跨知识库、直接调用 API 均不能越权。', '权限撤回后检索与引用同时失效，关键操作有记录。'],
    evidence: [], dependency: '从 P2 起设计对象归属；真实多人试用前完成，并非最后才考虑。', chapter: '/guide/quality-operations#身份与数据访问',
  },
  {
    id: 'P7', title: '质量与运行治理', subtitle: '效果、速度、成本可衡量', status: 'planned',
    outcome: '把一次成功演示变成可持续改进的服务，能定位问题并比较版本。',
    frontend: '评测运行对比、反馈处理、请求详情与真实耗时 / 用量统计。',
    backend: '结构化日志、链路追踪、限流、超时、配额及按需求评估缓存。',
    intelligence: '回归集、离线评测、人工复核、Prompt / 模型 / 数据版本对照。',
    acceptance: ['失败问题能定位到解析、召回、生成或 SQL 执行环节。', '测试集和实际观测支持收益结论，未测指标明确留空。'],
    evidence: [], dependency: '评测从 P1 开始积累；治理随 P3–P6 迭代。', chapter: '/guide/quality-operations',
  },
  {
    id: 'P8', title: '部署交付与试用', subtitle: '形成可复现的项目证据', status: 'planned',
    outcome: '交付可部署版本、真实反馈和可回顾的工程记录，支撑项目展示与面试。',
    frontend: '完整演示路径、错误与空态、帮助文档、移动端关键操作验证。',
    backend: 'CI、数据库迁移、备份恢复演练、发布与回滚说明、运行手册。',
    intelligence: '发布前回归、试用问题收集、成本预算与模型版本记录。',
    acceptance: ['另一台环境按文档能够启动，备份可恢复，失败可回退。', '用明确来源的数据和真实记录讲清个人贡献与系统边界。'],
    evidence: [], dependency: '核心业务链路通过；面向多人使用前通过 P6 访问验证。', chapter: '/guide/project-story',
  },
]

export const progressCounts = {
  completed: projectMilestones.filter(item => item.status === 'completed').length,
  next: projectMilestones.filter(item => item.status === 'next').length,
  planned: projectMilestones.filter(item => item.status === 'planned').length,
}
