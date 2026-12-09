## 为什么考虑 LangGraph

当前 RAG 主要是顺序流程。当系统需要条件检索、并行召回、可观测节点、会话状态和中断恢复时，用图表达流程会更清楚。

**本章包含框架入门实验与接入设计，当前项目尚未安装或使用 LangChain、LangGraph。** 现有问答通过 OpenAI 兼容 SDK、普通服务函数和 SSE 完成。下面先打通模型调用，再组织成图；接入时复用 Qdrant、模型服务和现有页面。

建议按「配置与最小调用 → 消息与解析 → 模型服务封装 → 异步与流式 → 图与状态 → 恢复与验收」阅读。代码块中的框架示例用于独立实验，不代表已经接入业务接口。

## LangChain 与 LangGraph 怎样配合

| 层次 | 解决的问题 | KBase 对应位置 |
| --- | --- | --- |
| 模型 SDK | 按服务商协议发送请求，接收完整消息或增量 | 当前 `backend/services/llm_service.py` |
| LangChain | 统一模型、消息、模板、解析器和工具的调用方式 | 可作为模型服务的内部实现，先独立验证 |
| LangGraph | 用状态、节点、边和条件路由组织执行过程 | 计划承接查询服务的编排 |
| FastAPI 与 SSE | 校验请求，把业务结果和执行事件传给页面 | 当前 `backend/api/query.py` |

LangGraph 节点可以调用现有 Python 函数或 SDK，也可以调用 LangChain Runnable。先把原有函数包装成节点就能验证编排，不需要先把所有模型调用都换一遍。

```mermaid
%% title: 从模型调用到工作流与页面输出的职责分工
flowchart LR
  A["请求配置<br/>服务商、模型、检索参数"] --> B["LangGraph<br/>状态与节点调度"]
  B --> C["业务服务<br/>检索、重排、生成"]
  C --> D["模型适配<br/>现有 SDK 或 LangChain"]
  B --> E["事件适配<br/>节点更新与回答增量"]
  E --> F["FastAPI SSE<br/>React 页面"]
```

## 先跑通一次模型调用

### 调用配置先对齐三项

API Key 决定以谁的身份调用，模型 ID 决定调用哪个模型，Base URL 决定请求发往哪个接口。三项必须来自同一个可用的服务配置；模型在其他平台存在，并不意味着当前 Key 和地址也能访问它。

| 配置 | 当前项目的来源 | 常见错误 |
| --- | --- | --- |
| API Key | 配置页保存的设置优先，环境变量兜底 | Key 为空、无权限或已失效 |
| 聊天模型 ID | 问答 / 上传页面的选择，未指定时使用服务商默认模型 | 把界面展示名当成 API 模型 ID |
| Base URL | OpenAI / 兼容接口由配置提供，百炼使用项目固定地址 | 误填控制台网页地址或完整 `/chat/completions` 路径 |

当前百炼兼容地址为 `https://dashscope.aliyuncs.com/compatible-mode/v1`。其他区域或网关应按实际部署核对。这里的「兼容 OpenAI 协议」描述调用协议，不代表模型由 OpenAI 提供，也不保证所有工具、结构化输出和流式用量字段都受支持。

### 在隔离环境安装实验依赖

使用 Python 3.10 或以上、且与所选包版本兼容的环境。先核对解释器，再安装框架，避免把实验依赖混入当前后端环境：

```bash
python3 -m venv /tmp/kbase-framework-lab
source /tmp/kbase-framework-lab/bin/activate
python -m pip install "langchain>=1,<2" "langchain-openai>=1,<2" "langgraph>=1,<2" python-dotenv
python -m pip check
python -c "import sys; from importlib.metadata import version; print(sys.executable); print({p: version(p) for p in ('langchain', 'langchain-openai', 'langgraph')})"
```

上面的主版本范围用于选择 1.x API。实验通过后应记录并锁定实际安装版本，再决定是否修改业务依赖；当前 `backend/requirements.txt` 不包含这两个框架。厂商专用集成通常需要另装对应包，统一入口不会自动安装它们。

### HelloWorld 与消息返回值

在本地环境变量或实验脚本所在目录的 `.env` 中配置 `BAILIAN_API_KEY`，可选配置 `BAILIAN_CHAT_MODEL`。下面的脚本独立读取环境变量，不读取产品配置页保存的设置：

