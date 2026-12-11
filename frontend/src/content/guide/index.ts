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
  ['architecture', '整体架构', '看清前端、后端、模型与 Qdrant 如何协作。', '理解实现', 'current'],
  ['ingestion', '文档处理与分块', '追踪文档从解析、分块到向量入库的全过程。', '理解实现', 'current'],
  ['retrieval', '检索与回答', '理解 Embedding、Top K、重排和流式生成。', '理解实现', 'current'],
  ['storage', 'Qdrant 与向量存储', '集合、点、payload、两种向量维度与文档发布流程。', '理解实现', 'current'],
  ['interface', '接口与前端交互', '模型输入输出、SSE 与 WebSocket、页面事件和会话记忆的边界。', '工程实践', 'current'],
  ['operations', '部署、测试与排错', '运行服务、检查错误，并维护这份项目文档。', '工程实践', 'current'],
  ['roadmap', '项目演进路线', '九个里程碑，串起知识工程、Agent、智能问数与企业交付。', '后续规划', 'planned'],
  ['langgraph', 'LangGraph 接入设计', '从 LangChain 模型封装与流式输出，到 Schema、Reducer、并行路由和检查点。', '后续规划', 'planned'],
  ['enterprise', '企业产品与全栈蓝图', '从文档问答原型，走向可交付的企业知识与数据助手。', '企业化蓝图', 'planned'],
  ['knowledge-platform', '知识工程与检索体系', '多知识库、文档生命周期、混合检索与证据组织。', '企业化蓝图', 'planned'],
  ['data-agent', '元数据知识库与智能问数', '从数仓与元数据关系，到三路召回、上下文合并和 SQL 闭环。', '企业化蓝图', 'planned'],
  ['quality-operations', '评测、治理与交付', '用数据验证效果，用工程机制支撑权限、成本和稳定性。', '企业化蓝图', 'planned'],
  ['learning-atlas', 'AI 能力与知识地图', '从核心开发框架，到深度研搜、模型微调和多模态的长期学习与实践地图。', '长期能力拓展', 'planned'],
  ['deep-research', '深度研搜与多智能体', '从主子智能体、证据合并到上下文、任务状态、实时事件与报告交付。', '长期能力拓展', 'planned'],
  ['model-tuning', '模型调试与微调实践', '图解模板、监督与梯度、LoRA、显存、评估及模型产物。', '长期能力拓展', 'planned'],
  ['project-story', '项目讲解与面试复盘', '完整介绍稿、24 道技术追问、工程复盘、现场演示与简历证据。', '实践与复盘', 'reference'],
  ['test-data-mvp', 'Super Claw 测试数据准备', '从 LangChain 意图提取、RAG 取证与 LangGraph 规划，到核销草稿的创建、恢复与验收。', '后期计划延伸', 'planned'],
] as const

export const guideChapters: GuideChapter[] = chapters.map(([slug, title, description, group, status]) => ({
  slug, title, description, group, status, content: sources[`./${slug}.md`] ?? '',
}))

export const guideGroups = [...new Set(guideChapters.map(chapter => chapter.group))]
export const guideUpdatedAt = '2026-12-11'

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
