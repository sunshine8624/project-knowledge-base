## 先分清 OLTP、OLAP 与向量数据库

同样是保存数据，数据库可以围绕不同的读取方式组织数据。先看原教程这张对比图，再理解为什么知识库换成 Qdrant。

![OLTP 按行、OLAP 按列与向量数据库按点组织数据的对比原图](/guide/reference/qdrant/database-types.png)

*来源：原教程 1.2 · 区分 OLTP、OLAP 和向量数据库，didilili，MIT License。原图保留原样。*

从左到右读图：左侧每一行是一条完整业务记录，适合理解订单、用户等日常查询和更新；中间把同一列的数据相邻组织，适合理解销售额汇总、报表等分析扫描；右侧每一行是一个向量点，包含 `id`、多个维度和 `payload`，适合理解“与问题语义最接近的内容”。这是组织方式的简化图，不能据此判断所有产品的物理布局或性能。

| 类型 | 常见用途 | 本项目中的位置 |
| --- | --- | --- |
| OLTP，例如 MySQL、PostgreSQL | 订单、用户、元数据关系与事务 | 未来业务问数的独立权威数据源，当前不依赖它运行文档 RAG |
| OLAP，例如 ClickHouse、Doris | 大量数据的汇总、分析与报表 | 后续按分析需求选型，目前尚未接入 |
| 向量数据库，例如 Qdrant | 按向量距离召回相关内容，并结合 payload 过滤 | 当前文档分块的语义索引与文档目录 |
| 全文搜索，例如 Elasticsearch | 分词、倒排索引、关键词与字段值匹配 | 混合检索的参考方案，当前尚未接入 |

教程的电商问数例子中，MySQL 保存完整元数据，Qdrant 帮助缩小字段和指标候选，ES 帮助识别真实字段取值。本项目的起点是文档问答，Qdrant 当前保存的是片段及其元数据；未来增加问数时，需要明确权威记录、索引与执行数据源的边界。

## 从 collection 到 point 再到 payload

可以把 collection 理解为一种向量空间的容器，但它不是具有外键和关系事务的数据表。一个普通向量 point 由三部分组成：

| 部分 | 回答什么 | 本项目示例 |
| --- | --- | --- |
| `id` | 这是哪一个点 | 根据文档 ID 与分块顺序生成的 UUIDv5 |
| `vector` | 文本在语义空间中的坐标 | OpenAI 1536 维或百炼 1024 维 |
| `payload` | 这个向量属于谁、原文是什么 | `doc_id`、`chunk_index`、`content` |

```mermaid
%% title: 一段文字如何变成 Qdrant 的向量点
flowchart LR
  T["文档中的一个片段"] --> E["Embedding 模型"]
  E --> V["vector<br/>语义坐标"]
  T --> P["payload<br/>doc_id / 顺序 / 原文"]
  I["UUIDv5<br/>稳定的点 ID"] --> POINT["point"]
  V --> POINT
  P --> POINT
  POINT --> C["collection<br/>维度 + 距离类型"]
```

`upsert` 按点 ID 插入或覆盖，不会自动识别相同文本；稳定 ID 才能让同一任务重试时更新同一组点。上传接口按文件名识别已有文档。原件字节和处理配置相同时直接复用；否则先建好新版，再发布新版并撤下旧版。不同文件名仍可分别入库。

普通分块集合要求维度与模型输出一致；`rag_documents` 使用 `vectors_config={}`，是只保存 payload 的文档目录，不参与语义相似度比较。不同 Embedding 模型即便维度相同，也不代表向量空间可混用，换模型时需要重建索引。

## 一条指标为什么会产生多个向量点

![教程中 GMV 指标的名称、描述与别名分别映射到多个向量点的原图](/guide/reference/qdrant/metric-point-mapping.png)

*来源：原教程 1.3 · 理解 Qdrant 核心概念，didilili，MIT License。图中是电商指标示例，不是当前知识库的数据。*

沿红线看 `GMV` 这一行：名称 `GMV`、解释成交金额总和的描述，以及“成交总额”“订单总额”等别名，分别经过 Embedding，形成多个不同 UUID 的向量点。每个点的 payload 又带着同一个业务指标 ID，因此命中任何一种说法，都能回到同一个指标定义。

