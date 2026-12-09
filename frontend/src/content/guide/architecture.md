## 四个核心部分

当前应用由 React 前端、FastAPI 后端、Qdrant 数据库和外部模型服务组成。Docker 正常运行只需要应用和数据库两个服务，模型通过网络接口调用。

想逐个探索模块，可打开 [系统可视化图谱](/guide/visual-atlas)，拖动、缩放并点击节点查看职责与对应章节。

```mermaid
%% title: 本项目四个核心部分的调用关系
flowchart TB
  U["浏览器<br/>React + TypeScript + Vite"]
  API["FastAPI<br/>文档 · 查询 · 设置"]
  DOC["文档处理服务<br/>解析 → PDF 图片理解 → 分块"]
  RAG["问答流程<br/>检索 → 重排 → 回答"]
  MODEL["外部模型接口<br/>Embedding + Chat + Vision"]
  DB[("Qdrant<br/>文档元数据 · 分块 · 向量")]
  FILE["持久化文件卷<br/>原始文档 · 页面预览 · 分块导出 · 配置"]
  U <-->|"HTTP / SSE"| API
  API --> DOC
  API --> RAG
  DOC <-->|"生成向量 / 语义分块 / 图片识别"| MODEL
  RAG <-->|"问题向量 / 重排 / 生成"| MODEL
  DOC -->|"分块写入与文档发布"| DB
  RAG -->|"余弦检索"| DB
  API --> FILE
```

## 两条业务主链路

### 用四层结构定位代码

![LLM 应用按 UI、服务编排、模型和存储划分职责的通用架构](/guide/reference/foundations/app-layers.png)

图中 UI 接收输入并呈现结果，服务层决定处理顺序，模型层提供推理能力，存储层保存知识与状态。图中的 LangChain 是服务编排的一种实现选择；KBase 目前由 FastAPI 接口和普通 Python 服务函数完成这部分职责。

| 图中层次 | KBase 对应模块 | 变化应落在哪一层 |
| --- | --- | --- |
| UI | 上传、文档列表、聊天、设置页面 | 等待状态、检索详情、流式文本 |
| 服务与编排 | `api/document.py`、`api/query.py` 及处理服务 | 发布顺序、空库分支、重排降级 |
| 模型 | Embedding / Chat 客户端 | 模型 ID、超时、批处理、响应校验 |
| 存储 | Qdrant 与文件卷 | 候选可见性、持久化与文件清理 |

这些层次按职责划分，同一个进程可以包含多层。现有 Docker 应用也在一个容器内提供页面和 API；引入框架不要求把每一层拆成独立服务。

**文档入库**发生在用户上传时：文件变成文本，文本变成片段，片段变成向量，最后持久化。**检索问答**发生在用户提问时：问题变成向量，从库中找出相关片段，交给模型回答。

这两条链路共用同一套 Embedding 模型配置和数据库，但目的不同。入库决定知识的组织方式，检索决定当前问题能够拿到什么知识。

| 层次 | 主要文件 | 职责 |
| --- | --- | --- |
| 页面与状态 | `frontend/src/pages/`、`store/appStore.ts` | 上传、列表、聊天、设置和浏览器会话记录 |
| HTTP 接口 | `backend/api/document.py`、`query.py`、`settings.py` | 参数校验、调用服务、返回 JSON / SSE |
| 文档处理 | `extract_service.py`、`pdf_vision_service.py`、`clean_service.py`、`chunk_service.py` | 解析、PDF 视觉转录、按页保留来源、按策略分块 |
| 模型调用 | `embedding_service.py`、`llm_service.py` | 向量化、聊天、重排与超时控制 |
| 数据访问 | `qdrant_service.py` | 客户端管理、集合初始化、文档发布与向量查询 |

PDF 图片理解发生在入库阶段：原生正文和视觉转录一起生成文本向量。查询阶段沿用现有文本检索流程，支持聊天的回答模型即可消费这些片段。视觉配置独立于聊天模型，但共用默认服务的 Key 和地址；原图预览用于人工核对，当前问答不会重新发送原图。

## 为什么选择 Qdrant

知识库应用的通用流程是：不同应用接入知识库，检索后的资料与问题一起进入模型。下图用于理解组件之间的关系；本系统的具体实现由 React、FastAPI、Qdrant 与外部模型 API 组成。

![个人知识库产品、向量存储与模型之间的调用关系](/guide/reference/knowledge-build-flow.jpg)

Qdrant 是专用向量数据库。集合定义向量维度与距离类型，点保存向量和 payload，过滤条件限制候选范围。文档目录与分块均保存在 Qdrant：先写分块，成功后发布文档；检索只接受已发布文档，删除由应用显式清理。它不提供关系事务或外键级联。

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