```python
import os
from pathlib import Path

from dotenv import load_dotenv
from langchain.chat_models import init_chat_model

load_dotenv(Path(__file__).with_name(".env"))
api_key = os.getenv("BAILIAN_API_KEY", "").strip()
if not api_key:
    raise ValueError("请先配置 BAILIAN_API_KEY")

model = init_chat_model(
    model=os.getenv("BAILIAN_CHAT_MODEL", "qwen-plus"),
    model_provider="openai",
    api_key=api_key,
    base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
    temperature=0,
    timeout=30,
    max_retries=0,
)

response = model.invoke([
    ("system", "你是知识库助手，请用一句话作答。"),
    ("human", "RAG 中的检索解决什么问题？"),
])
print(response.content)
```

`invoke()` 返回聊天消息对象，正文通常在 `.content` 中。消息还可能包含工具调用、用量和服务商元信息；文本与多模态模型的 `content` 可能分别是字符串和内容块列表。实际封装要明确哪些字段用于回答、哪些用于统计，不能直接把整个消息对象转成字符串展示。

`init_chat_model()` 根据 `model_provider` 创建具体集成。这里填写 `openai`，是因为百炼走 OpenAI 兼容接口；项目请求中的 `bailian` 则是业务配置名称，两者需要显式映射。

直接使用 `from langchain_openai import ChatOpenAI` 并传入相同配置也可以。`ChatOpenAI` 在 1.x 中仍是有效入口；统一工厂与具体类是组织方式的选择，不能仅凭类名判断代码已经过时。

## Model I/O 从消息到可用结果

### 输入、推理与解析各自负责什么

| 阶段 | 要处理的内容 | 本项目中的例子 |
| --- | --- | --- |
| 输入组织 | 角色消息、问题、资料、变量与长度预算 | 给回答模型提供问题和检索上下文 |
| 模型调用 | 模型选择、参数、超时、完整或流式返回 | 当前 `call_llm()`、`stream_answer()` |
| 输出解析 | 提取文本、读取工具调用、解析并校验结构 | 当前重排读取 JSON 中的 `scores` |

System 消息描述任务和约束，Human / User 消息承载问题与资料，AI / Assistant 消息保存模型回复，Tool 消息承载一次工具执行结果。前端聊天记录只有被后端读取并放进本轮消息，才会参与推理；创建模型对象不会自动保存多轮记忆。

聊天模型生成消息，Embedding 模型生成检索向量。切换聊天模型可以影响回答风格、成本与重排，但切换 Embedding 模型还涉及维度、向量空间与重新入库，详见 [Qdrant 与向量存储](/guide/storage)。

### 参数与结果要按用途选择

| 项目 | 理解方式 | 实验时记录什么 |
| --- | --- | --- |
| `temperature` | 调整采样随机性；可用范围取决于模型 | 固定问题重复运行的差异，不能把 0 当作完全确定性保证 |
| 输出长度限制 | 限制生成长度，参数名与支持情况依集成而定 | 是否截断、终止原因与输出是否完整 |
| `timeout` | 集成层的请求等待设置 | 连接超时、读取超时及整条查询的总耗时 |
| `max_retries` | 传输 / 服务异常的重试次数 | 实际调用次数与总等待，避免 SDK、链和图重复重试 |
| 消息元信息 | 模型 ID、终止原因、用量等可选字段 | 缺字段时仍能完成问答，用量以服务商实际返回为准 |

输入、历史、资料、工具结果和输出共同占用上下文预算。输出长度上限不能替代输入裁剪，token 也不等于汉字数。流式统计需确认模型与网关是否提供用量，不能用字符数冒充真实 token 账单。

### 模板、模型与解析器组成一条链

在前面的 `model` 基础上，可以把输入组织和文本提取组合起来：

```python
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate

prompt = ChatPromptTemplate.from_messages([
    ("system", "你是知识库助手。依据资料作答；资料不足时说明不足。"),
    ("human", "参考资料：\n{context}\n\n问题：\n{question}"),
])
chain = prompt | model | StrOutputParser()

answer = chain.invoke({
    "context": "KBase 用 Qdrant 保存文档片段与向量。",
    "question": "文档向量保存在哪里？",
})
print(answer)
```

`|` 表示把前一步输出交给后一步，这是 LCEL 的串行组合。`StrOutputParser` 提取文本；需要重排分数或检索计划时，应另定义结构，再做类型、数量、分数范围与业务含义校验。JSON 能解析，不代表分数与候选片段一一对应。

## 把模型调用封装成项目服务

### 配置、模型工厂与业务节点分开