| 输入文本 | 向量点身份 | payload 中的关联 | 要解决的问题 |
| --- | --- | --- | --- |
| 指标名称 `GMV` | 独立 point ID | 业务指标 ID = GMV | 用户直接说正式名称 |
| 指标描述 | 另一个 point ID | 业务指标 ID = GMV | 用户用解释性语言提问 |
| 别名“成交总额” | 另一个 point ID | 业务指标 ID = GMV | 用户说业务习惯用语 |
| 别名“订单总额” | 另一个 point ID | 业务指标 ID = GMV | 用户换一种叫法 |

这里需要区分 **向量点 ID** 与 **业务实体 ID**：前者区分索引中的各条记录，后者把多条索引记录归到同一个对象。召回后还需要按业务实体去重、补齐完整定义，避免多个别名占满 Top K。

映射回当前项目：我们目前按“一个文档片段 → 一个向量点”建索引，payload 用 `doc_id` 和 `chunk_index` 找回原文。尚未为名称、描述、别名分别建多向量索引。上方“集合与点”演示当前点结构，后续元数据问数可借鉴这张图的多表达索引方式。

## 四步跑通 Qdrant 的最小例子

原教程用四维人工向量展示“建集合 → 写点 → 查询 → 看结果”。先用小数字理解 API，再换成真实 Embedding，更容易看清数据库和模型各自做什么。

```mermaid
%% title: Qdrant 快速入门的四个动作
flowchart LR
  A["初始化客户端<br/>QdrantClient"] --> B["声明向量空间<br/>create_collection"]
  B --> C["写入 id + vector + payload<br/>upsert"]
  C --> D["查询向量 → 排序结果<br/>query_points"]
```

以下示例沿用教程中的三组四维向量和查询向量，使用独立的 `guide_quickstart_demo` 集合。它不会进入本项目 `rag_*` 文档目录，也不会调用模型。保存为脚本后在已安装 `backend/requirements.txt` 的 Python 环境中运行。

```python
import os
from qdrant_client import QdrantClient, models

collection = "guide_quickstart_demo"
client = QdrantClient(
    url=os.getenv("QDRANT_URL", "http://localhost:6333"),
    api_key=os.getenv("QDRANT_API_KEY") or None,
    trust_env=False,
)
try:
    if not client.collection_exists(collection):
        client.create_collection(
            collection_name=collection,
            vectors_config=models.VectorParams(size=4, distance=models.Distance.COSINE),
        )
    client.upsert(collection_name=collection, wait=True, points=[
        models.PointStruct(id=1, vector=[0.05, 0.61, 0.76, 0.74],
                           payload={"name": "订单分析", "type": "report"}),
        models.PointStruct(id=2, vector=[0.19, 0.81, 0.75, 0.11],
                           payload={"name": "销量趋势", "type": "metric"}),
        models.PointStruct(id=3, vector=[0.36, 0.55, 0.47, 0.94],
                           payload={"name": "区域销售额", "type": "dimension"}),
    ])
    result = client.query_points(
        collection_name=collection, query=[0.2, 0.1, 0.9, 0.7],
        limit=3, with_payload=True,
    )
    for point in result.points:
        print(point.id, round(point.score, 4), point.payload)
finally:
    client.close()
```

教程样本按余弦相似度排序为：订单分析约 `0.8946`、区域销售额约 `0.8387`、销量趋势约 `0.6660`。这些数字来自人工向量的计算，不能说明“订单分析”在真实语义上一定最相关；实际系统必须使用模型生成的向量。

读参数时把问题对应起来：`size` 表示每个向量有几个维度，`distance` 定义比较方式；`upsert` 按 ID 插入或覆盖；`query` 是问题向量，`limit` 是 Top K，`with_payload` 决定是否返回原文与业务字段。`score_threshold` 可以过滤低分，但本项目查询接口尚未开放这一选项。

## 用 Dashboard 对照点与集合

![原教程的 Qdrant Dashboard 展示 quickstart_demo 的三个四维向量点](/guide/reference/qdrant/dashboard.png)

*来源：原教程 1.4 · Qdrant 快速入门案例，didilili，MIT License。截图为教程环境的 Qdrant v1.16.3，本机版本与内容可能不同。*

图中顶部是集合 `quickstart_demo`，每个卡片对应一个 point；卡片的 payload 包含 `name`、`type`，Vectors 区域的 Length 为 4。它把代码里的 `collection`、`PointStruct` 和 `VectorParams(size=4)` 对应到了可见页面。

