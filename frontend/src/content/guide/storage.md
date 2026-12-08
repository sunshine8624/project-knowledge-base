## 一个数据库保存文档与向量

项目已从 Milvus 切换到 **PostgreSQL 16 + pgvector 0.8.0**。pgvector 是 PostgreSQL 扩展，提供向量类型、距离运算和近似向量索引；它与普通关系数据共用同一个数据库。

```mermaid
%% title: 文档与两种维度向量表的关系
erDiagram
  rag_documents ||--o{ rag_chunks_openai : "OpenAI 分块"
  rag_documents ||--o{ rag_chunks_bailian : "百炼分块"
  rag_documents {
    text doc_id PK
    text filename
    text model_provider
    integer chunk_count
    text chunk_mode
    timestamp created_at
  }
  rag_chunks_openai {
    bigint id PK
    text doc_id FK
    integer chunk_index
    text content
    vector1536 vector
  }
  rag_chunks_bailian {
    bigint id PK
    text doc_id FK
    integer chunk_index
    text content
    vector768 vector
  }
```

一篇文档按其服务商写入对应的分块表，不会同时写入两张向量表。每张分块表都有 `(doc_id, chunk_index)` 唯一约束，以保留稳定的分块顺序。

## 为什么使用两张向量表

OpenAI 当前模型输出 1536 维，百炼当前模型输出 768 维。分表让每张表都拥有明确的 `vector(n)` 维度和独立 HNSW 索引，查询路由也更直观。

| 表 | 保存内容 | 数据关系 |
| --- | --- | --- |
| `rag_documents` | 文件名、分块数、模式、参数、服务商、时间 | 文档主记录 |
| `rag_chunks_openai` | 原始片段、顺序、`vector(1536)` | `doc_id` 指向文档 |
| `rag_chunks_bailian` | 原始片段、顺序、`vector(768)` | `doc_id` 指向文档 |

## HNSW 如何加速查询

HNSW 用分层近邻图减少搜索时的全量比较。它是近似检索，需要在速度、内存和召回率之间权衡。小表时 PostgreSQL 也可能选择顺序扫描。

![HNSW 通过分层近邻图搜索相似向量的原理示意](/guide/reference/hnsw.png)

```sql
CREATE INDEX rag_chunks_openai_vector_hnsw
ON rag_chunks_openai USING hnsw (vector vector_cosine_ops)
WITH (m = 16, ef_construction = 200);
```

查询时设置 `hnsw.ef_search = max(64, top_k)`，然后按距离运算符排序。实际向量值以参数绑定传入，不拼接进 SQL。

```sql
SELECT doc_id, content, 1 - (vector <=> %s) AS score
FROM rag_chunks_openai
ORDER BY vector <=> %s
LIMIT %s;
```

## 一致性与连接管理

```mermaid
%% title: 文档与分块写入事务的提交和回滚
flowchart TB
  A["校验元数据与向量"] --> B["开始 PostgreSQL 事务"]
  B --> C["写入 rag_documents"]
  C --> D["批量写入对应向量表"]
  D --> E{"全部写入成功？"}
  E -->|"是"| F["COMMIT<br/>文档与分块一起可见"]
  E -->|"否"| G["ROLLBACK<br/>撤回本次数据库写入"]
  F --> H["事务外导出 JSON / Markdown"]
```

`pgvector_service.py` 管理连接池。应用启动时启用扩展、创建表和索引，多 worker 通过数据库锁串行初始化；关闭时释放连接。同步数据库操作在异步接口中交给线程池运行。

写入时，文档信息和所有分块在一个事务中提交。删除时，通过 `ON DELETE CASCADE` 清理对应向量。原始上传文件和分块导出另存于数据卷，由接口在删除成功后清理。

## 连接配置与旧库迁移

连接优先读取 `DATABASE_URL`，未设置时读取 `POSTGRES_HOST`、`POSTGRES_PORT`、`POSTGRES_DB`、`POSTGRES_USER` 和 `POSTGRES_PASSWORD`。这些参数由运行环境提供，不应放入前端页面。

旧 Milvus 数据可使用 `backend/scripts/migrate_milvus.py` 迁移。脚本支持 `--dry-run`，复制现有向量，不重新调用 Embedding；再次运行会校验已迁移内容，发生冲突则停止。完整命令见仓库 README。
