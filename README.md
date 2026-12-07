# 项目知识库系统

基于 RAG（Retrieval-Augmented Generation）架构的知识库问答系统。支持文档上传、智能分块、向量检索、Rerank 重排序、LLM 流式回答，解决长文档无法完整输入模型、LLM 幻觉、检索质量不稳定等问题。

本项目由 [Basic-Rag](https://github.com/DAgogo04/Basic-Rag) 迁入，当前仓库为 [project-knowledge-base](https://github.com/sunshine8624/project-knowledge-base)。后端、前端、部署配置及教学文档均已迁入。

## 技术栈

| 模块        | 技术                                                       |
| --------- | -------------------------------------------------------- |
| 前端        | React 18 + TypeScript + Vite + Tailwind CSS              |
| 状态管理      | Zustand                                                  |
| 后端        | Python FastAPI                                           |
| 向量数据库     | Milvus (HNSW 索引)                                         |
| Embedding | OpenAI `text-embedding-3-small` / 百炼 `text-embedding-v1` |
| LLM       | OpenAI `gpt-4o` / 百炼 `qwen-plus`                         |
| 文档解析      | pdfplumber / python-docx                                 |
| 部署        | Docker Compose（一键启动）                                     |

## 系统架构

```
Frontend (React SPA)
         |
         v
   FastAPI Backend ─── 流式 SSE 输出
         |
    +----+----+
    |         |
    v         v
 文档处理    查询问答
 Pipeline   Pipeline
    |         |
    v         v
  Milvus (向量存储与检索)
```

### 文档处理流程

```
上传文档 (PDF/DOCX/TXT/MD)
    → 文本抽取 (pdfplumber / python-docx)
    → 文本清洗 (去页码、噪音字符、多余换行)
    → 智能分块 (滑动窗口 / LLM 语义分块 / 混合模式)
    → 生成 Embedding
    → 写入 Milvus
```

### 查询问答流程

```
用户提问
    → 生成 Query Embedding
    → Milvus 向量检索 (HNSW, COSINE, top_k)
    → Rerank 重排序 (可选, LLM 打分 0-10)
    → 拼接上下文 + Prompt
    → LLM 流式生成回答 (SSE)
```

## 快速开始

### 方式一：Docker 构建并启动（推荐）

只需安装 [Docker](https://docs.docker.com/get-docker/)，无需任何其他依赖。

```bash
# 获取当前项目（已有本地目录时可跳过）
git clone https://github.com/sunshine8624/project-knowledge-base.git
cd project-knowledge-base

# 在项目根目录构建当前代码并启动全部服务（Milvus + 应用）
docker compose up -d --build
```

Compose 会自动下载 Milvus、etcd 和 MinIO 镜像。MinIO 使用 [Milvus 官方部署配置](https://github.com/milvus-io/milvus/blob/master/deployments/docker/standalone/docker-compose.yml) 中的 `milvusdb/minio:RELEASE.2024-12-18T13-15-44Z`，替代无法拉取的旧 `minio/minio` 镜像。

`deploy/` 保留上游的镜像分发配置与安装脚本，默认下载 Basic-Rag 的部署配置并使用 `meroc/rag-knowledgebase:latest` 镜像。部署当前仓库代码请使用上述根目录构建命令。

启动完成后：

1. 访问 **<http://localhost:8000>**
2. 点击侧边栏「**API 配置**」，填入 API Key、兼容接口地址及服务商支持的默认聊天模型 ID
3. 开始上传文档和问答

```bash
# 常用命令
docker compose logs -f      # 查看日志
docker compose down          # 停止服务
docker compose up -d         # 重新启动
```

### 方式二：本地开发

#### 前置依赖

- Python >= 3.10
- Node.js >= 18
- pnpm（当前仓库保留 `frontend/pnpm-lock.yaml`）
- Milvus >= 2.4（需提前启动）

#### 启动 Milvus

```bash
# 在项目根目录只启动向量数据库及其依赖
docker compose up -d etcd minio milvus
```

Milvus 的 `19530`（gRPC）和 `9091`（健康检查）端口映射到本机，供本地后端连接。

#### 启动后端

```bash
cd backend
python -m venv venv
source venv/bin/activate    # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

#### 启动前端

```bash
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

前端默认运行在 `http://localhost:3050`，通过 Vite 代理将 `/api` 请求转发到后端。

#### 配置 API Key

**方式 A：Web 页面配置（推荐）** — 访问侧边栏「API 配置」页面，填写 Key、URL 和默认聊天模型 ID 后保存。配置优先级高于环境变量。本地运行保存在 `backend/settings.json`；Docker Compose 使用 `app_settings` 数据卷中的 `/app/config/settings.json`，重建应用后仍保留配置。已有旧容器首次升级前，应先备份 `/app/settings.json` 并将其迁入配置卷。

**方式 B：环境变量** — 创建 `backend/.env` 文件：

```bash
OPENAI_API_KEY=sk-xxxxxxxx
OPENAI_BASE_URL=https://api.openai.com/v1    # 可选，可填代理地址
OPENAI_CHAT_MODEL=gpt-4o                    # 使用服务商支持的准确模型 ID
BAILIAN_API_KEY=sk-xxxxxxxx                   # 通义千问
BAILIAN_CHAT_MODEL=qwen-plus
```

## 使用指南

1. **API 配置** — 填写 API Key、URL 和默认聊天模型 ID
2. **上传文档** — 选择文件（PDF/DOCX/TXT/MD）、分块模式、模型服务商和分块分析模型。模型列表从已配置的接口读取；语义和混合分块使用所选模型，滑动窗口不调用聊天模型
3. **知识问答模型** — 在问答页顶部选择回答模型，回答与 Rerank 均使用该模型。上传分析模型与问答模型分别选择；未传模型时后端使用配置页的默认值
4. **查看文档** — 在「文档列表」页面查看已上传的文档及其分块信息，支持删除
5. **问答检索** — 进入「知识问答」页面，输入问题，系统自动检索相关文档并以流式方式生成回答。展开「检索过程」可查看每条结果的相似度分数和 Rerank 分数

## 项目结构

```
project-knowledge-base/
├── backend/
│   ├── main.py                       # FastAPI 入口, 静态文件托管
│   ├── config.py                     # 全局配置 (settings.json > 环境变量)
│   ├── settings.json                 # API Key 持久化配置 (运行时生成)
│   ├── api/
│   │   ├── document.py               # 文档上传/列表/删除接口
│   │   ├── query.py                  # 检索问答接口 (含 SSE 流式)
│   │   └── settings.py               # API Key 配置接口
│   ├── services/
│   │   ├── extract_service.py        # 文本抽取 (PDF/DOCX/TXT/MD)
│   │   ├── clean_service.py          # 文本清洗
│   │   ├── chunk_service.py          # 分块策略 (滑动窗口/语义/混合)
│   │   ├── embedding_service.py      # Embedding 生成 (OpenAI/百炼)
│   │   ├── milvus_service.py         # Milvus 连接/写入/检索/删除
│   │   └── llm_service.py            # LLM 调用 (普通 + 流式)
│   ├── models/
│   │   └── schema.py                 # Pydantic 数据模型
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── App.tsx                   # 路由 + 侧边导航栏
│   │   ├── api/ragApi.ts             # 后端 API 封装 (含 SSE 流式)
│   │   ├── store/appStore.ts         # 全局状态管理 (Zustand)
│   │   ├── pages/
│   │   │   ├── UploadPage.tsx        # 文档上传页
│   │   │   ├── DocumentListPage.tsx  # 文档列表页
│   │   │   ├── ChatPage.tsx          # 问答页
│   │   │   └── SettingsPage.tsx      # API Key 配置页
│   │   └── components/
│   │       ├── FileUploader.tsx      # 文件上传组件
│   │       ├── ChatWindow.tsx        # 聊天窗口组件 (流式输出)
│   │       └── SettingPanel.tsx      # 参数设置面板
│   └── package.json
├── deploy/
│   ├── docker-compose.yml            # 分发用 (引用 Docker Hub 镜像)
│   └── install.sh                    # 一键安装脚本
├── docs/
│   └── tutorial.md                   # 教学文档
├── Dockerfile                        # 多阶段构建 (前端编译 + 后端)
├── docker-compose.yml                # 开发用 (本地构建镜像)
└── Makefile                          # 镜像构建与推送
```

## 配置说明

### 模型切换

系统支持两类模型服务商。上传页和问答页可分别选择聊天模型，API 配置页可修改默认值。请求模型名称必须与服务商提供的模型 ID 完全一致，例如某兼容服务使用 `gpt-6.1-sol`，而不是显示名称 `GPT 6.1`。

| 配置项          | OpenAI                            | 百炼 (通义千问)                                   |
| ------------ | --------------------------------- | ------------------------------------------- |
| Embedding 模型 | `text-embedding-3-small` (1536 维) | `text-embedding-v1` (768 维)                 |
| 默认 Chat 模型 | `gpt-4o`（可配置）                 | `qwen-plus`（可配置）                        |
| API 地址       | `api.openai.com/v1`               | `dashscope.aliyuncs.com/compatible-mode/v1` |

聊天模型用于语义分块、重排和回答，不能替代 Embedding 模型。文档入库和检索要求同一服务商接口同时支持表中的向量模型；仅开通 GPT 聊天模型的密钥仍可能在向量生成阶段返回 `model_not_found`。页面会直接显示上游错误原因。

上传会先用固定短文本检查向量接口的权限和维度，通过后再分块，避免语义分析结束后才发现无法入库。向量按每批 32 个分块提交。单次聊天请求总等待上限为 120 秒，单次向量请求为 30 秒，禁用 SDK 自动重试；超时返回 504，并显示失败阶段。Docker Compose 可通过根目录 `.env` 中的 `LLM_TIMEOUT_SECONDS`、`EMBEDDING_TIMEOUT_SECONDS` 和 `EMBEDDING_BATCH_SIZE` 调整这些限制。应用日志记录各处理阶段的耗时，不记录文档内容和 API Key。

### 分块策略

| 模式         | 说明                                                     |
| ---------- | ------------------------------------------------------ |
| `sliding`  | 滑动窗口 + overlap，按 token 数切分，默认 500 tokens / 100 overlap |
| `semantic` | LLM 语义分块，调用 LLM 按语义段落切分                                |
| `hybrid`   | 混合模式，先语义分块再对超长块滑动裁剪                                    |

### Milvus 索引参数

| 参数             | 默认值    | 说明         |
| -------------- | ------ | ---------- |
| 索引类型           | HNSW   | 近似最近邻索引    |
| M              | 16     | 每层最大连接数    |
| efConstruction | 200    | 构建索引时的搜索宽度 |
| ef             | 64     | 查询时的搜索宽度   |
| metric         | COSINE | 相似度度量方式    |

## API 接口

### 文档管理

| 方法       | 路径                              | 说明                        |
| -------- | ------------------------------- | ------------------------- |
| `POST`   | `/api/document/upload`          | 上传文档（multipart/form-data） |
| `GET`    | `/api/document/list`            | 获取文档列表                    |
| `GET`    | `/api/document/{doc_id}/chunks` | 查看文档分块详情                  |
| `GET`    | `/api/document/{doc_id}/milvus` | 查看文档在向量库中的存储数据            |
| `DELETE` | `/api/document/{doc_id}`        | 删除文档及其向量数据                |

### 检索问答

| 方法     | 路径                  | 说明             |
| ------ | ------------------- | -------------- |
| `POST` | `/api/query`        | 一次性返回完整回答      |
| `POST` | `/api/query/stream` | SSE 流式返回（逐字输出） |

请求体：

```json
{
  "question": "什么是 RAG？",
  "model_provider": "openai",
  "top_k": 5,
  "use_rerank": true
}
```

### 系统配置

| 方法     | 路径              | 说明                      |
| ------ | --------------- | ----------------------- |
| `GET`  | `/api/settings` | 获取当前配置（API Key 脱敏显示）    |
| `POST` | `/api/settings` | 保存 API Key 配置（热更新，无需重启） |
| `GET` | `/api/settings/models?model_provider=openai` | 读取当前服务商的模型列表和默认聊天模型 |
| `GET`  | `/api/health`   | 服务健康检查                  |

## 构建与发布

```bash
# 构建 Docker 镜像
make build

# 推送到 Docker Hub
make push

# 本地 Docker 开发启动
make dev
```

## 教学文档

详细的实现原理和代码解读请参阅 [docs/tutorial.md](docs/tutorial.md)，涵盖：

- 向量数据库安装与使用
- Embedding、分块、Rerank 原理
- 用户旅程：从上传文档到检索问答的完整链路
- 关键代码逐行解读
