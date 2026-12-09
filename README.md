# 项目知识库系统

基于 RAG（Retrieval-Augmented Generation）架构的知识库问答系统。支持文档上传、智能分块、向量检索、Rerank 重排序、LLM 流式回答，解决长文档无法完整输入模型、LLM 幻觉、检索质量不稳定等问题。

本项目由 [Basic-Rag](https://github.com/DAgogo04/Basic-Rag) 迁入，当前仓库为 [project-knowledge-base](https://github.com/sunshine8624/project-knowledge-base)。后端、前端、部署配置及教学文档均已迁入。

## 技术栈

| 模块        | 技术                                                       |
| --------- | -------------------------------------------------------- |
| 前端        | React 18 + TypeScript + Vite + Tailwind CSS              |
| 状态管理      | Zustand                                                  |
| 后端        | Python FastAPI                                           |
| 向量数据库     | PostgreSQL 16 + pgvector (HNSW 索引)                                         |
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
  PostgreSQL + pgvector (文档与向量存储、检索)
```

### 文档处理流程

```
上传文档 (PDF/DOCX/TXT/MD)
    → 文本抽取 (pdfplumber / python-docx)
    → 文本清洗 (去页码、噪音字符、多余换行)
    → 智能分块 (滑动窗口 / LLM 语义分块 / 混合模式)
    → 生成 Embedding
    → 在 PostgreSQL 事务中写入文档信息及向量
```

### 查询问答流程

```
用户提问
    → 生成 Query Embedding
    → pgvector 向量检索 (HNSW, COSINE, top_k)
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

# 在项目根目录构建当前代码并启动全部服务（PostgreSQL + pgvector + 应用）
docker compose up -d --build
```

Compose 使用 `pgvector/pgvector:0.8.0-pg16`，只启动 PostgreSQL 和应用两个服务。向量和文档信息保存在 `postgres_data` 数据卷；文件、分块导出和 API 配置分别保存在原有应用数据卷中。

模型缓存卷 `app_models` 挂载到 `/app/model_cache`，与 Python 源码包 `/app/models` 分开。旧配置把缓存卷挂在源码目录，会遮住镜像中的新 `models/schema.py`，导致重建后仍加载旧响应结构。升级时保持原 Compose 项目名和 `app_models` 卷名，仅更新挂载目标后重新创建应用容器；卷内容原样保留，无需删除或迁移。不要使用 `docker compose down -v`，该命令会删除持久化数据卷。

`deploy/docker-compose.yml` 同样从当前仓库构建应用；安装脚本下载本仓库源码后构建，确保数据库配置与应用版本匹配。已有 Milvus 数据请先按下方“旧 Milvus 数据迁移”操作。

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
- PostgreSQL 16 + pgvector >= 0.8.0（可用下方 Docker 命令启动）

#### 启动 PostgreSQL + pgvector

```bash
# 在项目根目录只启动向量数据库及其依赖
docker compose up -d postgres
```

PostgreSQL 默认只映射本机 `127.0.0.1:5432`。后端首次启动自动启用 `vector` 扩展、创建文档表及两张向量表，并建立 HNSW 索引。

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

点击应用左上角「RAG 知识库」可进入独立的**项目文档中心**，也可直接访问 `/guide`。文档包含当前实现、RAG 图解、交互式入库与检索流程、数据库结构、排错流程及 LangGraph 演进规划；规划章节明确标注尚未实现。

正文保存在 `frontend/src/content/guide/*.md`，目录和更新日期在同目录的 `index.ts` 中维护。开发模式下修改正文会热更新，Docker 部署需要重新构建应用。参考教程原图存放在 `frontend/public/guide/reference/`，来源和许可随图片一同保留。

应用菜单的「项目进展」指向 `/guide/progress`，提供可点击里程碑、路线导览、全栈交付和验收说明。唯一进度数据源为 `frontend/src/content/guide/progress.ts`；已完成基线、下一步优先和后续规划分别显示，动画不代表后台执行。长期章节覆盖企业蓝图、知识工程、元数据问数、核心开发框架、深度研搜、模型调试与微调，以及项目面试复盘。

「可视化图谱」指向 `/guide/visual-atlas`，使用 ECharts 展示系统关系、能力树和建设阶段；文档管理页则依据实际文档列表展示分块数量与配置分布。图表按需加载，容器变化时自动缩放；关系图与规划状态不代表运行监控数据。

1. **API 配置** — 填写 API Key、URL 和默认聊天模型 ID
2. **上传文档** — 选择文件（PDF/DOCX/TXT/MD）、分块模式、模型服务商和分块分析模型。模型列表从已配置的接口读取；语义和混合分块使用所选模型，滑动窗口不调用聊天模型
3. **知识问答模型** — 在问答页顶部选择回答模型，回答与 Rerank 均使用该模型。上传分析模型与问答模型分别选择；未传模型时后端使用配置页的默认值
4. **查看文档** — 在「文档列表」页面查看已上传的文档及其分块信息，支持删除
5. **问答检索** — 进入「知识问答」页面，输入问题，系统自动检索相关文档并以流式方式生成回答。展开「检索过程」可查看每条结果的相似度分数和 Rerank 分数

文档列表从 PostgreSQL 读取，后端重启后仍可查看和删除。删除文档时，数据库通过外键级联删除向量分块，并清理对应的上传文件和分块导出。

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
│   │   ├── pgvector_service.py       # PostgreSQL 文档/向量事务、HNSW 检索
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
│   ├── docker-compose.yml            # 从当前仓库构建部署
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

### PostgreSQL 连接与数据结构

本地开发可将根目录 `.env.example` 复制为 `.env`，或在 `backend/.env` 设置：

```dotenv
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_DB=rag_knowledge_base
POSTGRES_USER=rag
POSTGRES_PASSWORD=rag_local_dev
POSTGRES_POOL_SIZE=8
```

也支持 `DATABASE_URL=postgresql://user:password@host:5432/database`，其优先级高于独立连接参数。连接已有 PostgreSQL 时，需要先安装 pgvector 扩展文件，并由管理员执行 `CREATE EXTENSION IF NOT EXISTS vector;`，或授予应用账号启用扩展的权限。Compose 已包含扩展文件。外部部署请设置自己的数据库密码；已有数据卷的账号密码需在 PostgreSQL 中修改，单改环境变量不会修改已初始化账号。

- `rag_documents`：文档名称、服务商、分块参数、分块数、创建时间。
- `rag_chunks_openai`：文本、文档外键、分块顺序及 `vector(1536)`。
- `rag_chunks_bailian`：同上，使用 `vector(768)`。

文档信息与分块在同一事务中写入；分块错误会整体回滚。不同服务商分表，检索时按服务商选择表。余弦距离通过 `<=>` 计算，接口返回 `score = 1 - distance`，分数越大越相似，理论范围为 `[-1, 1]`。

如果 Docker Hub 的 pgvector 镜像不可达，可从官方 PostgreSQL 镜像和 pgvector 官方源码自行构建：

```bash
docker build -f deploy/Dockerfile.pgvector -t project-knowledge-base-pgvector:0.8.0-pg16 .
# 在根目录 .env 增加以下配置，再按正常 Compose 命令启动
# POSTGRES_IMAGE=project-knowledge-base-pgvector:0.8.0-pg16
```

### 旧 Milvus 数据迁移

首次切换前保留旧容器和数据卷，暂停上传、删除，避免迁移期间源数据变化。迁移脚本直接复制已有向量，无需再次调用模型。

```bash
# 同时保留旧库并启动新库（从仓库根目录运行）
docker compose -f docker-compose.yml -f deploy/docker-compose.milvus.yml up -d postgres milvus

# Docker 部署的分块元数据先复制到本地，保留文档名和分块参数
docker compose cp app:/app/chunk_results/. backend/chunk_results/

# 安装仅迁移所需的旧 SDK
backend/venv/bin/python -m pip install -r backend/requirements-migration.txt
backend/venv/bin/python backend/scripts/migrate_milvus.py --dry-run
backend/venv/bin/python backend/scripts/migrate_milvus.py

# 将详情导出同步回应用卷，再构建切换
# （使用本地后端时无需此复制命令）
docker compose cp backend/chunk_results/. app:/app/chunk_results/
docker compose up -d --build app

# 确认文档列表、检索正常后停止旧服务，保留旧卷用于回退
docker compose -f docker-compose.yml -f deploy/docker-compose.milvus.yml stop milvus etcd minio
```

如果旧后端从本地运行，直接使用本地 `backend/chunk_results/` 即可。也可通过 `--chunk-results` 指定元数据目录，通过 `--milvus-host`、`--milvus-port`、`--collection-prefix` 指定旧库。缺失元数据时会使用文档 ID 作为名称并重建分块详情。脚本按文档事务写入，重复执行会核对已有数据后跳过；发现冲突会停止，不覆盖目标数据。迁移工具会按服务商读取全部源分块，大型知识库需要预留相应内存。确认完成前请保留旧数据卷。

### 分块策略

| 模式         | 说明                                                     |
| ---------- | ------------------------------------------------------ |
| `sliding`  | 滑动窗口 + overlap，按 token 数切分，默认 500 tokens / 100 overlap |
| `semantic` | LLM 语义分块，调用 LLM 按语义段落切分                                |
| `hybrid`   | 当前复用语义分块；语义分块后裁剪超长块的完整混合流程尚待实现             |

### pgvector 索引参数

| 参数             | 默认值    | 说明         |
| -------------- | ------ | ---------- |
| 索引类型           | HNSW   | 近似最近邻索引    |
| M              | 16     | 每层最大连接数    |
| ef_construction | 200    | 构建索引时的搜索宽度 |
| ef_search      | 64     | 查询时的搜索宽度   |
| metric         | COSINE | 相似度度量方式    |

## API 接口

### 文档管理

| 方法       | 路径                              | 说明                        |
| -------- | ------------------------------- | ------------------------- |
| `POST`   | `/api/document/upload`          | 上传文档（multipart/form-data） |
| `GET`    | `/api/document/list`            | 获取文档列表                    |
| `GET`    | `/api/document/{doc_id}/chunks` | 查看文档分块详情                  |
| `GET`    | `/api/document/{doc_id}/vectors` | 查看文档在向量库中的存储数据            |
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

## 测试

```bash
backend/venv/bin/python -m unittest discover -s backend/tests -v
pnpm --dir frontend build
```

真实数据库测试需要专用测试库。设置 `TEST_DATABASE_URL` 后运行同一测试命令，可验证两种维度、余弦分数、HNSW 索引、事务回滚、级联删除，以及上传后重启仍可读取文档。模型接口使用模拟响应，不消耗 API 额度。

```bash
docker compose exec postgres createdb -U rag rag_knowledge_base_test
TEST_DATABASE_URL=postgresql://rag:rag_local_dev@localhost:5432/rag_knowledge_base_test \
  backend/venv/bin/python -m unittest discover -s backend/tests -v
```

## 教学文档

详细的实现原理和代码解读请参阅 [docs/tutorial.md](docs/tutorial.md)，涵盖：

- 向量数据库安装与使用
- Embedding、分块、Rerank 原理
- 用户旅程：从上传文档到检索问答的完整链路
- 关键代码逐行解读

工作台总览可访问 `/dashboard`，应用品牌与导航均可进入。界面按 `ui-prototype/index.html` 的交互结构实现，统计取自现有文档接口；效果和耗时尚未采集时显示待接入。用户区域当前固定为「开发者 / 演示用户」，不代表已实现登录与服务端权限。