后续接入时可以保留 `llm_service.py` 的对外职责，把内部初始化收敛到模型工厂。下面是**基于现有配置模块的工厂草案**，应放在能导入 `backend/config.py` 的后端实验环境中验证：

```python
import config
from langchain.chat_models import init_chat_model
from langchain_core.language_models.chat_models import BaseChatModel


def build_chat_model(
    provider: str,
    chat_model: str | None = None,
) -> BaseChatModel:
    if provider == "bailian":
        api_key = config.BAILIAN_API_KEY
        base_url = config.BAILIAN_BASE_URL
        default_model = config.BAILIAN_CHAT_MODEL
    elif provider == "openai":
        api_key = config.OPENAI_API_KEY
        base_url = config.OPENAI_BASE_URL
        default_model = config.OPENAI_CHAT_MODEL
    else:
        raise ValueError("不支持的模型服务商")

    model_id = (chat_model or "").strip() or default_model.strip()
    if not api_key.strip() or not base_url.strip() or not model_id:
        raise ValueError("请检查服务商 Key、接口地址和默认模型")

    return init_chat_model(
        model=model_id,
        model_provider="openai",
        api_key=api_key,
        base_url=base_url,
        temperature=0,
        timeout=config.LLM_TIMEOUT_SECONDS,
        max_retries=0,
    )
```

业务节点只接收所需依赖和消息，避免重复读取 Key、猜测模型名和拼接接口地址。当前配置页设置优先于环境变量，工厂也应沿用这条规则，不能接入框架后只读取 `.env`，让页面修改失效。

这里的 `timeout` 是模型集成配置，还需要查询级的总截止时间。当前 SDK 服务使用 `request_deadline()` 包住完整调用与流式消费；替换为框架时需要实现等价的总时限，并核对取消后资源是否释放。

### 多模型共存与角色分工

可以通过 `build_chat_model("bailian")` 和 `build_chat_model("openai", chat_model="服务商支持的模型ID")` 创建独立对象。每个对象关联自己的配置，变量或注册表按用途命名，避免创建第二个模型时覆盖第一个。

| 角色 | 当前项目行为 | 后续可做的实验 |
| --- | --- | --- |
| 上传分析 | 语义 / 混合分块使用上传页选择的模型 | 对比分块质量、耗时和格式通过率 |
| 问答与重排 | 两者使用问答页当前选择的模型 | 验证重排与回答分开选型是否有收益 |
| 备用模型 | 尚无自动故障切换 | 明确允许降级的错误、预算与页面提示 |

「能创建两个实例」只是多模型共存的起点。自动路由、模型质量评测、成本预算和失败切换都需要单独实现。增加聊天服务商也不能直接复用另一个服务商的 Embedding 集合。

### 配置错误、调用失败与解析失败分别处理

| 类型 | 示例 | 建议处理 |
| --- | --- | --- |
| 配置错误 | Key 缺失、模型名为空、服务商不受支持 | 发请求前校验，返回可修改的配置项 |
| 鉴权与请求错误 | Key 无权限、模型不存在、参数不受支持 | 说明可排查原因，不无差别重试 |
| 暂时性故障 | 限流、网络波动、服务不可用 | 按可重试错误设置退避、次数与总预算 |
| 输出错误 | JSON 非法、分数数量不匹配、必要字段缺失 | 单独校验并记录解析阶段，决定降级或失败 |
| 用户取消 | 页面停止生成或连接断开 | 结束上游消费，保留取消终态 |

日志建议包含请求 ID、节点、业务服务商、模型 ID、耗时、重试次数和异常类型，避免记录 Key、鉴权头及完整敏感资料。配置异常和调用异常应保留各自语义；一个宽泛的 `except Exception` 再返回空字符串，会让前端误以为任务正常完成。

当前重排失败会保留原顺序继续回答，尚没有独立的降级事件和贯穿所有节点的 trace ID。这两项应在接入前补足，才能判断图迁移有没有改变原有行为。

## 一次性、异步与流式调用

### 四个入口分别用于什么

| 入口 | 返回方式 | 适用位置 |
| --- | --- | --- |
| `invoke()` | 同步等待完整结果 | 本地最小实验、同步脚本 |
| `ainvoke()` | 异步等待完整结果 | FastAPI 中不需要增量展示的模型调用 |
| `stream()` | 同步迭代增量 | 终端逐段打印、同步消费者 |
| `astream()` | 异步迭代增量 | 服务端持续接收文本并转发页面 |

流式改善首段可见时间，不保证总耗时或费用下降。每个 chunk 也不保证是一个 token、一个完整句子或一条完整 JSON；可能包含空内容或元信息。

