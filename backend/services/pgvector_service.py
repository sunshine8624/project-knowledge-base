"""PostgreSQL 文档持久化与 pgvector 余弦检索。"""
from contextlib import contextmanager
import math
from threading import Lock

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool, PoolTimeout
from pgvector.psycopg import Vector, register_vector

import config
from models.schema import DocumentInfo

_pool: ConnectionPool | None = None
_pool_lock = Lock()


class VectorStoreUnavailable(Exception):
    """数据库未就绪或操作失败；对外不暴露连接凭据。"""


def chunk_table(model_provider: str) -> str:
    if model_provider not in config.EMBEDDING_DIM:
        raise ValueError("model_provider 仅支持 openai 或 bailian")
    return f"rag_chunks_{model_provider}"


def _connection_info() -> str:
    options = {"connect_timeout": 5, "options": "-c statement_timeout=30000"}
    if config.DATABASE_URL:
        return make_conninfo(config.DATABASE_URL, **options)
    return make_conninfo(
        host=config.POSTGRES_HOST,
        port=config.POSTGRES_PORT,
        dbname=config.POSTGRES_DB,
        user=config.POSTGRES_USER,
        password=config.POSTGRES_PASSWORD,
        **options,
    )


def _configure_connection(connection):
    register_vector(connection)
    connection.commit()


def initialize_database() -> ConnectionPool:
    global _pool
    with _pool_lock:
        if _pool is not None:
            return _pool
        pool = None
        try:
            conninfo = _connection_info()
            with psycopg.connect(conninfo) as connection:
                # 多 worker 同时启动时串行建表，避免扩展和索引创建竞争。
                connection.execute("SELECT pg_advisory_xact_lock(7261472026)")
                connection.execute("CREATE EXTENSION IF NOT EXISTS vector")
                connection.execute("""
                    CREATE TABLE IF NOT EXISTS rag_documents (
                        doc_id TEXT PRIMARY KEY,
                        filename TEXT NOT NULL,
                        chunk_count INTEGER NOT NULL CHECK (chunk_count > 0),
                        status TEXT NOT NULL,
                        model_provider TEXT NOT NULL,
                        chunk_mode TEXT NOT NULL,
                        chunk_size INTEGER NOT NULL,
                        overlap INTEGER NOT NULL,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
                    )
                """)
                for provider, dimension in config.EMBEDDING_DIM.items():
                    table = chunk_table(provider)
                    connection.execute(sql.SQL("""
                        CREATE TABLE IF NOT EXISTS {} (
                            id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                            doc_id TEXT NOT NULL REFERENCES rag_documents(doc_id) ON DELETE CASCADE,
                            chunk_index INTEGER NOT NULL,
                            content TEXT NOT NULL,
                            vector vector({}) NOT NULL,
                            UNIQUE (doc_id, chunk_index)
                        )
                    """).format(sql.Identifier(table), sql.Literal(dimension)))
                    connection.execute(sql.SQL("""
                        CREATE INDEX IF NOT EXISTS {} ON {} USING hnsw (vector vector_cosine_ops)
                        WITH (m = {}, ef_construction = {})
                    """).format(
                        sql.Identifier(f"{table}_vector_hnsw"), sql.Identifier(table),
                        sql.Literal(config.HNSW_M), sql.Literal(config.HNSW_EF_CONSTRUCTION),
                    ))
            pool = ConnectionPool(
                conninfo,
                min_size=1,
                max_size=config.POSTGRES_POOL_SIZE,
                timeout=10,
                kwargs={"row_factory": dict_row},
                configure=_configure_connection,
                check=ConnectionPool.check_connection,
                open=True,
            )
            pool.wait(timeout=10)
            _pool = pool
            return pool
        except (psycopg.Error, PoolTimeout):
            if pool is not None:
                pool.close()
            raise VectorStoreUnavailable("PostgreSQL 向量库初始化失败，请检查数据库连接及 pgvector 扩展权限。") from None


def close_database():
    global _pool
    with _pool_lock:
        if _pool is not None:
            _pool.close()
            _pool = None


@contextmanager
def _connection():
    try:
        with initialize_database().connection() as connection:
            yield connection
    except (psycopg.Error, PoolTimeout):
        raise VectorStoreUnavailable("PostgreSQL 向量库操作失败，请检查数据库状态。") from None


