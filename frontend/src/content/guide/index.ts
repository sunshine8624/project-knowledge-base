export interface GuideChapter {
  slug: string
  title: string
  description: string
  group: string
  status: 'current' | 'planned' | 'tracking' | 'reference'
  content: string
}

const sources = import.meta.glob('./*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

const chapters = [
  ['overview', '项目总览', '从一份文档，到一个有依据的回答。', '认识系统', 'current'],
  ['visual-atlas', '可视化图谱', '用可缩放的系统关系图、能力树和阶段统计，看清数据与模块之间的联系。', '认识系统', 'tracking'],
  ['progress', '项目进展图', '点击里程碑，看当前基线、下一步重点和完整的企业 AI 建设路线。', '认识系统', 'tracking'],
  ['rag-concepts', 'RAG 与知识库图解', '结合原理图和本项目代码，逐步理解知识如何变成答案。', '认识系统', 'current'],
  ['quick-start', '快速开始', '配置模型，上传第一份文档，完成一次问答。', '认识系统', 'current'],
  ['architecture', '整体架构', '看清前端、后端、模型与 PostgreSQL 如何协作。', '理解实现', 'current'],
  ['ingestion', '文档处理与分块', '追踪文档从解析、分块到向量入库的全过程。', '理解实现', 'current'],
  ['retrieval', '检索与回答', '理解 Embedding、Top K、重排和流式生成。', '理解实现', 'current'],
  ['storage', 'PostgreSQL 与向量存储', '三张表、两种向量维度，以及一个数据库事务。', '理解实现', 'current'],
  ['interface', '接口与前端交互', '请求如何流动，检索结果和回答如何展示。', '工程实践', 'current'],
  ['operations', '部署、测试与排错', '运行服务、检查错误，并维护这份项目文档。', '工程实践', 'current'],
  ['roadmap', '项目演进路线', '九个里程碑，串起知识工程、Agent、智能问数与企业交付。', '后续规划', 'planned'],
  ['langgraph', 'LangGraph 接入设计', '节点、状态、条件边与持久化的渐进接入方案。', '后续规划', 'planned'],
  ['enterprise', '企业产品与全栈蓝图', '从文档问答原型，走向可交付的企业知识与数据助手。', '企业化蓝图', 'planned'],
  ['knowledge-platform', '知识工程与检索体系', '多知识库、文档生命周期、混合检索与证据组织。', '企业化蓝图', 'planned'],
  ['data-agent', '元数据知识库与智能问数', '从结构化知识到受控 NL2SQL，规划数据查询与结果交付。', '企业化蓝图', 'planned'],
  ['quality-operations', '评测、治理与交付', '用数据验证效果，用工程机制支撑权限、成本和稳定性。', '企业化蓝图', 'planned'],
  ['learning-atlas', 'AI 能力与知识地图', '从核心开发框架，到深度研搜、模型微调和多模态的长期学习与实践地图。', '长期能力拓展', 'planned'],
  ['deep-research', '深度研搜与多智能体', '用任务分解、多来源检索和证据核对，逐步交付可溯源的研究报告。', '长期能力拓展', 'planned'],
  ['model-tuning', '模型调试与微调实践', '从基线、数据与 LoRA 实验，到保留集评估、模型导出和部署。', '长期能力拓展', 'planned'],
  ['project-story', '项目讲解与面试复盘', '把业务、架构、难点、实验和个人贡献讲成一条完整主线。', '实践与复盘', 'reference'],
] as const

export const guideChapters: GuideChapter[] = chapters.map(([slug, title, description, group, status]) => ({
  slug, title, description, group, status, content: sources[`./${slug}.md`] ?? '',
}))

export const guideGroups = [...new Set(guideChapters.map(chapter => chapter.group))]
export const guideUpdatedAt = '2026-12-08'

export function headingId(value: string) {
  return value.trim().toLowerCase().replace(/[`*]/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-')
}

export function chapterHeadings(content: string) {
  let inFence = false
  const headings: { title: string; id: string; level: number }[] = []
  for (const line of content.split('\n')) {
    if (line.startsWith('```')) inFence = !inFence
    if (inFence) continue
    const match = /^(#{2,3}) (.+)$/.exec(line)
    if (match) headings.push({ title: match[2], id: headingId(match[2]), level: match[1].length })
  }
  return headings
}