下面复用前面定义的文本 `chain`。两种调用是独立演示，实际请求按需要选择一种，避免为同一回答重复调用模型：

```python
import asyncio

inputs = {
    "context": "KBase 的问答接口通过 SSE 推送文本增量。",
    "question": "网页怎样逐段展示回答？",
}


async def complete_once():
    return await chain.ainvoke(inputs)


async def print_stream():
    async for text in chain.astream(inputs):
        print(text, end="", flush=True)
    print()


if __name__ == "__main__":
    asyncio.run(print_stream())
```

FastAPI 异步节点应使用异步入口，避免直接用同步网络调用阻塞事件循环。需要并发处理独立输入时可再评估 `batch / abatch`，同时设置并发上限；批量调用不自动意味着服务商有批量折扣。

### 从模型流到现有 SSE 协议

当前 `/api/query/stream` 在检索和重排后发送 `metadata`，随后发送 `delta`，成功结束发送 `done`，已处理的调用或存储异常发送 `error`。框架输出需要在接口层适配，页面继续消费业务事件。

| 数据来源 | 计划映射 | 注意事项 |
| --- | --- | --- |
| 最终检索片段与提示词 | `metadata` | 反映真正送给回答模型的资料 |
| 回答模型的公开文本增量 | `delta` | 按生成节点过滤，避免混入重排 / 改写输出 |
| 节点开始、结束与耗时 | 后续新增 `progress` | 需要同步扩展前端类型与处理逻辑，当前尚未支持 |
| 整个查询成功完成 | `done` | 不能把某个节点结束当作整个回答完成 |
| 查询失败 | `error` | 保留可读原因，失败后不再宣告成功 |

LangChain 的模型流、LangGraph 的图事件和 HTTP 的 SSE 帧是三个层次。模型 chunk 可能没有正文，HTTP 网络分片也可能拆开一个 SSE 帧；前端仍需按协议边界累计解析，详见 [接口与前端交互](/guide/interface)。

LangGraph 中可用 `stream_mode="updates"` 观察节点状态更新，用 `stream_mode="values"` 观察每步后的完整状态；`stream_mode="messages"` 返回消息增量与元数据。LangChain 模型调用可以由图捕获消息事件，直接使用当前 SDK 的节点则需要主动适配或通过自定义事件发布增量。事件形态应按锁定版本验证。

生成节点可以只在最终返回时把完整答案写入 State，同时把文本增量交给事件适配层。不要为了显示打字机效果，把客户端对象或所有网络 chunk 都持久化进图状态。

## 用最小图理解 State、Node 与 Edge

![LangGraph 以 State 组织节点与边的基础结构](/guide/reference/langgraph-state.png)

State 是节点之间共享的数据结构，Node 是读取状态并返回更新的函数，Edge 决定执行路径，Graph 把它们组织起来。节点通常只返回发生变化的字段；没有配置 Reducer 时，字段更新默认采用覆盖语义。

下面的实验使用内存中的固定资料，不调用模型或数据库，用来先验证有资料与无资料两条路径：

```python
from typing import Literal, TypedDict

from langgraph.graph import END, START, StateGraph


class QueryState(TypedDict):
    question: str
    contexts: list[str]
    answer: str


def retrieve_demo(state: QueryState) -> dict:
    contexts = (
        ["Qdrant 保存 KBase 的文档片段与向量。"]
        if "Qdrant" in state["question"]
        else []
    )
    return {"contexts": contexts}


def route_after_retrieval(
    state: QueryState,
) -> Literal["answer_demo", "empty_answer"]:
    return "answer_demo" if state["contexts"] else "empty_answer"


def answer_demo(state: QueryState) -> dict:
    return {"answer": state["contexts"][0]}


def empty_answer(state: QueryState) -> dict:
    return {"answer": "现有资料不足，请补充文档或澄清问题。"}


builder = StateGraph(QueryState)
builder.add_node("retrieve", retrieve_demo)
builder.add_node("answer_demo", answer_demo)
builder.add_node("empty_answer", empty_answer)
builder.add_edge(START, "retrieve")
builder.add_conditional_edges("retrieve", route_after_retrieval)
builder.add_edge("answer_demo", END)
builder.add_edge("empty_answer", END)
graph = builder.compile()

for question in ["Qdrant 存什么？", "今年销售额是多少？"]:
    result = graph.invoke({"question": question, "contexts": [], "answer": ""})
    print(result["answer"])
```

