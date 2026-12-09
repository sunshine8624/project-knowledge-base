# RAG 知识库系统教学文档

> 本文档以本项目为例，从零讲解如何使用向量数据库构建一个 **检索增强生成 (RAG)** 知识库系统。

---

## 目录

1. [什么是 RAG？](#1-什么是-rag)
2. [系统架构总览](#2-系统架构总览)
3. [环境准备与安装](#3-环境准备与安装)
4. [核心概念讲解](#4-核心概念讲解)
5. [用户旅程：从上传到问答的完整链路](#5-用户旅程从上传到问答的完整链路)
6. [关键代码解读](#6-关键代码解读)
7. [API 接口一览](#7-api-接口一览)

---

## 1. 什么是 RAG？

**RAG (Retrieval-Augmented Generation)** 是一种让大语言模型「先查资料，再回答」的技术范式。

传统直接调用 LLM 的问题：
- LLM 只知道训练数据中的知识，无法回答你私有文档里的内容
- 直接把所有文档塞进 prompt，会超过上下文窗口限制

RAG 的解决思路：

```
用户提问 → 从知识库中检索相关段落 → 将段落作为参考资料拼入 prompt → LLM 基于资料生成回答
```

本系统的完整 RAG 流程：

```
┌──────────────────────────────── 离线阶段：文档入库 ──────────────────────────────────┐
│                                                                                    │
│   上传文档 → 文本抽取 → 文本清洗 → 文本分块 → Embedding 向量化 → 写入向量数据库     │
│                                                                                    │
└────────────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────── 在线阶段：检索问答 ────────────────────────────────┐
│                                                                                    │
│   用户提问 → 问题 Embedding → 向量相似度检索 → (可选)Rerank → 拼装 Prompt → LLM    │
│                                                                                    │
└────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. 系统架构总览

```
project-knowledge-base/
├── backend/                     # Python FastAPI 后端
│   ├── main.py                  # 应用入口
│   ├── config.py                # 全局配置（API Key、Qdrant 连接、模型参数）
│   ├── settings.json            # 持久化 API Key 配置（运行时生成）
│   ├── api/
│   │   ├── document.py          # 文档上传/删除/查看接口
│   │   ├── query.py             # 知识问答接口（含流式）
│   │   └── settings.py          # API Key 配置接口
│   ├── services/
│   │   ├── extract_service.py   # 文本抽取（PDF/DOCX/TXT/MD）
│   │   ├── clean_service.py     # 文本清洗
│   │   ├── chunk_service.py     # 文本分块（滑动窗口/语义/混合）
│   │   ├── embedding_service.py # Embedding 向量生成
│   │   ├── llm_service.py       # LLM 对话 & 流式回答
│   │   └── qdrant_service.py    # Qdrant 文档与向量操作
│   └── models/
│       └── schema.py            # Pydantic 数据模型
│
└── frontend/                    # React + TypeScript 前端
    └── src/
        ├── api/ragApi.ts        # 后端 API 调用封装
        ├── store/appStore.ts    # Zustand 全局状态
        ├── pages/               # 页面组件
        └── components/          # UI 组件
```

### 技术栈

| 层级 | 技术 | 用途 |
|------|------|------|
| 向量数据库 | **Qdrant** | 存储文档 Embedding、执行 ANN 近似最近邻检索 |
| Embedding | OpenAI `text-embedding-3-small` / 通义 `text-embedding-v4` | 将文本转换为高维向量 |
| LLM | OpenAI `gpt-4o` / 通义 `qwen-plus` | 生成最终回答 |
| 后端框架 | FastAPI + Uvicorn | 异步 API 服务 |
| 前端框架 | React + TypeScript + Tailwind CSS | 用户界面 |
| 向量索引 | HNSW (Hierarchical Navigable Small World) | 高效近似最近邻搜索算法 |

---

## 3. 环境准备与安装

### 3.1 安装 Qdrant

Qdrant 是专用向量数据库，提供集合、点、payload 过滤和近似向量检索。本项目复用本机拉取的镜像，已在 Qdrant 1.20.3 上验证。

```bash
docker compose up -d qdrant
docker compose ps
```

HTTP 服务映射到 `127.0.0.1:6333`，可打开 `http://localhost:6333/dashboard` 查看集合。后端自动创建文档 payload 集合和两个不同维度的 COSINE 向量集合，并校验配置。连接参数使用 `QDRANT_URL`、`QDRANT_API_KEY`、`QDRANT_COLLECTION_PREFIX`，无需 SQL 扩展和数据库账号。

旧 PostgreSQL / pgvector 或 Milvus 的复制步骤见 [README 的迁移说明](../README.md#旧库数据迁移)。

### 3.2 安装后端依赖

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

`requirements.txt` 核心依赖：

```
fastapi==0.115.0      # Web 框架
uvicorn==0.30.6       # ASGI 服务器
qdrant-client==1.20.0 # Qdrant 客户端
openai==1.51.0        # OpenAI SDK（同时兼容通义千问）
pdfplumber==0.11.4    # PDF 文本抽取
python-docx==1.1.2    # DOCX 文本抽取
tiktoken==0.8.0       # Token 计数（用于分块）
pydantic==2.9.2       # 数据校验
```

### 3.3 配置 API Key

有两种方式配置：

**方式一：通过前端页面（推荐）**

启动服务后，访问侧边栏「API 配置」页面，填入 Key 即可。配置保存在 `backend/settings.json`。

**方式二：通过环境变量**

```bash
# .env 文件
OPENAI_API_KEY=sk-xxxxxxxx
OPENAI_BASE_URL=https://api.openai.com/v1    # 可选，默认官方地址

BAILIAN_API_KEY=sk-xxxxxxxx                   # 通义千问（百炼平台）
```

> 优先级：`settings.json` > 环境变量

### 3.4 启动服务

```bash
# 后端
cd backend && source venv/bin/activate
python -m uvicorn main:app --reload --port 8000

# 前端
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

---

## 4. 核心概念讲解

### PDF 图片识别配置（2026-12-09）

PDF 上传会自动提取原生正文，并用视觉模型识别截图、图片表格、扫描页与部分矢量流程图，无需填写图片描述。在 API 配置的默认服务中选择「图片理解模型」：OpenAI 默认 `gpt-4o`、百炼默认 `qwen-vl-plus`，兼容服务请填写实际支持图片输入的模型 ID。共用该服务商的 Key 和 Base URL，环境变量对应 `OPENAI_VISION_MODEL`、`BAILIAN_VISION_MODEL`，并发由 `VISION_CONCURRENCY` 控制。

识别后的文字与图意按页进入分块和向量库，每条片段附文件名和页码；文档详情可查看页面预览与视觉描述，JSON 导出保留 `extraction`。旧 PDF 重新上传后会按新版本解析，成功才替换旧索引。识别失败、空输出或截断会报错并保留旧版。滑动窗口处理含图 PDF 也会调用视觉模型并产生费用；DOCX 内嵌图片暂不支持。对话检索的是图片解析结果的文字，不是图片向量，也不会每次问答重新看原图。

### 4.1 Embedding（向量化）

Embedding 是将文本映射为一个固定维度的浮点数向量。语义相似的文本，其向量在空间中距离更近。

```
"今天天气真好" → [0.023, -0.156, 0.892, ..., 0.034]  (1536 维)
"今日阳光明媚" → [0.021, -0.148, 0.887, ..., 0.031]  (1536 维)  ← 向量很接近
"数据库索引"   → [0.567, 0.234, -0.123, ..., 0.789]  (1536 维)  ← 向量差别大
```

本项目使用的 Embedding 模型：

| Provider | 模型 | 向量维度 |
|----------|------|----------|
| OpenAI | `text-embedding-3-small` | 1536 |
| 通义千问 | `text-embedding-v4` | 1024 |

调用方式（`embedding_service.py`）：

```python
from openai import AsyncOpenAI

client = AsyncOpenAI(api_key="sk-xxx", base_url="https://api.openai.com/v1")

# 单条文本向量化
response = await client.embeddings.create(
    input="今天天气真好",
    model="text-embedding-3-small",
)
vector = response.data[0].embedding   # list[float]，长度 1536

# 批量向量化（一次请求多条）
response = await client.embeddings.create(
    input=["文本1", "文本2", "文本3"],
    model="text-embedding-3-small",
)
vectors = [item.embedding for item in response.data]
```

> 通义千问百炼平台也兼容 OpenAI SDK 的接口格式，只需替换 `base_url` 和 `api_key` 即可。

### 4.2 Qdrant 向量检索

Qdrant 的 **collection** 定义向量空间，**point** 保存向量与 **payload**。payload 是 JSON 元数据，可以存文件标识、分块顺序和文本，并用于过滤。

| 集合 | 内容 |
|---|---|
| `rag_documents` | 无向量，payload 保存文档名称、服务商、分块参数、时间与状态 |
| `rag_chunks_openai` | 1536 维 COSINE 向量；payload 包含 doc_id、chunk_index、content |
| `rag_chunks_bailian_v4` | 1024 维 COSINE 向量；payload 字段相同 |

点 ID 采用确定性 UUIDv5，便于重试。不同服务商维度不同，不能混用；应用启动会校验集合维度和距离类型。默认 HNSW 参数为 `m=16`、`ef_construct=200`，查询使用 `hnsw_ef=max(64, top_k)`。

```python
from qdrant_client import models

result = client.query_points(
    collection_name="rag_chunks_openai",
    query=query_vector,
    query_filter=visible_documents_filter,
    search_params=models.SearchParams(hnsw_ef=64),
    limit=5,
    with_payload=True,
)
```

COSINE 集合自动归一化向量，直接返回余弦相似度 `score`；无需 SQL 距离运算或 `1 - distance` 换算。Qdrant 没有跨集合事务：先写全部分块，再发布文档记录；检索限定已发布文档，失败遗留的孤立点不会召回。删除由应用按 doc_id 显式清理。

[应用内交互图解](/guide/storage) 提供集合结构、点与 payload、可调 Top K 与过滤条件、Qdrant 与 ES 分工的演示。参考 [Qdrant 与 ES 快速入门与接入](https://didilili.github.io/ai-agents-from-zero/#/实战项目-电商问数/5-Qdrant与ES快速入门与接入)，教程中的电商问数与 Elasticsearch 属于参考方案，本项目当前只接入 Qdrant 文档 RAG。

### 4.3 文本分块 (Chunking)

长文档不能整篇存为一条向量——那样检索精度差、超出 Embedding 模型输入限制。需要先拆成小块。

本项目提供三种分块策略：

#### 策略一：滑动窗口分块 (`sliding`)

```
原文 tokens: [t0, t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11]
chunk_size=5, overlap=2

chunk 0: [t0,  t1,  t2,  t3,  t4]
chunk 1:           [t3,  t4,  t5,  t6,  t7]     ← overlap 2 个 token
chunk 2:                      [t6,  t7,  t8,  t9,  t10]
chunk 3:                                 [t9,  t10, t11]
```

代码实现（`chunk_service.py`）：

```python
def sliding_window_chunk(text: str, chunk_size: int = 500, overlap: int = 100) -> list[str]:
    enc = tiktoken.get_encoding("cl100k_base")
    tokens = enc.encode(text)
    chunks = []
    start = 0
    while start < len(tokens):
        end = start + chunk_size
        chunk_tokens = tokens[start:end]
        chunk_text = enc.decode(chunk_tokens)
        if chunk_text.strip():
            chunks.append(chunk_text.strip())
        if end >= len(tokens):
            break
        start += chunk_size - overlap
    return chunks
```

> 使用 `tiktoken` 按 **token** 而非字符来计算长度，与 LLM 的计费方式一致。

#### 策略二：语义分块 (`semantic`)

让 LLM 按语义自动划分，不需要指定固定长度：

```python
prompt = "请将以下文本按语义段落进行分块...返回 JSON 格式: {\"chunks\": [...]}"
response = await call_llm(messages=[{"role": "user", "content": prompt}])
chunks = json.loads(response)["chunks"]
```

#### 策略三：混合模式 (`hybrid`)

设计目标是先用 LLM 做语义分块，再对超长块滑动裁剪。当前代码的 `hybrid` 分支仍直接调用 `semantic_chunk()`，尚未实现后续裁剪。PDF 已按页和页内长转录分批处理；其他格式语义模式仍只把前 8000 个字符发送给模型，长文档优先使用滑动窗口。应用内 [项目文档中心](http://localhost:3050/guide/ingestion) 会明确标注这些已知边界。

### 4.4 Rerank（重排序）

向量检索基于余弦相似度，但 Embedding 模型对某些细微语义差异可能判断不准。Rerank 是在初次检索结果上做二次排序。

本项目使用 LLM 做 Rerank——让模型对每条结果和问题的相关性打分（0-10 分）：

```python
prompt = (
    "请对以下文本段落与问题的相关性进行打分（0-10分），返回 JSON 格式。\n"
    "格式: {\"scores\": [分数1, 分数2, ...]}\n"
    f"问题：{question}\n"
    f"段落：\n[0] 第一段内容...\n[1] 第二段内容..."
)
# LLM 返回: {"scores": [8, 3, 9, 5, 7]}
# 按分数重排，最相关的排最前
```

Rerank 后的效果：

```
检索结果（rerank 前）:        检索结果（rerank 后）:
#1 相似度 85.2%  → rerank 6分   #1 相似度 78.1%  → rerank 9分 ✓
#2 相似度 82.0%  → rerank 3分   #2 相似度 85.2%  → rerank 6分
#3 相似度 78.1%  → rerank 9分   #3 相似度 76.5%  → rerank 5分
```

---

## 5. 用户旅程：从上传到问答的完整链路

### 旅程一：上传文档入库

1. `api/document.py` 保存上传文件，调用解析和清洗服务。
2. 用短文本检查所选 Embedding 接口权限及返回维度。
3. 按滑动窗口、语义或混合模式分块，再批量生成 Embedding。
4. `qdrant_service.insert_chunks()` 先分批写入服务商分块集合，再发布 `rag_documents` 文档记录。
5. 导出 JSON、Markdown 分块详情，返回文档 ID 和分块数。

例如上传得到 5 个 OpenAI 分块，就会写入 5 个 1536 维向量点和 1 个无向量文档点。分块写入失败时尽力清理；未发布的分块不会召回。发布超时可能已成功，可刷新文档列表确认。

### 旅程二：用户提问 → 检索 → 回答

1. `embedding_service.generate_embedding()` 将问题转换成所选服务商的向量。
2. `qdrant_service.search_chunks()` 按服务商选择集合，按已发布文档过滤，返回余弦相似度 Top K。
3. 开启 Rerank 时，聊天模型按问题相关性给候选片段评分、排序。
4. `llm_service` 将问题和参考片段组成 Prompt，生成回答。
5. SSE 先输出 `metadata`，再输出 `delta`，最后输出 `done`；模型或数据库故障通过 `error` 事件返回。

数据库操作通过线程池运行，避免同步驱动阻塞 FastAPI 的异步事件循环。分块分析模型与回答模型可分别选择，检索始终使用所选 Embedding 服务商对应的向量集合。

---


## 6. 关键代码解读

### 6.1 客户端、集合与文档发布

`services/qdrant_service.py` 管理 `QdrantClient`。FastAPI 启动时创建和校验集合、建立 doc_id payload 索引，关闭时释放客户端；同步操作由线程池执行。多个 worker 同时创建集合时，只忽略已创建集合的冲突，再校验配置。

读取 `QDRANT_URL`、`QDRANT_API_KEY`、`QDRANT_COLLECTION_PREFIX` 和超时配置；本地默认 `http://localhost:6333`，容器默认 `http://qdrant:6333`。

```python
insert_chunks(doc_id, chunks, vectors, model_provider, document=doc_info)
```

函数先校验文本、维度、数量、非零有限值和元数据，再分批 upsert。分块完成后发布状态为 completed 的文档点。查询从已发布目录生成 doc_id 过滤条件；大规模场景需评估读取目录和构造过滤的开销。删除采用 deleting 状态、清理分块、删除文档记录的顺序，失败可重试。

### 6.2 向量检索

```python
from services.qdrant_service import search_chunks

hits = search_chunks(query_vector, model_provider="openai", top_k=5)
# [{"doc_id": "...", "content": "...", "score": 0.91}, ...]
```

请求使用 `SearchParams(hnsw_ef=max(64, top_k))`，API 的 Top K 范围为 1–100。OpenAI 与百炼分别使用 1536 和 1024 维。结果按相似度降序返回，不读取或暴露完整向量。

### 6.3 流式问答 (SSE)

后端使用 FastAPI 的 `StreamingResponse` + async generator 实现 SSE：

```python
# query.py

@router.post("/query/stream")
async def query_stream(req: QueryRequest):
    async def event_generator():
        # ... 检索、rerank 逻辑 ...

        # 1. 先发送 metadata（检索结果、prompt 等）
        yield f"event: metadata\ndata: {json.dumps(metadata)}\n\n"

        # 2. 逐块发送 LLM 回答
        async for chunk_text in llm_generator:
            yield f"event: delta\ndata: {json.dumps({'content': chunk_text})}\n\n"

        # 3. 发送结束信号
        yield "event: done\ndata: {}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")
```

前端使用原生 `fetch` + `ReadableStream` 消费 SSE：

```typescript
// ragApi.ts

const res = await fetch('/api/query/stream', { method: 'POST', body: ... })
const reader = res.body.getReader()

while (true) {
  const { done, value } = await reader.read()
  if (done) break
  // 解析 "event: xxx\ndata: {...}\n\n" 格式
  // 根据 event 类型调用不同回调：onMetadata / onDelta / onDone
}
```

---

## 7. API 接口一览

### 文档管理

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/document/upload` | 上传文档（支持 PDF/DOCX/TXT/MD） |
| GET | `/api/document/list` | 获取文档列表 |
| GET | `/api/document/{doc_id}/chunks` | 查看文档分块详情 |
| GET | `/api/document/{doc_id}/vectors` | 查看文档在向量库中的存储数据 |
| DELETE | `/api/document/{doc_id}` | 删除文档及其向量数据 |

### 知识问答

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/query` | 一次性返回完整回答 |
| POST | `/api/query/stream` | SSE 流式返回回答（逐字输出） |

请求体格式：

```json
{
    "question": "公司2024年营收是多少？",
    "model_provider": "openai",
    "top_k": 5,
    "use_rerank": true
}
```

### 系统配置

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/settings` | 获取当前配置（API Key 脱敏显示） |
| POST | `/api/settings` | 保存 API Key 配置 |
| GET | `/api/health` | 健康检查 |
