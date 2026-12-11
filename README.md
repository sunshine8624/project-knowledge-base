# 项目知识库系统

基于 RAG（Retrieval-Augmented Generation）架构的知识库问答系统。支持文档上传、智能分块、向量检索、Rerank 重排序、LLM 流式回答，解决长文档无法完整输入模型、LLM 幻觉、检索质量不稳定等问题。

本项目由 [Basic-Rag](https://github.com/DAgogo04/Basic-Rag) 迁入，当前仓库为 [project-knowledge-base](https://github.com/sunshine8624/project-knowledge-base)。后端、前端、部署配置及教学文档均已迁入。

## 技术栈

| 模块        | 技术                                                       |
| --------- | -------------------------------------------------------- |
| 前端        | React 18 + TypeScript + Vite + Tailwind CSS              |
| 状态管理      | Zustand                                                  |
| 后端        | Python FastAPI                                           |
| 向量数据库     | Qdrant (HNSW 索引)                                         |
| Embedding | OpenAI `text-embedding-3-small` / 百炼 `text-embedding-v4` |
| LLM       | OpenAI `gpt-4o` / 百炼 `qwen-plus`                         |
| 文档解析      | pdfplumber / pypdfium2 / 视觉模型自动 OCR 与图片理解 / python-docx |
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
  Qdrant (文档与向量存储、检索)
```

### 文档处理流程

```
上传文档 (PDF/DOCX/TXT/MD)
    → 文本抽取 (pdfplumber / python-docx)
    → 文本清洗 (去页码、噪音字符、多余换行)
    → 向量接口预检
    → PDF 含图页面自动识别 (截图文字、图片表格、原型与流程关系)
    → 智能分块 (滑动窗口 / LLM 语义分块 / 混合模式)
    → 生成 Embedding
    → 分批写入 Qdrant 分块，完成后发布文档元数据
```

### 查询问答流程

```
用户提问
    → 生成 Query Embedding
    → qdrant 向量检索 (HNSW, COSINE, top_k)
    → Rerank 重排序 (可选, LLM 打分 0-10)
    → 拼接上下文 + Prompt
    → LLM 流式生成回答 (SSE)
```

### PDF 自动 OCR 与图片理解

上传 PDF 后会自动检测图片、扫描页和部分矢量图形，使用默认服务的「图片理解模型」提取图片文字、表格及可见图意，与原生正文一起入库。无需在上传时描述图片；滑动窗口虽然不调用分块聊天模型，含图 PDF 仍会调用视觉模型。纯文本 PDF、TXT、Markdown 不调用视觉模型；DOCX 当前仍只提取段落文字，不识别内嵌图片。

在「API 配置 → 当前默认服务 → 图片理解模型」选择接口实际支持图片输入的模型。OpenAI 默认 `gpt-4o`，百炼默认 `qwen-vl-plus`；兼容接口可能提供不同的模型 ID，请以服务商目录为准。视觉模型与该服务商的聊天、向量调用共用 API Key 和 Base URL，无需新增密钥字段。图片识别会产生额外模型调用、费用和处理时间，上传界面显示已识别的含图页数。

PDF 按页分块，每条片段带文件名和 PDF 页码。文档详情的「PDF 图片识别」可核对整页原图与识别结果；JSON 导出保留每页正文、视觉描述、预览地址与解析版本。原始 PDF、页面预览分别保存在 `uploads/{doc_id}.pdf`、`uploads/{doc_id}.pages/`，删除或替换文档时一并清理。对话检索的是正文与视觉转录的文字，当前不会在每次问答时重新把原图发送给回答模型，也未实现图片向量检索或精确坐标引用。低清晰度图片仍可能识别不准，应结合原图核对关键数字与规则。

升级后需要将旧 PDF 再上传一次，系统会识别旧解析版本并重新处理，成功后替换旧索引。同一文件、分块参数、向量配置、解析版本和视觉模型均未变化时才复用；更换视觉模型后再次上传也会重新解析。视觉调用失败、超时或输出截断时整次导入失败并提示具体页码，不会静默跳过图片；已有同名文档继续可用。

## 快速开始

### 方式一：Docker 构建并启动（推荐）

只需安装 [Docker](https://docs.docker.com/get-docker/)，无需任何其他依赖。

```bash
# 获取当前项目（已有本地目录时可跳过）
git clone https://github.com/sunshine8624/project-knowledge-base.git
cd project-knowledge-base

# 在项目根目录构建当前代码并启动全部服务（Qdrant + 应用）
docker compose up -d --build
```

Compose 默认复用 `qdrant/qdrant:latest`，只启动 Qdrant 和应用两个服务；可通过 `QDRANT_IMAGE` 固定版本或指定镜像仓库。向量和文档信息保存在 `qdrant_data` 数据卷；文件、分块导出和 API 配置分别保存在原有应用数据卷中。

模型缓存卷 `app_models` 挂载到 `/app/model_cache`，与 Python 源码包 `/app/models` 分开。旧配置把缓存卷挂在源码目录，会遮住镜像中的新 `models/schema.py`，导致重建后仍加载旧响应结构。升级时保持原 Compose 项目名和 `app_models` 卷名，仅更新挂载目标后重新创建应用容器；卷内容原样保留，无需删除或迁移。不要使用 `docker compose down -v`，该命令会删除持久化数据卷。

`deploy/docker-compose.yml` 同样从当前仓库构建应用；安装脚本下载本仓库源码后构建，确保数据库配置与应用版本匹配。已有旧库数据请先按下方“旧库数据迁移”操作。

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
- Qdrant（本次使用 1.20.3 验证，可用下方 Docker 命令启动）

#### 启动 Qdrant

```bash
# 在项目根目录只启动向量数据库及其依赖
docker compose up -d qdrant
```

Qdrant 默认映射本机 `127.0.0.1:6333`，管理界面为 <http://localhost:6333/dashboard>。后端启动自动创建文档 payload 集合和两个不同维度的向量集合，并校验集合结构。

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

**方式 A：Web 页面配置（推荐）** — 访问侧边栏「API 配置」页面，在服务商列表中打开配置抽屉，填写 Key 和 Base URL，并选择聊天模型与向量模型。向量下拉框提供常用模型，也支持直接搜索并输入自定义模型 ID；维度自动匹配，自定义模型由接口实测，不能在页面单独修改。切换向量模型需要二次确认，后端验证接口可用性及输出维度后才保存。配置优先级高于环境变量。本地运行保存在 `backend/settings.json`；Docker Compose 使用 `app_settings` 数据卷中的 `/app/config/settings.json`，重建应用后仍保留配置。已有旧容器首次升级前，应先备份 `/app/settings.json` 并将其迁入配置卷。

**方式 B：环境变量** — 创建 `backend/.env` 文件：

```bash
MODEL_PROVIDER=openai                      # 默认服务，用于上传处理与向量检索
OPENAI_API_KEY=sk-xxxxxxxx
OPENAI_BASE_URL=https://api.openai.com/v1    # 可选，可填代理地址
OPENAI_CHAT_MODEL=gpt-4o                    # 使用服务商支持的准确模型 ID
OPENAI_VISION_MODEL=gpt-4o                  # PDF 自动 OCR 与图片理解，必须支持图片输入
BAILIAN_API_KEY=sk-xxxxxxxx                   # 通义千问
BAILIAN_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
BAILIAN_CHAT_MODEL=qwen-plus
BAILIAN_VISION_MODEL=qwen-vl-plus
VISION_CONCURRENCY=2                       # 同时识别的含图页数
```

百炼的 API Key 和 Base URL 均可在「API 配置 → 通义千问 · 百炼」中填写并保存；基础地址填写百炼控制台提供的 OpenAI 兼容地址，无需附加 `/embeddings` 或 `/chat/completions`。默认向量模型为 `text-embedding-v4`（1024 维），也可选择其他向量模型，聊天模型单独设置。Docker Compose 支持从根目录 `.env` 读取 `BAILIAN_*` 变量；页面保存的配置优先。

API 配置中始终只有一个默认服务，可在服务商列表点击「设为默认」。上传页面自动使用该服务的聊天模型处理语义分块、使用其向量模型入库，无需再次选择模型。新对话默认读取这套配置中的聊天模型，之后仍可从输入框旁切换回答模型；手动选择按对话保存。切换回答模型不会改变问题向量化与检索的配置，检索继续匹配默认服务的向量空间。

知识问答支持多个对话同时生成回答。切换菜单、历史对话或新建对话时，已有请求会在后台继续；返回原对话可查看实时进度与已生成内容。每个对话同一时间只处理一个问题，停止、删除或清空只取消对应对话的请求。记录保存在当前浏览器；刷新或关闭页面后连接会结束，未完成的回答保留已有内容，不会自动续传。

向量索引按服务商、模型 ID 和维度隔离，相同维度的不同模型也不会混检。原有默认模型继续使用原集合，无需迁移；切换模型后，旧文档及向量保留并可查看，切回原模型可继续检索。若希望新模型检索旧资料，需要重新上传，不会自动重建历史文档。同名文件内容、分块配置及模型未变时直接复用；发生变化时，等新版导入成功后替换旧版。如需同时保留两版，请使用不同文件名。缺少模型元数据的旧版百炼文档仍需重新入库。上传、问题向量化和检索使用不可变配置快照，处理中途切换不会混用新旧模型。

## 使用指南

点击应用左上角「RAG 知识库」可进入独立的**项目文档中心**，也可直接访问 `/guide`。文档包含当前实现、RAG 图解、交互式入库与检索流程、数据库结构、排错流程及 LangGraph 演进规划；规划章节明确标注尚未实现。

「LangGraph 接入设计」补充 LangChain 模型配置与 HelloWorld、Model I/O、多模型工厂、异常与超时、异步流式及 SSE 适配，并提供不依赖模型 API 的最小条件图实验。框架示例用于独立学习与接入设计，当前业务仍使用原有 SDK 和服务函数。

「Qdrant 与向量存储」结合参考教程原图、可运行入门代码、集合 / payload 说明、余弦交互实验、发布动画和 ES mapping / 查询案例；ES 部分明确标注为参考与规划。

「项目讲解与面试复盘」提供 90 秒 / 三分钟介绍稿、24 道技术追问、四个工程复盘、现场演示与评测 / 简历证据；演练区与正文使用同一题库。「深度研搜与多智能体」按 KBase 当前架构梳理规划、委派、证据、上下文、任务事件与报告交付，保留原理图并使用本项目页面截图，研究执行能力仍为规划。

正文保存在 `frontend/src/content/guide/*.md`，目录和更新日期在同目录的 `index.ts` 中维护。开发模式下修改正文会热更新，Docker 部署需要重新构建应用。参考教程原图存放在 `frontend/public/guide/reference/`，来源和许可随图片一同保留。

手册另补充了 66 幅跨模块原理图，覆盖模型输入输出、上下文、工具协议、LangGraph、元数据问数、微调与工程部署等 16 个章节。每组图解结合 KBase 当前代码或后续方案说明；[知识点覆盖记录](docs/guide-knowledge-coverage.md) 维护教程模块的对应关系，素材目录保存源版本和逐文件校验值。阅读页不跳转到参考教程。

应用菜单的「项目进展」指向 `/guide/progress`，提供可点击里程碑、路线导览、全栈交付和验收说明。唯一进度数据源为 `frontend/src/content/guide/progress.ts`；已完成基线、下一步优先和后续规划分别显示，动画不代表后台执行。长期章节覆盖企业蓝图、知识工程、元数据问数、核心开发框架、深度研搜、模型调试与微调，以及项目面试复盘。

「可视化图谱」指向 `/guide/visual-atlas`，使用 ECharts 展示系统关系、能力树和建设阶段；文档管理页则依据实际文档列表展示分块数量与配置分布。图表按需加载，容器变化时自动缩放；关系图与规划状态不代表运行监控数据。

1. **API 配置** — 填写 API Key、URL、默认聊天模型、图片理解模型和向量模型
2. **上传文档** — 选择文件（PDF/DOCX/TXT/MD）和分块参数，自动使用默认服务配置。PDF 图片在后台识别，无需填写图片描述；滑动窗口不调用分块聊天模型，但含图 PDF 需要视觉模型
3. **知识问答模型** — 在问答页顶部选择回答模型，回答与 Rerank 均使用该模型。上传分析模型与问答模型分别选择；未传模型时后端使用配置页的默认值
4. **查看文档** — 在「文档列表」页面查看已上传的文档及其分块信息，支持删除
5. **问答检索** — 进入「知识问答」页面，输入问题，系统自动检索相关文档并以流式方式生成回答。展开「检索过程」可查看每条结果的相似度分数和 Rerank 分数

文档列表从 Qdrant 读取，后端重启后仍可查看和删除。删除文档时，应用先撤下发布状态，再按 `doc_id` 删除分块、元数据、上传文件和分块导出；中断后可重试清理。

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
│   │   ├── qdrant_service.py       # Qdrant 文档 payload、分块发布与 HNSW 检索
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
| Embedding 模型 | `text-embedding-3-small` (1536 维) | `text-embedding-v4` (1024 维)                 |
| 默认 Chat 模型 | `gpt-4o`（可配置）                 | `qwen-plus`（可配置）                        |
| API 地址       | `api.openai.com/v1`               | `dashscope.aliyuncs.com/compatible-mode/v1` |

聊天模型用于语义分块、重排和回答，不能替代 Embedding 模型。表中是默认向量配置；实际模型可在配置页选择。文档入库和检索要求服务商接口支持选定的向量模型；仅开通 GPT 聊天模型的密钥仍可能在向量生成阶段返回 `model_not_found`。页面会直接显示上游错误原因。

上传会先用固定短文本检查向量接口的权限和维度，通过后再分块，避免语义分析结束后才发现无法入库。OpenAI 向量默认每批 32 个分块，百炼 v4 每批最多 10 个。单次聊天请求总等待上限为 120 秒，单次向量请求为 30 秒，禁用 SDK 自动重试；超时返回 504，并显示失败阶段。Docker Compose 可通过根目录 `.env` 中的 `LLM_TIMEOUT_SECONDS`、`EMBEDDING_TIMEOUT_SECONDS` 和 `EMBEDDING_BATCH_SIZE` 调整这些限制；百炼批量大小仍受 10 条上限约束。应用日志记录各处理阶段的耗时，不记录文档内容和 API Key。

### Qdrant 连接与数据结构

本地开发可将根目录 `.env.example` 复制为 `.env`，或在 `backend/.env` 设置：

```dotenv
QDRANT_URL=http://localhost:6333
QDRANT_API_KEY=
QDRANT_COLLECTION_PREFIX=rag
QDRANT_TIMEOUT_SECONDS=30
QDRANT_BATCH_SIZE=64
```

Compose 自动设置容器内部地址 `http://qdrant:6333`，不受本地 `QDRANT_URL` 影响。连接外部服务时设置 `QDRANT_DOCKER_URL`；服务与客户端共用 `QDRANT_API_KEY`，数据库端口默认只绑定本机。宿主机端口可用 `QDRANT_PORT` 修改。

- `rag_documents`：无向量集合；payload 保存文档信息、分块参数、创建时间和发布状态。
- `rag_chunks_openai`：1536 维 COSINE 向量；payload 包含 `doc_id`、`chunk_index`、`content`。
- `rag_chunks_bailian_v4`：1024 维 COSINE 向量；payload 字段相同。

点 ID 为确定性 UUIDv5。先分批写分块，完成后发布文档记录；分块失败时尽力清理，未发布文档的孤立点不会进入检索。Qdrant 不提供跨集合事务。检索按服务商选集合，并限制为已发布文档；删除采用撤下状态、清理分块、删除记录的顺序。

COSINE 集合会归一化向量，查询直接返回相似度 `score`，越大越相似，理论范围为 `[-1, 1]`。详情页展示归一化后的数据库向量。当前每次检索会读取已发布文档 ID 作为过滤条件，大型知识库需评估这一开销。

### 旧库数据迁移

保留旧库和数据卷，迁移期间暂停上传与删除。迁移工具只读源数据、复制已有向量，不会再次调用模型。正常运行无需安装历史数据库驱动。

```bash
backend/venv/bin/python -m pip install -r backend/requirements-migration.txt
docker compose up -d qdrant

# PostgreSQL / pgvector → Qdrant；连接串按旧库实际配置填写
backend/venv/bin/python backend/scripts/migrate_pgvector.py \
  --source-url postgresql://rag:rag_local_dev@localhost:5432/rag_knowledge_base --dry-run
backend/venv/bin/python backend/scripts/migrate_pgvector.py \
  --source-url postgresql://rag:rag_local_dev@localhost:5432/rag_knowledge_base

# 历史 Milvus → Qdrant
# 可用 deploy/docker-compose.milvus.yml 启动只供迁移的旧服务
backend/venv/bin/python backend/scripts/migrate_milvus.py --dry-run
backend/venv/bin/python backend/scripts/migrate_milvus.py
```

Docker 部署可在切换前用 `docker cp <旧应用容器>:/app/chunk_results/. backend/chunk_results/` 备份导出。保持原 Compose 项目名及 `app_uploads`、`app_chunks`、`app_settings`、`app_models` 卷名，应用重建后继续使用原文件与设置。PostgreSQL 迁移复用原导出；Milvus 工具缺失导出时会重建。工具重复执行会核对元数据、文本与归一化向量后跳过；发现冲突会停止。确认迁移及检索正常后再停止旧服务，旧卷留作回退。

### 分块策略

| 模式         | 说明                                                     |
| ---------- | ------------------------------------------------------ |
| `sliding`  | 滑动窗口 + overlap，按 token 数切分，默认 500 tokens / 100 overlap |
| `semantic` | LLM 语义分块，调用 LLM 按语义段落切分                                |
| `hybrid`   | 当前复用语义分块；语义分块后裁剪超长块的完整混合流程尚待实现             |

### Qdrant 索引参数

| 参数             | 默认值    | 说明         |
| -------------- | ------ | ---------- |
| 索引类型           | HNSW   | 近似最近邻索引    |
| M              | 16     | 每层最大连接数    |
| ef_construct | 200    | 构建索引时的搜索宽度 |
| hnsw_ef      | 64     | 查询时的搜索宽度   |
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
pnpm --dir frontend test:chat
pnpm --dir frontend test:stream
pnpm --dir frontend build
```

默认测试使用 Qdrant 客户端的本地持久化引擎，不需要 Docker。设置 `TEST_QDRANT_URL` 后，还会在真实服务上运行相同用例：两个维度、余弦分数、服务商隔离、失败批次不可见、分页、删除、API 上传/检索和重连持久化。测试集合使用随机前缀，结束后清理；模型接口使用模拟响应，不消耗 API 额度。

```bash
TEST_QDRANT_URL=http://localhost:6333 \
  backend/venv/bin/python -m unittest discover -s backend/tests -v
```

服务开启认证时追加 `TEST_QDRANT_API_KEY`。

## 教学文档

详细的实现原理和代码解读请参阅 [docs/tutorial.md](docs/tutorial.md)，涵盖：

- 向量数据库安装与使用
- Embedding、分块、Rerank 原理
- 用户旅程：从上传文档到检索问答的完整链路
- 关键代码逐行解读

工作台总览可访问 `/dashboard`，应用品牌与导航均可进入。界面按 `ui-prototype/index.html` 的交互结构实现，统计取自现有文档接口；效果和耗时尚未采集时显示待接入。用户区域当前固定为「开发者 / 演示用户」，不代表已实现登录与服务端权限。

## 后期计划延伸

**Super Claw 测试数据准备**拟复用现有知识检索能力，根据研发或测试人员描述的目标，在 QA 环境准备前置数据。首个场景是准备一张申请人可以直接测试提交的核销草稿。应用内项目文档的最后一章收录了流程、实现设计与验收条件。参阅[章节正文](frontend/src/content/guide/test-data-mvp.md)、[离线图文方案](docs/super-claw-test-data-mvp.html)或 [PDF 评审稿](output/pdf/super-claw-test-data-mvp.pdf)。
