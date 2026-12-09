## 本地开发与 Docker

开发环境前端默认在 `http://localhost:3050`，通过 Vite 代理调用 `http://localhost:8000` 的后端。Docker 部署则由 FastAPI 在 8000 端口同时提供 API 和编译后的前端。

```bash
# 仓库根目录：构建并启动应用与 Qdrant
docker compose up -d --build

# 查看服务状态与日志
docker compose ps
docker compose logs -f app
```

数据库 HTTP 端口默认只绑定本机 `127.0.0.1:6333`，Dashboard 位于 `http://localhost:6333/dashboard`。应用启动自动创建和校验集合，配置 HNSW 与 payload 索引；不需要安装 SQL 扩展。

## 哪些内容需要持久化

### 镜像、容器和卷各自保存什么

![Docker 客户端向 Daemon 发出指令，Daemon 管理镜像与容器并访问 Registry](/guide/reference/engineering/docker-components.png)

图中的客户端是终端里的 `docker` 命令，Daemon 负责实际构建与启动，Registry 分发镜像。`docker compose build app` 把当前前端产物和后端代码放进应用镜像；容器启动后使用该镜像中的文件，因此只修改宿主机 Markdown 不会自动更新已部署页面。

![容器共享宿主机内核与虚拟机各自运行客户操作系统的架构对比](/guide/reference/engineering/container-vm.png)

容器图帮助理解运行隔离与资源开销。Docker Desktop 在 macOS 上还通过 Linux 虚拟机运行 Linux 容器，不能把“共享内核”理解成 Linux 容器直接使用 macOS 内核。对 KBase 来说，更直接的排错点是镜像版本、容器网络、端口和挂载。

应用容器内部通过 `http://qdrant:6333` 访问数据库，宿主机使用映射到本机的 6333 端口；容器里的 `localhost` 指向该容器自身。重建容器更新代码，数据卷则继续保存数据库和资料。这解释了为什么“重建后页面没变”和“重启后资料消失”需要分别检查镜像与挂载。

```mermaid
%% title: 应用使用的数据库与文件持久化卷
flowchart LR
  A["应用容器"] --> B[("qdrant_data<br/>文档元数据 + 向量")]
  A --> C["app_uploads<br/>原始文件 + PDF 页面预览"]
  A --> D["app_chunks<br/>JSON / Markdown 导出"]
  A --> E["app_settings<br/>模型配置"]
```

`docker compose down` 停止服务时保留数据卷。删除数据卷会影响持久化内容，操作前应先备份。备份需要同时考虑 Qdrant、上传文件、分块导出和设置，而不能只复制向量。

## 验证方式

仓库有模型配置、上传失败处理和 Qdrant 的回归测试。默认使用本地持久化引擎；设置 `TEST_QDRANT_URL` 可额外运行真实服务测试。测试使用随机集合前缀并在结束后清理。

```bash
backend/venv/bin/python -m unittest discover -s backend/tests -v
pnpm --dir frontend build
```

```bash
# 可连接本机 Qdrant；认证时追加 TEST_QDRANT_API_KEY
TEST_QDRANT_URL=http://localhost:6333 \
  backend/venv/bin/python -m unittest discover -s backend/tests -v
```

数据库测试检查两种维度、余弦分数、集合配置、失败写入隔离、显式删除以及重新连接后的持久化。模型请求使用模拟响应；这些测试验证工程行为，尚不能替代真实问答质量评测。

## 常见问题

| 现象 | 优先检查 |
| --- | --- |
| 聊天可用，上传失败 | Key 是否有 Embedding 模型权限；是否支持固定的模型 ID |
| 提示向量维度不匹配 | 模型是否返回 OpenAI 1536 / 百炼 1024 维 |
| 上传完成但检索不到 | 当前默认服务、向量模型和维度是否与入库一致；分块中是否保留了目标信息 |
| PDF 图片理解失败 | 检查错误中的页码；图片理解模型必须支持图片输入，Key 和 Base URL 与该服务商共用 |
| 图片里的内容无法检索 | 旧 PDF 需重新上传；在文档详情核对视觉识别结果、页码与原图，模糊截图可能识别不准 |
| Qdrant 初始化失败 | QDRANT_URL、API Key、容器 readiness、集合维度和距离类型 |
| 语义分块遗漏长文后半部分 | PDF 已按页及长页分批；其他格式只处理前 8000 个字符，可先使用滑动窗口 |
| 首段回答等待较久 | 问题向量化、检索、重排均在首条文本前执行 |
| 检索分数很高但回答错误 | 分数衡量向量接近程度；检查召回片段和模型回答依据 |

默认模型请求上限为：聊天 120 秒，Embedding 30 秒；OpenAI 向量默认每批 32 个分块，百炼 v4 每批最多 10 个。可通过后端环境配置调整；设置不应替代对慢请求原因的检查。

PDF 视觉调用同样使用 `LLM_TIMEOUT_SECONDS`，默认同时识别 2 个含图页面（`VISION_CONCURRENCY=2`）。视觉模型通过 `OPENAI_VISION_MODEL` / `BAILIAN_VISION_MODEL` 或 API 配置页设置，默认分别为 `gpt-4o` / `qwen-vl-plus`。识别需要额外时间与费用；失败、空结果或输出截断不会发布缺失图片知识的新版本。重新上传旧 PDF 会触发新解析，同配置的新索引可复用。页面预览位于上传卷，备份与清理时一并处理。

## 按现象定位链路

按本项目的实际入口逐步定位问题：先查资料是否完整入库，再核对召回片段，最后检查提示词和生成结果。

```mermaid
%% title: 回答不准确时，沿着症状找到该检查的环节
flowchart TB
  A["问答效果不符合预期"] --> B{"文档列表中有目标文档？"}
  B -->|"没有"| C["检查上传错误<br/>模型权限 / 数据库 / 维度"]
  B -->|"有"| D{"分块内容完整？"}
  D -->|"不完整"| E["检查解析和分块<br/>扫描件 / 截断 / 窗口参数"]
  D -->|"完整"| F{"召回片段包含答案？"}
  F -->|"没有"| G["检查检索<br/>服务商 / 问题表达 / Top K"]
  F -->|"包含"| H{"参考资料进入提示词？"}
  H -->|"没有或混杂"| I["检查上下文组织<br/>片段长度 / 噪音 / 模型限制"]
  H -->|"是"| J["对照原文检查模型回答<br/>记录问题用于回归评测"]
```

## 如何持续维护这份文档

正文位于 `frontend/src/content/guide/*.md`，导航元数据在同目录 `index.ts`。开发模式修改 Markdown 后会热更新；Docker 使用构建后的页面，需要重新构建应用。功能状态需要随实现进展维护。

项目进展的唯一数据源为同目录 `progress.ts`：维护状态、前后端与 AI 交付、验收条件、依据链接和核对日期。`/guide/progress` 由这份数据生成节点与计数；完成工作后补上实现证据，再修改状态。路线播放只用于演示。

建议每次改动功能时一并更新：对应章节的行为说明、架构或流程图、当前边界和路线图状态。接口、图表和图片路径可以自动检查；“这个功能是否已实现”仍须对照代码和测试确认。

插图与流程定义随仓库维护。调整图片、图表或节点时，同步检查路径、可读性和说明，确保通用原理图与本系统的实际实现能够对应。