在当前项目里打开 [本机 Dashboard](http://localhost:6333/dashboard)，应检查 `rag_documents`、`rag_chunks_openai`、`rag_chunks_bailian_v4`。分块点应该有 UUID、正确维度和 `doc_id / chunk_index / content`；文档目录没有向量，不能把它当成语义检索集合。集合为空时先检查是否真正上传成功，以及选择了哪个服务商。

## Qdrant 保存文档与向量

项目使用 **Qdrant**，通过 `qdrant-client` 访问 HTTP 服务。文档元数据保存在无向量的 payload 集合，分块按服务商进入两个独立的 COSINE 向量集合。运行应用只需要 Qdrant 和应用两个服务。

```mermaid
%% title: Qdrant 的文档记录与分块集合
flowchart TB
  D["rag_documents<br/>无向量 · 文档 payload"] --> O["rag_chunks_openai<br/>1536 维 · COSINE"]
  D --> B["rag_chunks_bailian_v4<br/>1024 维 · COSINE"]
  O --> P["payload: doc_id / chunk_index / content"]
  B --> P
```

| 集合 | 保存内容 | 用途 |
| --- | --- | --- |
| `rag_documents` | 文件名、分块数、模式、参数、服务商、时间、状态 | 已发布文档目录 |
| `rag_chunks_openai` | 分块文本、顺序、`doc_id`、1536 维向量 | OpenAI 语义检索 |
| `rag_chunks_bailian_v4` | 分块文本、顺序、`doc_id`、1024 维向量 | 百炼语义检索 |

集合名默认以 `rag` 开头，可通过 `QDRANT_COLLECTION_PREFIX` 隔离环境。点 ID 使用根据文档 ID 和分块序号生成的 UUIDv5，重试会写入同一个点。`doc_id` 是 payload 的 keyword 字段，并建立过滤索引；它不是关系数据库外键。

## 向量空间与 HNSW

OpenAI 当前模型输出 1536 维，百炼输出 1024 维，查询只选择对应服务商的集合。应用启动时校验已有集合的维度和距离类型，避免把向量写入错误空间。

HNSW 用分层近邻图减少比较次数。默认 `m=16`、`ef_construct=200`，查询使用 `hnsw_ef=max(64, top_k)`。小集合可能直接扫描，索引实际构建由 Qdrant 优化器管理。

![HNSW 通过分层近邻图搜索相似向量的原理示意](/guide/reference/hnsw.png)

```python
client.query_points(
    collection_name="rag_chunks_openai",
    query=query_vector,
    query_filter=visible_documents_filter,
    search_params=models.SearchParams(hnsw_ef=64),
    limit=5,
    with_payload=True,
)
```

COSINE 集合会将向量归一化，并返回余弦相似度 `score`，无需再用 `1 - distance` 换算。分数越大越相似，理论范围 `[-1, 1]`。向量详情显示数据库实际保存的归一化值，可能与模型原始输出略有差异。

## 过滤与相似度怎样一起工作

![传统数据库按字段值查询与向量数据库按语义相似查询的对照](/guide/reference/rag/exact-semantic.png)

读这张图时分开两个问题：“允许查哪些资料”由结构化条件决定，“允许范围内哪些资料更接近问题”由向量排序决定。例如先限定已发布文档 ID，再在这些文档的分块中找与“交接归档期限”语义接近的内容。

这也是 Qdrant payload 过滤与向量查询要组合使用的原因。过滤不会自动理解同义词，向量分数也不会自动落实访问范围。当前代码落实的是已发布文档可见性和服务商集合选择；知识库权限、多租户过滤仍需后续实现。

图里的 MySQL 与 Milvus 是概念对照，本项目实际使用 Qdrant。字段匹配和语义检索可以组合，也可以由支持扩展的不同产品实现；不要将示意图理解成某类数据库永远只能提供一种查询方式。

过滤回答“哪些点允许进入候选”，余弦相似度回答“这些候选中哪些更接近问题”。当前后端按服务商选择集合，再用已发布文档 ID 过滤，避免未完成分块进入答案。

```mermaid
%% title: 先限定候选范围，再检索相关分块
flowchart TB
  Q["用户问题"] --> E["同一服务商的 Embedding"]
  D["completed 文档目录"] --> F["doc_id keyword 过滤"]
  E --> S["对应维度的 Qdrant 集合"]
  F --> S
  S --> K["COSINE Top K<br/>hnsw_ef = max 64 与 K"]
  K --> R["可选 LLM 重排"] --> A["参考片段进入回答 Prompt"]
```

上方二维实验使用明确设定的单位向量，实时计算余弦并排序，用来观察方向、Top K、过滤对候选的影响。真实模型输出 1024 或 1536 维，二维图并非真实 Embedding 的投影。HNSW 是近似搜索；实验中的全量排序不用于证明索引召回率或性能。

`Top K` 是候选数量，`hnsw_ef` 是近似搜索的候选探索宽度。增大探索宽度通常会增加计算成本，是否提高实际召回率需要评测；HNSW 的 `m` 和 `ef_construct` 则影响图的构建。当前产品未开放最低分阈值，也未提供按文档类型筛选的查询接口，上方类型过滤属于教学实验。

## 发布顺序与失败处理

Qdrant 不提供跨集合的关系事务。后端先校验所有文本、数量和向量，再以每批 64 个点写入分块，最后写入状态为 `completed` 的文档记录。

```mermaid
%% title: 分块写入完成后发布文档
flowchart TB
  A["完整校验文本、数量与向量"] --> B["分批 upsert 分块 · wait=True"]
  B --> C{"分块全部完成？"}
  C -->|是| D["发布 completed 文档记录"]
  C -->|否| E["尽力清理本次分块"]
  D --> F["文档列表与检索可见"]
  E --> G["未发布的孤立点不参与检索"]
  F --> H["生成 JSON / Markdown 导出"]
```

检索过滤条件来自已发布文档目录，因此进程中断或清理失败留下的分块不会被召回。发布请求超时时，服务可能已经完成写入；后端保留完整分块，客户端可先刷新文档列表确认结果。

删除先把文档状态改为 `deleting`，随后按 `doc_id` 清理两个分块集合，最后删除目录记录和本地文件。失败可重试，不依赖外键级联。原始文件和 JSON / Markdown 导出独立保存在应用卷中。

当前实现每次检索都会读取已发布文档 ID 构造过滤条件，适用于当前知识库规模；大规模环境需要评估这一开销，并设计服务端发布过滤或索引版本管理。

## Qdrant 与 Elasticsearch 的分工

参考教程以电商问数为例：MySQL 保存权威元数据和业务数据，Qdrant 召回语义相关字段与指标，ES 匹配字段真实取值。本项目当前处理文档 RAG，已接入 Qdrant；**尚未安装 ES、实现混合召回或执行 SQL**。

| 需求 | Qdrant 当前 / 可规划能力 | Elasticsearch 参考能力 |
| --- | --- | --- |
| “怎么导入资料”与“上传文档”意思相近 | 用 Embedding + COSINE 找相关片段 | 依赖分词、别名或查询扩展匹配词语 |
| “错误码 E1042”或指定产品编号 | 可结合 payload 精确过滤与向量检索 | keyword 精确匹配，结合 text 全文查询 |
| 问数中的“区域销售额” | 规划召回字段 / 指标描述 | 规划匹配“华北地区”等实际取值 |
| 原始订单与金额计算 | 不执行业务 SQL | 不替代权威业务数据源 |

这是一种职责划分：Qdrant 还支持稀疏向量和混合检索，ES 也支持向量能力。是否引入第二个检索服务，应根据资料、过滤需求、中文分词和评测结果决定。

```mermaid
%% title: 规划中的语义与关键词双路召回
flowchart TB
  Q["用户问题"] --> V["Qdrant<br/>语义相关片段 / 字段 / 指标"]
  Q --> T["Elasticsearch · 规划<br/>术语 / 编号 / 字段取值"]
  V --> F["来源 ID 对齐 + 访问过滤<br/>排名融合与重排 · 规划"]
  T --> F
  F --> C["可核对的证据上下文"]
  C --> R["文档回答，或受控问数流程"]
  B["独立业务数据库 · 规划"] --> R
```

ES 的 `index` 是文档容器，`document` 是 JSON 记录，`mapping` 定义字段类型和索引方式。`text` 需要分词后做全文检索；`keyword` 保留整体值，适合 ID、状态和类别精确匹配。中文分词器必须安装并验证，不能只把示例里的 `ik_max_word` 写入配置就认为可用。

向量 COSINE 分数与关键词 BM25 分数不在同一量纲，直接相加缺少依据。未来可对齐文档 / 分块 ID 后使用 RRF 等排名融合，再评估重排收益；任何召回通路都必须执行相同访问约束。

## 理解 ES 的 index、document 与 mapping

Qdrant 的容器叫 collection，ES 的容器叫 index；向量库的一条记录叫 point，ES 的一条 JSON 记录叫 document。名称可以对照，但不能把底层能力当成完全相同。

| 系统 | 逻辑容器 | 一条记录 | 字段与结构 |
| --- | --- | --- | --- |
| 关系数据库 | table | row | column、类型、约束 |
| Qdrant | collection | point | vector、payload、向量维度与距离配置 |
| Elasticsearch | index | document | field、mapping、分词与索引行为 |

mapping 定义的不只是字段名，还包括这个字段“怎样被搜索”。例如原教程的字段取值记录：

```json
{
  "id": "v_001",
  "value": "华北地区",
  "column_id": "dim_region.region_name"
}
```

`value` 是人用自然语言搜索的内容，适合 `text`；`id`、`column_id` 是要整体匹配的标识，适合 `keyword`。`text` 先经过 analyzer 分词后建立倒排索引，`keyword` 保留整体值；中文分词器和词典需要在实际环境中单独配置并验证。

```mermaid
%% title: text 与 keyword 对同一类字段的不同处理
flowchart TB
  V["value = 华北地区"] --> T["text + analyzer<br/>按分词结果建立倒排索引"]
  T --> M["match<br/>查询文本同样经过分析"]
  I["column_id = dim_region.region_name"] --> K["keyword<br/>保留完整标识"]
  K --> F["term / filter<br/>按原值约束范围"]
  M --> R["符合文本条件且属于指定字段的取值"]
  F --> R
```

**dynamic mapping** 让 ES 根据输入推断类型，**explicit mapping** 由开发者预先声明。企业检索通常需要明确设计全文字段、标识、数值与时间，因此不宜完全依赖自动推断。`dynamic: false` 会忽略未知字段的索引映射，不等于拒绝整个文档；需要拒绝未知字段时可评估 `strict`。

ES 返回的 `_index` 表示索引名，`_id` 是索引里的文档标识，`_source` 才是写入的业务 JSON。业务里的 `id` 字段与 ES `_id` 是否相同，由写入逻辑决定。

## 从批量写入到全文查询与精确过滤

![教程在 Kibana Dev Tools 中创建 cooking_blog、批量写入并发起全文及过滤查询的原图](/guide/reference/qdrant/kibana-query.png)

*来源：原教程 2.6 · ES 快速入门案例，didilili，MIT License。此图为参考环境，不代表本项目已经运行 ES。*

左侧按顺序写入食谱，再用 `match` 搜索描述，最后叠加评分范围。右侧顶部的 404 来自“删除一个不存在的旧示例索引”，后面可看到创建索引、创建 mapping 与批量写入的成功响应。排错应逐条看对应请求，不能只凭一处红色状态判断整组请求失败或成功。

下面将同一思路缩小为可读的 Dev Tools 示例。它需要另行部署 Elasticsearch / Kibana，当前项目不会执行这些请求。

```http
PUT /guide_cooking_demo
{
  "mappings": {
    "properties": {
      "description": { "type": "text" },
      "category": { "type": "keyword" },
      "rating": { "type": "float" }
    }
  }
}

POST /guide_cooking_demo/_bulk?refresh=wait_for
{"index":{"_id":"1"}}
{"description":"Fluffy pancakes for breakfast","category":"Breakfast","rating":4.8}
{"index":{"_id":"2"}}
{"description":"A healthy breakfast with fresh berries","category":"Breakfast","rating":4.6}
{"index":{"_id":"3"}}
{"description":"Rich chocolate cake","category":"Dessert","rating":4.9}

GET /guide_cooking_demo/_search
{
  "query": {
    "bool": {
      "must": [{ "match": { "description": "breakfast" } }],
      "filter": [
        { "term": { "category": "Breakfast" } },
        { "range": { "rating": { "gte": 4.7 } } }
      ]
    }
  }
}
```

这组条件应留下煎饼那条记录：它的描述匹配 breakfast、类别精确等于 Breakfast，且评分不低于 4.7。果莓早餐因评分 4.6 被过滤，巧克力蛋糕因描述和类别不符被排除。

`_bulk` 使用 NDJSON：一行操作信息、一行业务数据，重复交替，最后必须有换行。它是批量提交协议，不是一个普通 JSON 数组；HTTP 200 也不代表每条写入成功，需要检查响应的 `errors` 和每个 item。`refresh=wait_for` 等待本批数据可被搜索，不能把它理解成跨系统事务。

`match` 用于经过分析的全文匹配；`term` 适合对 keyword 等字段做精确条件；`bool.must` 要求命中相关文本，`bool.filter` 只限定候选范围而不参与相关性评分。向量检索里的 payload filter 也在限定候选，但并非与 ES 查询语法或评分机制完全等价。

## 从控制台验证到客户端管理

![原教程 Kibana 索引管理页中 my-books 索引的文档数量、分片与状态](/guide/reference/qdrant/es-client-result.png)

*来源：原教程 2.8 · 封装 ES 客户端，didilili，MIT License。原图实际显示索引管理页，本文按可见内容解释。*

图里的 `my-books` 是示例索引，能看到文档数、主分片 / 副本与状态。创建索引、写入成功、数据可搜索，是需要分别验证的环节；图中的 Warning 还需要结合分片分配原因判断，不能只看文档数就认为环境完全正常。

原教程用 `QdrantClientManager` 与 `ESClientManager` 收拢连接配置、初始化、关闭和测试。它们属于基础设施层：业务服务复用客户端，不应每个请求重新创建连接；业务仓库则封装“字段 / 指标召回”“字段取值搜索”等动作。

```mermaid
%% title: 客户端生命周期与业务调用的职责分层
flowchart TB
  C["环境配置<br/>URL / 凭据 / timeout"] --> L["应用生命周期<br/>初始化与关闭"]
  L --> Q["QdrantClient<br/>当前已接入"]
  L -.-> E["ESClientManager<br/>参考与规划"]
  Q --> S["qdrant_service.py<br/>集合 / 发布 / 检索 / 删除"]
  S --> A["文档与查询 API"]
  E -.-> V["字段取值仓库<br/>mapping / bulk / search"]
```

本项目目前用 `qdrant_service.py` 管理同步客户端，并把异步接口中的阻塞调用放进线程池。教程使用异步客户端；将来切换异步写法时，需要一起调整生命周期、异常、测试与调用方，不能只替换类名。ES 的接入也需要额外处理索引版本、分词、凭据、健康检查和删除同步，当前仍属于规划。

## 配置与迁移

本地使用 `QDRANT_URL=http://localhost:6333`；Compose 内使用 `http://qdrant:6333`。可选 `QDRANT_API_KEY`、`QDRANT_COLLECTION_PREFIX`、`QDRANT_TIMEOUT_SECONDS` 和 `QDRANT_BATCH_SIZE`。Dashboard 位于 `http://localhost:6333/dashboard`。

旧 PostgreSQL / pgvector 可用 `backend/scripts/migrate_pgvector.py`，历史 Milvus 可用 `backend/scripts/migrate_milvus.py`。两者均只读源库、复制现有向量，并支持 `--dry-run`。向量归一化与 float32 精度通过容差比较，重复运行会校验后跳过已有内容，冲突则停止。完整命令见仓库 README。

## 对照代码走一遍最小链路

1. `config.py` 读取 Qdrant 连接、超时、集合前缀和批大小。
2. `main.py` 在应用生命周期中初始化并关闭客户端。
3. `qdrant_service.py` 创建集合、校验维度、建立 payload 索引，封装写入、发布、检索和删除。
4. `api/document.py` 组织入库，`GET /api/document/{doc_id}/vectors` 返回集合、UUID、索引参数与向量预览。
5. `api/query.py` 先检查当前服务商是否有可检索片段，空库直接提示；有内容才调用问题 Embedding 和向量搜索。

教程采用 `AsyncQdrantClient` 统一异步调用。本项目保留同步 `QdrantClient`，在异步上传、查询和生命周期中通过线程池执行，普通同步路由则由 FastAPI 线程池调度；两种方式都应避免阻塞事件循环。不要将客户端、连接或模型密钥放进需要持久化的工作流状态。

可打开本机 [Qdrant Dashboard](http://localhost:6333/dashboard) 核对集合。上方“读取当前知识库”使用真实文档与向量预览接口；没有已发布文档或读取失败时会明确显示，不会用示例记录填充。

参考：《AI 智能体实战速成指南》· Qdrant 与 ES 快速入门与接入。本页包含注明出处的教程原图，以及按当前实现重绘的流程和交互实验；教程的电商问数能力仍属于本项目后续规划。
