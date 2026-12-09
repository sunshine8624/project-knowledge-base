import type { KnowledgeStage } from '../../components/guide/KnowledgeScene'

export interface AgentWorkflowStep extends KnowledgeStage {
  subtitle: string
  detail: string
  input: string
  output: string
}

const receive: AgentWorkflowStep = {
  title: '接收问题', object: 'document', subtitle: '会话与状态 · State / Context',
  detail: '计划把问题、会话历史和节点共享状态与模型客户端等运行依赖分开管理。历史裁剪、会话隔离和状态保存都需要单独实现。',
  input: '问题 + 会话信息', output: '工作流初始状态',
}
const retrieve: AgentWorkflowStep = {
  title: '检索证据', object: 'search', subtitle: '检索节点 · 复用现有 Qdrant 服务',
  detail: '将问题向量化与 Qdrant 检索包装为节点，先保持与现有查询服务相同的行为，再通过评测比较混合检索等改动。',
  input: '问题 + 工作流状态', output: '候选片段与来源信息',
}

// Both evidence scenarios share one diagram and one set of node explanations.
export const agentWorkflowScenarios: Record<'sufficient' | 'insufficient', AgentWorkflowStep[]> = {
  sufficient: [receive, retrieve, {
    title: '检查证据', object: 'agent', subtitle: '条件路由 · 证据充分',
    detail: '检查资料是否覆盖问题所需事实，再进入生成分支。充分性的判断需要用评测样本验证，不能直接把余弦相似度当作回答正确率。',
    input: '问题 + 候选资料', output: '通过检查的证据 → 生成分支',
  }, {
    title: '组织回答', object: 'answer', subtitle: '生成与引用 · 结论连接到资料',
    detail: '把通过检查的片段放入上下文，生成回答并保留文档和分块来源。精确页码定位依赖解析阶段先保存相应元数据。',
    input: '问题 + 通过检查的证据', output: '回答文本 + 来源标记',
  }, {
    title: '完成交付', object: 'stream', subtitle: '追踪与恢复 · 按需引入 checkpoint',
    detail: '汇总回答、来源与执行事件，产生明确终态。长任务恢复或人工介入需要另行建设检查点；图编排不会自动完成持久化、重试幂等与会话隔离。',
    input: '回答 + 来源 + 执行事件', output: '最终回答与可追踪的运行记录',
  }],
  insufficient: [receive, retrieve, {
    title: '证据不足', object: 'agent', subtitle: '条件路由 · 发现知识缺口',
    detail: '识别现有资料缺少的事实，检查是否还允许补检索。这个教学场景只允许补检索一次，不能用重复调用掩盖证据不足。',
    input: '问题 + 候选资料 + 尝试次数', output: '知识缺口 → 改写分支',
  }, {
    title: '改写问题', object: 'chunks', subtitle: '有限次补检索 · 保留原始意图',
    detail: '围绕缺少的事实改写检索表达，保留原始问题与已有证据。查询改写不能改变用户目标，也不应直接补造答案。',
    input: '原始问题 + 知识缺口', output: '改写后的检索问题',
  }, {
    title: '补检索一次', object: 'search', subtitle: '重试预算 · 本例上限为一次',
    detail: '用改写后的问题再次检索，并更新尝试次数与候选来源。实际实现需要明确次数、超时和取消边界，重试上限必须真实生效。',
    input: '改写问题 + 剩余检索预算', output: '新增候选资料 + 已使用的尝试次数',
  }, {
    title: '再次检查', object: 'agent', subtitle: '检查退出条件 · 仍缺少证据',
    detail: '再次核对证据与问题。本场景假定补检索后仍不充分，且次数已达上限，因此进入澄清分支；若资料充分，实际工作流可进入生成分支。',
    input: '合并后的证据 + 已使用的尝试次数', output: '证据仍不足 → 请求澄清',
  }, {
    title: '请求澄清', object: 'stream', subtitle: '明确终态 · 停止无效循环',
    detail: '说明缺少哪些信息，请用户补充问题或资料，并保留本次执行记录。恢复后仍要检查状态、预算与副作用，不能无界地重新开始。',
    input: '仍缺失的信息 + 执行记录', output: '澄清问题 + 本次运行终态',
  }],
}
