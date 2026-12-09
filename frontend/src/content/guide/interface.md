## 页面和接口如何对应

前端采用 React、TypeScript、Vite 和 Tailwind CSS，后端为 FastAPI。当前四个业务入口各自对应明确的接口，项目说明页可通过左上角名称进入。

| 页面 | 接口 | 作用 |
| --- | --- | --- |
| 上传文档 | `POST /api/document/upload` | 上传并处理文档 |
| 文档列表 | `GET /api/document/list` | 从 Qdrant 读取文档 |
| 分块详情 | `GET /api/document/{doc_id}/chunks` | 读取分块导出信息 |
| 向量详情 | `GET /api/document/{doc_id}/vectors` | 展示 Qdrant 集合、payload、UUID 与向量预览 |
| 删除文档 | `DELETE /api/document/{doc_id}` | 删除文档、向量及对应文件 |
| 知识问答 | `POST /api/query/stream` | 流式问答 |
| 一次性问答 | `POST /api/query` | JSON 格式回答 |
| API 配置 | `GET / POST /api/settings` | 读取脱敏配置、保存配置 |
| 模型列表 | `GET /api/settings/models` | 获取所选服务商可用模型 |

## 一次流式请求

### 模型输入输出也是一份接口契约

![模型调用经过 Format 输入组织、Predict 推理、Parse 输出解析三个阶段](/guide/reference/foundations/model-io.png)

图中 Format 决定发送哪些角色消息与变量，Predict 发起模型请求，Parse 把返回值变成页面或程序可以消费的结构。三步可以使用框架组件，也可以由普通函数实现。

KBase 的回答路径在 `llm_service.py` 拼接问题和参考资料，由模型 SDK 接收文本增量，再转换成 SSE；语义分块与重排路径还需要读取模型返回的 JSON。模型 HTTP 请求成功后，格式仍可能不合法，重排因此可能降级。后续应分别记录“模型调用失败”和“输出解析失败”，让前端显示对应状态。

```mermaid
%% title: 一次流式查询的前后端与模型时序
sequenceDiagram
  participant U as 用户
  participant F as React 页面
  participant A as FastAPI
  participant D as Qdrant
  participant M as 模型接口
  U->>F: 输入问题
  F->>A: POST /api/query/stream
  A->>M: 生成问题向量
  M-->>A: Embedding
  A->>D: Top K 余弦检索
  D-->>A: 候选片段
  opt 开启重排
    A->>M: 相关性评分
    M-->>A: 分数
  end
  A-->>F: metadata 召回内容与提示词
  A->>M: 流式生成回答
  loop 逐段生成
    M-->>A: 文本增量
    A-->>F: delta
  end
  A-->>F: done
  F-->>U: 展示完整回答
```

## SSE 消息约定

| 事件 | 数据 | 前端行为 |
| --- | --- | --- |
| `metadata` | 召回片段、上下文、重排开关、提示词 | 填充检索详情 |
| `delta` | 一段新增文本 | 追加到回答 |
| `done` | 完成标记 | 结束加载状态 |
| `error` | 可读的错误原因 | 显示失败信息 |

当前检索和重排结束后才发送第一条 metadata。在这之前，页面仍处于等待状态。下一阶段计划增加 `progress` 事件，把检索、重排、生成的开始、完成和耗时直接展示出来。

### SSE 与 WebSocket 怎样选择

![SSE 持续返回进度与结果、WebSocket 支持双向实时交互的对比](/guide/reference/data/sse-websocket.svg)

图中两者都可以持续传输消息。SSE 适合服务端向页面推送事件；WebSocket 适合在同一连接上持续双向交换消息。是否需要暂停、取消或审核，并不单独决定必须用 WebSocket，这些操作也可以通过额外 HTTP 接口提交。

当前 KBase 用 `fetch` 发起 POST，再读取响应流并解析 SSE 帧，因此不能直接套用浏览器原生 `EventSource` 的 GET 调用方式。网络分片也不保证对应一条完整事件，前端需要累计到帧边界再解析。现有事件是 `metadata / delta / done / error`；图中的其他协议字段属于设计参考。

## 聊天记录与多轮记忆

当前聊天记录由 Zustand 保存到浏览器本地，刷新页面后可以继续查看。每次查询发给后端的只有当前问题及参数，因此“上一轮说的那个项目”这样的追问尚无可靠的后端上下文支持。

后续需要增加会话 ID、服务端消息记录、历史裁剪和问题改写。接入 LangGraph 并不会自动让前端历史成为模型记忆，这部分需要单独设计与验证。

![对话记忆在调用链中经历读取历史、组装提示词、生成回答与写回历史](/guide/reference/foundations/memory-cycle.jpeg)

沿图核对一次追问：“读到历史”与“页面显示历史”是两个独立动作。后端只有真正读取、裁剪并把相关历史放入本次模型输入，才能利用上一轮事实。完成回答后还需要保存消息与终态，避免把失败的半段回答当成完整历史。

第一版服务端会话可先明确会话所有者、消息顺序、请求幂等键和历史预算，再决定使用普通消息表或 LangGraph checkpointer。摘要会丢失细节，仍应保留原消息和来源关系；向量知识库与会话存储也应分别管理。

## 便于定位的问题信息

模型调用有总超时限制，上传日志包含文档 ID、处理阶段和耗时。API Key 在配置读取接口中脱敏展示。当前还没有贯穿请求与所有节点的统一 trace ID，完整查询链路可观测性属于后续规划。
