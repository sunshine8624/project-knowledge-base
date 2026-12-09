# 文档插图来源

原始项目：[didilili/ai-agents-from-zero](https://github.com/didilili/ai-agents-from-zero)

教程站：[AI 智能体实战速成指南](https://didilili.github.io/ai-agents-from-zero/)

获取日期：2026-12-08。插图保留原样，仅使用本地文件名。原项目 MIT License 见同目录 `LICENSE`。原图内已有作者标识保留；来源与文件对应关系在本目录维护，阅读页不跳转到参考教程。

| 本地文件 | 原始路径 | 用途 |
| --- | --- | --- |
| rag-lifecycle.png | images/19/19-1-3-1.png | RAG 索引与检索生成原理 |
| chunk-overlap.png | images/19/19-2-3-1.png | 分块重叠原理 |
| embedding.jpeg | images/18/18-1-2-1.jpeg | Embedding 原理 |
| hnsw.png | images/18/18-5-3-1.png | HNSW 分层近邻图 |
| dense-sparse.png | images/18/18-2-4-1.png | 稠密 / 稀疏向量原理 |
| langgraph-state.png | images/22/22-1-4-1.png | LangGraph State / Node / Edge 概念 |
| rag-two-stages.png | images/2/2-1-3-1.png | 知识库构建和查询两阶段；保留 imClumsyPanda 原图标注 |
| rag-critical-steps.png | images/2/2-1-3-3.png | 知识入库、检索、重排、增强和生成流程 |
| knowledge-build-flow.jpg | images/2/2-3-4-1.jpg | Cherry Studio / AnythingLLM 的参考流程，作为架构对照 |
| nl2sql-execution-reference.png | 用户提供的电商问数执行流程截图（参考教程 0-前言中的流程场景） | 并行元数据召回与 SQL 闭环；保留参考项目示例状态 |

以上为参考原理图与参考项目流程，不是当前系统功能截图。项目专属流程及数据库结构使用 Mermaid 单独绘制。

## Qdrant 与 ES 章节原图

获取日期：2026-12-09。下列图片来自原教程「实战项目-电商问数 / 5-Qdrant与ES快速入门与接入」，保留原始文件内容。MIT 版权与许可见本目录 LICENSE，阅读页说明图意与教学环境，原始路径在本目录维护。

| 本地文件 | 原始路径 | 用途 |
| --- | --- | --- |
| qdrant/database-types.png | 实战项目-电商问数/images/5/5-1-2-1.png | OLTP、OLAP 与向量点组织方式 |
| qdrant/metric-point-mapping.png | 实战项目-电商问数/images/5/5-1-3-1.png | 指标名称、描述、别名与多向量点映射 |
| qdrant/dashboard.png | 实战项目-电商问数/images/5/5-1-4-1.png | Qdrant Dashboard 的集合、payload 与向量维度 |
| qdrant/kibana-query.png | 实战项目-电商问数/images/5/5-2-6-1.png | Kibana Dev Tools 的批量写入与全文过滤查询 |
| qdrant/es-client-result.png | 实战项目-电商问数/images/5/5-2-8-1.png | Kibana 索引管理页的文档数、分片和状态 |

原图截图展示教程环境，不能当作当前项目功能或运行结果。ES 与元数据问数仍按规划说明。源站最后一幅图的文字标题与可见内容不同，本项目根据实际索引管理界面撰写图注。

## 深度研究原理图

获取日期：2026-12-09。使用 didilili/ai-agents-from-zero 的 MIT 授权原理图，版权许可随本目录 LICENSE 保留。产品正文保留简洁文字署名，不链接跳转到外部教程。外部产品首页与执行截图不用于展示 KBase 产品；KBase 当前页面截图位于 ../system/kbase-workspace.jpg。

| 本地文件 | 原始路径 | 用途 |
| --- | --- | --- |
| deep-research/0-2-0-1.svg | 实战项目-深度研搜/images/0/0-2-0-1.svg | 多来源研究的分层原理 |
| deep-research/1-3-1-1.png | 实战项目-深度研搜/images/1/1-3-1-1.png | 框架能力分层 |
| deep-research/1-4-3-1.png | 实战项目-深度研搜/images/1/1-4-3-1.png | 主子智能体的上下文隔离 |
| deep-research/6-1-2-1.png | 实战项目-深度研搜/images/6/6-1-2-1.png | Backend 文件路由与存储 |

正文为结合 KBase 当前实现重新组织的技术设计；代码、预算、状态与研究接口均按当前 / 规划区分。

## 跨模块知识点图解补充

获取日期：2026-12-09。固定源版本 `fe3981812b959f4b0d17b04accff140ba39ed261`，新增 66 幅原理图覆盖 16 个章节。保留原文件内容与图内标识，许可见本目录 LICENSE。逐文件校验值见 `knowledge-manifest.json`；全文模块对应记录见仓库 `docs/guide-knowledge-coverage.md`。

图解文字按 KBase 实现重新编写；框架、元数据、研究与训练图分别说明当前 / 规划边界。新增清单排除外部产品操作页、密钥配置、云资源购买、训练成绩和重复截图。

| 本地文件 | 原始路径 | 对应章节 |
| --- | --- | --- |
| foundations/model-roles.png | images/1-1/1-1-1-4-11.png | rag-concepts.md |
| foundations/solution-choice.png | images/1-3/1-3-1-1-1.png | overview.md |
| foundations/context-parts.png | images/1-2/1-2-1-5-1.png | retrieval.md |
| foundations/reranker.jpg | images/1-1/1-1-1-4-9.jpg | retrieval.md |
| foundations/app-layers.png | images/9/9-2-2-1.png | architecture.md |
| foundations/model-io.png | images/11/11-1-1-1.png | interface.md |
| foundations/structured-output.svg | images/14/14-4-1-1.svg | learning-atlas.md |
| foundations/parallel-chain.svg | images/15/15-4-5-1.svg | learning-atlas.md |
| foundations/memory-cycle.jpeg | images/16/16-3-1-1.jpeg | interface.md |
| foundations/tool-cycle.jpeg | images/17/17-2-1-1.jpeg | learning-atlas.md |
| foundations/bind-tools.svg | images/17/17-2-1-2.svg | learning-atlas.md |
| foundations/mcp-topology.jpeg | images/20/20-5-1-1.jpeg | learning-atlas.md |
| foundations/mcp-transports.jpeg | images/20/20-5-3-1.jpeg | learning-atlas.md |
| foundations/agent-loop.png | images/21/21-4-1-1.png | learning-atlas.md |
| foundations/mcp-a2a.png | images/26/26-1-5-1.png | learning-atlas.md |
| foundations/skill-loading.svg | images/27/27-4-2-1.svg | learning-atlas.md |
| foundations/skill-boundaries.svg | images/27/27-5-1-1.svg | learning-atlas.md |
| rag/index-stage.png | images/19/19-1-3-2.png | ingestion.md |
| rag/query-stage.png | images/19/19-1-3-3.png | retrieval.md |
| rag/document-loaders.jpeg | images/19/19-2-2-1.jpeg | ingestion.md |
| rag/rank-fusion.png | images/19/19-2-4-1.png | knowledge-platform.md |
| rag/rag-improvements.png | images/19/19-2-4-2.png | knowledge-platform.md |
| rag/exact-semantic.png | images/18/18-2-2-1.png | storage.md |
| graph/state-schema.svg | images/23/23-2-4-1.svg | langgraph.md |
| graph/reducers.png | images/23/23-3-8-1.png | langgraph.md |
| graph/runtime-routing.png | images/24/24-3-10-1.png | langgraph.md |
| graph/checkpoints.svg | images/25/25-2-1-1.svg | langgraph.md |
| graph/interrupt-replay.png | images/25/25-3-4-1.png | langgraph.md |
| graph/parallel-retrieval.png | images/22/22-2-8-1.png | langgraph.md |
| data/warehouse-layers.svg | 实战项目-电商问数/images/1/1-3-0-1.svg | data-agent.md |
| data/star-schema.png | 实战项目-电商问数/images/1/1-4-2-1.png | data-agent.md |
| data/system-architecture.png | 实战项目-电商问数/images/2/2-1-2-1.png | enterprise.md |
| data/metadata-relations.png | 实战项目-电商问数/images/2/2-2-2-1.png | data-agent.md |
| data/field-vectors.png | 实战项目-电商问数/images/2/2-2-3-2.png | data-agent.md |
| data/value-index.png | 实战项目-电商问数/images/2/2-2-4-2.png | data-agent.md |
| data/field-recall.png | 实战项目-电商问数/images/2/2-3-2-1.png | data-agent.md |
| data/metric-recall.png | 实战项目-电商问数/images/2/2-3-2-2.png | data-agent.md |
| data/value-recall.png | 实战项目-电商问数/images/2/2-3-2-3.png | data-agent.md |
| data/context-merge.svg | 实战项目-电商问数/images/12/12-3-0-1.svg | data-agent.md |
| data/table-filter.png | 实战项目-电商问数/images/2/2-3-4-2.png | data-agent.md |
| data/metric-filter.png | 实战项目-电商问数/images/2/2-3-4-1.png | data-agent.md |
| data/extra-context.png | 实战项目-电商问数/images/2/2-3-5-1.png | data-agent.md |
| data/sql-generation.png | 实战项目-电商问数/images/2/2-3-6-1.png | data-agent.md |
| data/sse-websocket.svg | 实战项目-电商问数/images/15/15-5-1-1.svg | interface.md |
| engineering/container-vm.png | images/8/8-1-3-1.png | operations.md |
| engineering/docker-components.png | images/8/8-1-4-1.png | operations.md |
| tuning/data-cleaning.svg | images/29/29-5-1-1.svg | model-tuning.md |
| tuning/chat-template.svg | images/29/29-6-2-2.svg | model-tuning.md |
| tuning/token-loss.svg | images/30/30-1-1-1.svg | model-tuning.md |
| tuning/gradient-update.svg | images/30/30-1-2-1.svg | model-tuning.md |
| tuning/batch-accumulation.svg | images/30/30-2-2-1.svg | model-tuning.md |
| tuning/length-truncation.svg | images/30/30-4-1-1.svg | model-tuning.md |
| tuning/memory-budget.png | images/30/30-5-1-1.png | model-tuning.md |
| tuning/lora-matrices.svg | images/30/30-6-2-1.svg | model-tuning.md |
| tuning/qlora-comparison.svg | images/30/30-7-0-1.svg | model-tuning.md |
| tuning/loss-diagnosis.svg | images/30/30-9-3-3.svg | model-tuning.md |
| tuning/adapter-export.svg | images/30/30-9-4-1.svg | model-tuning.md |
| tuning/keyword-metrics.svg | images/32/32-4-2-1.svg | quality-operations.md |
| tuning/gpu-diagnosis.svg | images/33/33-2-0-1.svg | model-tuning.md |
| tuning/gradient-checkpoint.svg | images/33/33-2-3-1.svg | model-tuning.md |
| tuning/parallel-strategies.svg | images/33/33-3-0-1.svg | model-tuning.md |
| tuning/zero-stages.svg | images/33/33-4-2-1.svg | model-tuning.md |
| research/orchestrator.png | 实战项目-深度研搜/images/1/1-5-7-1.png | deep-research.md |
| research/collaborative.png | 实战项目-深度研搜/images/1/1-5-7-2.png | deep-research.md |
| research/middleware.svg | 实战项目-深度研搜/images/7/7-1-2-1.svg | deep-research.md |
| research/delivery-loop.svg | 实战项目-深度研搜/images/14/14-summary-1.svg | deep-research.md |