def _validate_vector(vector: list[float], model_provider: str):
    chunk_table(model_provider)
    dimension = config.EMBEDDING_DIM[model_provider]
    if len(vector) != dimension:
        raise ValueError(f"{model_provider} 向量需要 {dimension} 维，实际为 {len(vector)} 维")
    if not all(math.isfinite(value) for value in vector) or not any(value != 0 for value in vector):
        raise ValueError("余弦检索需要有限且非零的向量")


def insert_chunks(
    doc_id: str,
    chunks: list[str],
    vectors: list[list[float]],
    model_provider: str = "openai",
    *,
    document: DocumentInfo,
):
    """文档与所有分块在同一个事务中写入，任何一条失败都会回滚。"""
    table = chunk_table(model_provider)
    if not chunks or len(chunks) != len(vectors):
        raise ValueError("分块与向量数量必须相同且不能为空")
    if document.doc_id != doc_id or document.model_provider != model_provider or document.chunk_count != len(chunks):
        raise ValueError("文档元数据与分块不一致")
    for vector in vectors:
        _validate_vector(vector, model_provider)
    with _connection() as connection:
        connection.execute("""
            INSERT INTO rag_documents
                (doc_id, filename, chunk_count, status, model_provider, chunk_mode, chunk_size, overlap)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """, (
            document.doc_id, document.filename, document.chunk_count, document.status,
            document.model_provider, document.chunk_mode, document.chunk_size, document.overlap,
        ))
        with connection.cursor() as cursor:
            cursor.executemany(sql.SQL("""
                INSERT INTO {} (doc_id, chunk_index, content, vector) VALUES (%s, %s, %s, %s)
            """).format(sql.Identifier(table)), [
                (doc_id, index, content, Vector(vector))
                for index, (content, vector) in enumerate(zip(chunks, vectors))
            ])


def list_documents() -> list[DocumentInfo]:
    with _connection() as connection:
        rows = connection.execute("SELECT * FROM rag_documents ORDER BY created_at DESC, doc_id").fetchall()
    return [DocumentInfo.model_validate(row) for row in rows]


def get_document(doc_id: str) -> DocumentInfo | None:
    with _connection() as connection:
        row = connection.execute("SELECT * FROM rag_documents WHERE doc_id = %s", (doc_id,)).fetchone()
    return DocumentInfo.model_validate(row) if row else None


def has_chunks(model_provider: str = "openai") -> bool:
    """检查当前向量空间是否有内容，避免空库仍调用收费的模型接口。"""
    table = chunk_table(model_provider)
    with _connection() as connection:
        row = connection.execute(sql.SQL(
            "SELECT EXISTS (SELECT 1 FROM {}) AS has_chunks"
        ).format(sql.Identifier(table))).fetchone()
    return bool(row["has_chunks"])


def search_chunks(query_vector: list[float], model_provider: str = "openai", top_k: int = 5) -> list[dict]:
    _validate_vector(query_vector, model_provider)
    if not 1 <= top_k <= 100:
        raise ValueError("top_k 应在 1-100 之间")
    with _connection() as connection:
        connection.execute("SELECT set_config('hnsw.ef_search', %s, true)", (str(max(config.HNSW_EF, top_k)),))
        vector = Vector(query_vector)
        # ORDER BY 直接使用距离运算符，使 PostgreSQL 可以选择 HNSW 索引。
        rows = connection.execute(sql.SQL("""
            SELECT doc_id, content, 1 - (vector <=> %s) AS score
            FROM {} ORDER BY vector <=> %s LIMIT %s
        """).format(sql.Identifier(chunk_table(model_provider))), (vector, vector, top_k)).fetchall()
    return [dict(row) for row in rows]


def get_doc_chunks(doc_id: str, model_provider: str = "openai") -> list[dict]:
    with _connection() as connection:
        rows = connection.execute(sql.SQL("""
            SELECT id, doc_id, chunk_index, content, vector FROM {} WHERE doc_id = %s ORDER BY chunk_index
        """).format(sql.Identifier(chunk_table(model_provider))), (doc_id,)).fetchall()
    return [{**row, "vector": row["vector"].tolist()} for row in rows]


def delete_document(doc_id: str) -> bool:
    """外键级联删除分块，无需客户端指定模型服务商。"""
    with _connection() as connection:
        result = connection.execute("DELETE FROM rag_documents WHERE doc_id = %s", (doc_id,))
        return result.rowcount > 0