`StateGraph(...)` 创建构建器，`compile()` 得到可执行图，`invoke()` 才开始一次运行。第一条问题返回固定资料，第二条走资料不足分支。这里的匹配只是教学规则，不能替代真实检索或证据判定。

可使用 `graph.get_graph().draw_mermaid()` 查看实际定义生成的 Mermaid 文本。迁移业务时，再把演示节点换成现有异步检索、重排与模型服务，并通过 `await graph.ainvoke(...)` 或异步事件流执行。

## 第一版图只做已有事情

先把现有查询行为迁到一张简单图，避免同时改变编排、检索策略和模型输出，导致难以定位效果变化。

```mermaid
%% title: 规划：第一版 LangGraph 查询工作流
flowchart LR
  A["START"] --> P{"服务商有已发布片段？"}
  P -->|"是"| B["embed_query<br/>问题向量化"]
  P -->|"否"| E["empty_answer<br/>资料不足提示"]
  B --> C["retrieve<br/>Qdrant 检索"]
  C --> D{"是否有结果"}
  D -->|"否"| E
  D -->|"是"| F["rerank<br/>按配置重排"]
  F --> G["generate<br/>生成回答"]
  E --> H["END"]
  G --> H
```

这张图对应已有查询的主要步骤。当前 `retrieve_hits()` 会先检查所选服务商是否有已发布片段，再决定是否生成问题向量；迁移时仍应保留这个短路行为，避免空知识库也调用模型接口。进度事件可映射到各个节点，但 Qdrant 客户端和模型客户端不应塞进需要持久化的业务状态。

| 计划节点 / 服务 | 可复用的当前实现 | 迁移时要保持的行为 |
| --- | --- | --- |
| 检索 | `api/query.py` 的 `retrieve_hits()`，内部调用 Embedding 与 Qdrant | 服务商向量空间一致；存储故障不能伪装成空结果 |
| 重排 | `api/query.py` 的 `rerank_chunks()` | 关闭时直接通过；失败降级应可观察 |
| 生成 | `services/llm_service.py` 的 `generate_answer()`、`stream_answer()` | 回答模型、Prompt 与总时限一致 |
| 空结果 | `api/query.py` 的 `empty_knowledge_message()` | 没有资料时短路返回，不额外生成无依据回答 |
| 接口适配 | `/api/query` 与 `/api/query/stream` | 共享查询编排，分别返回完整结果与事件流 |

## State 和运行上下文

| 类别 | 建议内容 | 目的 |
| --- | --- | --- |
| State | 问题、查询向量、候选片段、重排结果、回答、检索次数 | 节点间传递与条件判断 |
| Context | 模型客户端、向量仓储、请求配置、追踪信息 | 提供运行依赖 |
| 持久化会话 | 会话 ID、消息、必要检查点 | 支持追问与恢复，需要另行实现 |

先明确每个节点读取什么、返回什么，再写条件边。业务上的“没有找到资料”可以路由到澄清；基础设施故障则应该报告失败，不能靠无上限重试掩盖。

### 输入、内部状态和输出分别建模

![StateGraph 在输入、内部状态与输出之间使用不同 Schema 的结构](/guide/reference/graph/state-schema.svg)

读图时沿调用边界看：外部输入只允许业务请求字段，内部节点保留查询向量、候选与中间判断，最终输出只暴露回答、依据和可公开的状态。运行依赖继续由 Context 注入。

KBase 第一版可以让输入包含问题与已验证的检索配置，内部保留候选 ID 和尝试次数，输出保留回答与检索详情。Schema 描述字段边界，真正的类型、长度和权限检查仍需在接口和节点落实；声明 `TypedDict` 本身不会执行运行时校验。

### 并行分支怎样合并

![LangGraph 多路检索在分支完成后汇总并生成回答的示意](/guide/reference/graph/parallel-retrieval.png)

图里的知识库与联网搜索是并行示例。KBase 将来可对应向量、关键词或多个知识库的检索；当前没有联网搜索节点。分支汇合前要确定是否全部完成、某一路失败是否允许继续，以及结果是否仍足以回答。

![Reducer 按字段选择覆盖、消息合并、累加或按 ID 去重的方式](/guide/reference/graph/reducers.png)

Reducer 决定同一字段收到多个更新时怎么处理。候选可先分路存储，再在汇合节点按片段 ID 去重；也可使用自定义合并器。列表直接相加会保留重复项，节点重试后还可能再追加一遍。`add_messages` 会按消息 ID 合并更新，并非单纯拼接所有文本。

