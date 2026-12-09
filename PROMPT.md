# 项目知识库开发规格

本文与当前 Qdrant 实现保持一致。运行说明见 [README](README.md)，教学说明见 [docs/tutorial.md](docs/tutorial.md)，应用内交互文档见 `/guide/storage`。修改功能时同步更新这些入口及设计文档，避免把规划写成已实现能力。

## 技术基线

- 前端：React 18、TypeScript、Vite、Tailwind、Zustand；ECharts 与 Mermaid 展示图谱与流程。
- 后端：Python、FastAPI、OpenAI 兼容 SDK、qdrant-client。
- 向量存储：Qdrant；Docker Compose 正常运行只有 `qdrant` 与 `app` 两个服务。
- 模型：OpenAI / 兼容服务、百炼；聊天模型独立于固定 Embedding 模型。
- 文件：PDF / DOCX / TXT / Markdown；抽取、清洗、分块、Embedding、入库、检索、可选 LLM 重排、SSE 回答。

## Qdrant 数据模型

默认集合前缀为 `rag`：

| 集合 | 向量配置 | payload |
| --- | --- | --- |
| `rag_documents` | 无向量，`vectors_config={}` | 文档 ID、文件名、分块数、服务商、分块参数、时间、状态 |
| `rag_chunks_openai` | 1536 维、COSINE | doc_id、chunk_index、content |
| `rag_chunks_bailian` | 768 维、COSINE | doc_id、chunk_index、content |

点 ID 使用 UUIDv5，分块根据文档 ID 与顺序生成稳定 ID。doc_id 建立 keyword payload 索引；它不是数据库外键。COSINE 自动归一化向量，查询直接返回相似度 score。

核心模块是 `backend/services/qdrant_service.py`。应用生命周期统一创建、校验和关闭客户端；同步网络操作通过线程池执行，避免阻塞异步事件循环。集合已经存在时校验维度与距离类型，不能删除或重建用户集合。

## 文档发布与删除

写入前检查服务商、文本、分块数量、元数据、维度以及向量非零有限值。分批 upsert 所有分块，wait=True；完成后发布 completed 文档记录。Qdrant 不提供跨集合事务。分块失败时尽力清理，未发布文档的孤立点不会进入检索。发布请求超时可能已成功，不应盲目删除完整分块。

检索按服务商选择集合，再按已发布 doc_id 过滤。当前每次检索读取文档目录构造过滤条件，大规模场景需评估开销。默认 HNSW m=16、ef_construct=200；查询 hnsw_ef=max(64, top_k)，Top K 允许 1–100。

删除先将文档设为 deleting，再按 doc_id 清理两个分块集合，最后删除目录记录与文件。中断后可重试。原文件、JSON / Markdown 导出、模型配置分别持久化；不属于跨存储事务。

## 配置与部署

环境变量：QDRANT_URL、QDRANT_API_KEY、QDRANT_COLLECTION_PREFIX、QDRANT_TIMEOUT_SECONDS、QDRANT_BATCH_SIZE。默认本地 URL 为 http://localhost:6333，Compose 容器 URL 为 http://qdrant:6333；外部 Compose 连接使用 QDRANT_DOCKER_URL。

数据库数据卷为 qdrant_data，应用继续使用 app_uploads、app_chunks、app_settings、app_models。模型缓存位于 /app/model_cache，不得覆盖 Python /app/models 源码包。Qdrant HTTP 端口默认只绑定本机；Dashboard 位于 http://localhost:6333/dashboard。

历史 PostgreSQL / pgvector 与 Milvus 只作为迁移源，迁移工具安装单独的 requirements-migration.txt，只读复制已有向量，支持 dry-run 与重复校验；不修改源数据或删除旧卷。

## 接口与前端

文档接口：POST /api/document/upload、GET /api/document/list、GET /api/document/{doc_id}/chunks、GET /api/document/{doc_id}/vectors、DELETE /api/document/{doc_id}。

查询接口：POST /api/query、POST /api/query/stream。SSE 事件为 metadata、delta、done；模型或数据库错误使用 error。空知识库不调用模型，按选中服务商提示先上传。

向量详情返回 database=Qdrant、collection、schema、total_records、records；点 ID 是 UUID 字符串。前端不得按 SQL 表名或自增整数渲染。

/guide/storage 提供集合与点、二维余弦实验、发布动画、Qdrant 与 ES 分工，以及当前知识库的真实只读预览。教学坐标、示例数据、规划能力与真实结果必须区分。动画支持暂停、键盘与减少动态效果，移动端不应溢出。

## 当前边界与规划

语义分块目前只处理前 8000 字符；hybrid 当前复用语义分块，完整二阶段裁剪尚未实现。后端多轮会话、LangGraph、Elasticsearch、混合召回、NL2SQL、访问控制、评测与治理仍是规划。

Qdrant 负责语义向量与 payload；未来 ES 可用于术语、编号、真实字段取值检索。SQL 仍在独立业务数据源执行，工作流检查点也需单独选择持久化存储。不能把 Qdrant 描述为 SQL 关系数据库或事务替代品。

参考 [Qdrant 与 ES 快速入门与接入](https://didilili.github.io/ai-agents-from-zero/#/实战项目-电商问数/5-Qdrant与ES快速入门与接入)，按当前项目职责重绘图解，不将教程电商能力冒充当前功能。

## 验证

运行 `backend/venv/bin/python -m unittest discover -s backend/tests -v` 和 `pnpm --dir frontend build`。默认存储测试使用本地持久化客户端；设置 TEST_QDRANT_URL 和可选 TEST_QDRANT_API_KEY 后，在随机集合前缀下运行真实服务测试，结束后清理测试集合。模型接口模拟响应，不消耗额度。
