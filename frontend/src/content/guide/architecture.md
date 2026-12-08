## 四个核心部分

当前应用由 React 前端、FastAPI 后端、PostgreSQL 数据库和外部模型服务组成。Docker 正常运行只需要应用和数据库两个服务，模型通过网络接口调用。

想逐个探索模块，可打开 [系统可视化图谱](/guide/visual-atlas)，拖动、缩放并点击节点查看职责与对应章节。

```mermaid
%% title: 本项目四个核心部分的调用关系
flowchart TB
  U["浏览器<br/>React + TypeScript + Vite"]
  API["FastAPI<br/>文档 · 查询 · 设置"]
  DOC["文档处理服务<br/>解析 → 清洗 → 分块"]
  RAG["问答流程<br/>检索 → 重排 → 回答"]
  MODEL["外部模型接口<br/>Embedding + Chat"]
  DB[("PostgreSQL + pgvector<br/>文档元数据 · 分块 · 向量")]
  FILE["持久化文件卷<br/>原始文档 · 分块导出 · 配置"]
  U <-->|"HTTP / SSE"| API
  API --> DOC
  API --> RAG
  DOC <-->|"生成向量 / 语义分块"| MODEL
  RAG <-->|"问题向量 / 重排 / 生成"| MODEL
  DOC -->|"事务写入"| DB
  RAG -->|"余弦检索"| DB
  API --> FILE
```

## 两条业务主链路

**文档入库**发生在用户上传时：文件变成文本，文本变成片段，片段变成向量，最后持久化。**检索问答**发生在用户提问时：问题变成向量，从库中找出相关片段，交给模型回答。

这两条链路共用同一套 Embedding 模型配置和数据库，但目的不同。入库决定知识的组织方式，检索决定当前问题能够拿到什么知识。

| 层次 | 主要文件 | 职责 |
| --- | --- | --- |
| 页面与状态 | `frontend/src/pages/`、`store/appStore.ts` | 上传、列表、聊天、设置和浏览器会话记录 |
| HTTP 接口 | `backend/api/document.py`、`query.py`、`settings.py` | 参数校验、调用服务、返回 JSON / SSE |
| 文档处理 | `extract_service.py`、`clean_service.py`、`chunk_service.py` | 解析、清洗、按策略分块 |
| 模型调用 | `embedding_service.py`、`llm_service.py` | 向量化、聊天、重排与超时控制 |
| 数据访问 | `pgvector_service.py` | 连接池、初始化、事务与向量查询 |

## 为什么保留 PostgreSQL

知识库应用的通用流程是：不同应用接入知识库，检索后的资料与问题一起进入模型。下图用于理解组件之间的关系；本系统的具体实现由 React、FastAPI、PostgreSQL 与外部模型 API 组成。

![个人知识库产品、向量存储与模型之间的调用关系](/guide/reference/knowledge-build-flow.jpg)

文档元数据、分块文本和向量可以放在同一个关系型数据库。一次入库事务同时写入文档和分块；删除文档由外键级联清理分块。这样既能做向量检索，也便于后续增加知识库、版本和权限关联。

LangGraph 接入后，数据库仍可保留。它负责的是节点与状态的编排，不会替代向量索引、文档解析器或模型接口。

## 现在与未来的分界

当前查询由 `api/query.py` 中的异步函数顺序执行，尚未使用 LangGraph。后续计划先提取统一查询服务，再将已有步骤包装成节点。

```mermaid
%% title: 从当前顺序编排到未来 LangGraph 的演进
flowchart LR
  A["当前<br/>API 内顺序编排"] --> B["第一步<br/>统一 QueryService"]
  B --> C["第二步<br/>LangGraph 节点与状态"]
  C --> D["第三步<br/>条件检索与会话持久化"]
```

上图是演进方向。当前应用没有图运行状态、检查点恢复或后端多轮记忆，不应把这些规划当作已上线能力。