因此应给候选稳定 ID，保留通路来源，并验证重试后的数量和顺序。图上的连线只表达调度，状态合并策略才决定下游实际读到什么。

### Send、Command 与 Runtime 的分工

![Send 分发动态任务、Command 更新并路由、Runtime 提供执行依赖的对比](/guide/reference/graph/runtime-routing.png)

固定向量与关键词双路检索用普通分支即可；根据问题动态产生多个子查询时才考虑 `Send`。节点需要同时返回更新和指定下一跳时可评估 `Command`。模型客户端、仓储和追踪信息通过 Runtime Context 提供，避免把连接对象写进检查点。

设计路由时应列出每一种可能的下一跳，并核对是否还存在会同时触发的静态边。动态路由不自动撤销其他已定义的调度路径，实际行为需按锁定的 LangGraph 版本验证。

## 有限次数的补检索

检索质量有了评测基线后，可以增加证据检查分支。这里的证据检查不能只看相似度分数，需要定义标准，并验证误拒答与错误通过的比例。

```mermaid
%% title: 规划：有次数上限的补检索循环
flowchart TB
  A["检索候选资料"] --> B["重排与证据检查"]
  B --> C{"证据足够？"}
  C -->|"是"| D["生成有依据的回答"]
  C -->|"否，仍有尝试次数"| E["改写检索问题"]
  E --> A
  C -->|"达到次数上限"| F["请求澄清或说明不足"]
```

## 何时加入检查点

只有当项目明确需要长任务恢复、人工介入或后端多轮会话时，再引入 checkpoint 与线程管理。检查点需要可恢复的执行状态存储，应按 LangGraph 支持的持久化方案单独评估。Qdrant 继续负责知识向量与 payload，不承担 SQL 事务或工作流检查点。

状态持久化还需要考虑模型调用是否可重复、节点是否幂等、历史如何裁剪，以及不同会话如何隔离。仅调用图的 `compile()` 不会自动完成这些工作。

![Checkpoint 将执行状态保存为可查询和恢复的检查点的原理](/guide/reference/graph/checkpoints.svg)

图中的存档针对图状态，不能回滚已经发出的外部请求或已写入的文件。恢复需要匹配的图版本、序列化结构与依赖配置；`thread_id` 用于标识执行线程，访问该线程的权限仍由服务端验证。

![interrupt 恢复会重新进入节点，因此应把副作用安排到审核通过后的执行节点](/guide/reference/graph/interrupt-replay.png)

如果节点先写报告、再等待审核，恢复时可能再次写同一文件。更清楚的设计是先准备候选与审核信息，中断等待决定，通过后再进入带幂等键的执行节点。对 KBase 研究扩展，这会影响报告发布与工具调用；当前普通文档 RAG 尚无中断或恢复能力。

## 怎样验证接入成功

1. 一次性和流式接口都调用同一套业务编排。
2. 正常查询、无召回、重排失败和模型失败都有明确路径。
3. 前端能展示节点进度，文本增量仍正常输出。
4. 相同评测问题的召回与答案可以与旧流程比较。
5. 图从实际定义导出，文档图和运行图保持一致。

### 一组可以逐步完成的实验

| 实验 | 操作 | 完成标准 |
| --- | --- | --- |
| 环境与配置 | 检查解释器、包版本与三项调用配置 | 依赖一致，缺失配置在请求前报错 |
| 完整与流式调用 | 同一组输入分别用 `ainvoke` 与 `astream` | 完整回答可读；增量拼接不丢字，异常可见 |
| 多模型 | 以两组独立服务配置调用相同问题 | 模型 ID 与服务商可追踪，配置互不覆盖 |
| 最小图 | 执行本页的有资料 / 无资料输入 | 两条条件路径与输出符合预期 |
| 查询迁移 | 用固定问题集对比原服务与图服务 | 检索、重排、空结果和 Prompt 行为可解释 |
| 故障与取消 | 注入超时、解析失败、断流和用户取消 | 有总时限与清晰终态，不重复发送成功事件 |

先完成不涉及模型的最小图，再验证模型调用，最后接入真实检索。实验记录应包含代码版本、依赖版本、模型与参数、输入样本和失败案例；独立脚本跑通后，仍需完成业务接口、前端展示与部署验证。

图编排通过验证后，再逐步接入 [元数据与智能问数](/guide/data-agent)。SQL 生成与执行是独立的后续能力，需要另外实现只读边界、校验闭环和结果展示。
