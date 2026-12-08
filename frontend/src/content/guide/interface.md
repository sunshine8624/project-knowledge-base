## 页面和接口如何对应

前端采用 React、TypeScript、Vite 和 Tailwind CSS，后端为 FastAPI。当前四个业务入口各自对应明确的接口，项目说明页可通过左上角名称进入。

| 页面 | 接口 | 作用 |
| --- | --- | --- |
| 上传文档 | `POST /api/document/upload` | 上传并处理文档 |
| 文档列表 | `GET /api/document/list` | 从 PostgreSQL 读取文档 |
| 分块详情 | `GET /api/document/{doc_id}/chunks` | 读取分块导出信息 |
| 向量详情 | `GET /api/document/{doc_id}/vectors` | 展示表结构与向量预览 |
| 删除文档 | `DELETE /api/document/{doc_id}` | 删除文档、向量及对应文件 |
| 知识问答 | `POST /api/query/stream` | 流式问答 |
| 一次性问答 | `POST /api/query` | JSON 格式回答 |
| API 配置 | `GET / POST /api/settings` | 读取脱敏配置、保存配置 |
| 模型列表 | `GET /api/settings/models` | 获取所选服务商可用模型 |

## 一次流式请求

```mermaid
%% title: 一次流式查询的前后端与模型时序
sequenceDiagram
  participant U as 用户
  participant F as React 页面
  participant A as FastAPI
  participant D as PostgreSQL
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

## 聊天记录与多轮记忆

当前聊天记录由 Zustand 保存到浏览器本地，刷新页面后可以继续查看。每次查询发给后端的只有当前问题及参数，因此“上一轮说的那个项目”这样的追问尚无可靠的后端上下文支持。

后续需要增加会话 ID、服务端消息记录、历史裁剪和问题改写。接入 LangGraph 并不会自动让前端历史成为模型记忆，这部分需要单独设计与验证。

## 便于定位的问题信息

模型调用有总超时限制，上传日志包含文档 ID、处理阶段和耗时。API Key 在配置读取接口中脱敏展示。当前还没有贯穿请求与所有节点的统一 trace ID，完整查询链路可观测性属于后续规划。
