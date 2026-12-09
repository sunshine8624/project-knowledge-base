"""Qdrant 文档 payload 持久化、分块向量存储与余弦检索。"""
from contextlib import contextmanager
from datetime import datetime, timezone
import math
from threading import Lock
from uuid import NAMESPACE_URL, uuid5

from qdrant_client import QdrantClient, models
from qdrant_client.http.exceptions import ResponseHandlingException, UnexpectedResponse
from qdrant_client.local.qdrant_local import QdrantLocal

import config
from models.schema import DocumentInfo

_client: QdrantClient | None = None
_client_lock = Lock()
_STORE_ERRORS = (UnexpectedResponse, ResponseHandlingException, OSError)


class VectorStoreUnavailable(Exception):
    """数据库未就绪或操作失败；对外不暴露地址、API Key 或上游响应。"""


def document_collection() -> str:
    return f"{config.QDRANT_COLLECTION_PREFIX}_documents"


def chunk_collection(model_provider: str) -> str:
    if model_provider not in config.EMBEDDING_DIM:
        raise ValueError("model_provider 仅支持 openai 或 bailian")
    return f"{config.QDRANT_COLLECTION_PREFIX}_chunks_{model_provider}"


def _point_id(doc_id: str, chunk_index: int | None = None) -> str:
    # Qdrant 的点 ID 只接受 UUID 或无符号整数；业务 doc_id 可保留任意历史字符串。
    name = f"document:{doc_id}" if chunk_index is None else f"chunk:{doc_id}:{chunk_index}"
    return str(uuid5(NAMESPACE_URL, name))


def _ensure_collection(client: QdrantClient, name: str, dimension: int | None):
    if not client.collection_exists(name):
        try:
            client.create_collection(
                collection_name=name,
                vectors_config={} if dimension is None else models.VectorParams(size=dimension, distance=models.Distance.COSINE),
                hnsw_config=models.HnswConfigDiff(m=config.HNSW_M, ef_construct=config.HNSW_EF_CONSTRUCTION),
            )
        except UnexpectedResponse as exc:
            # 允许多个 worker 同时初始化，只忽略其他 worker 已创建集合的冲突。
            if exc.status_code != 409:
                raise
    vectors = client.get_collection(name).config.params.vectors
    if dimension is None:
        if vectors != {}:
            raise VectorStoreUnavailable("Qdrant 文档集合结构不匹配，请使用独立的集合前缀。")
    elif not isinstance(vectors, models.VectorParams) or vectors.size != dimension or vectors.distance != models.Distance.COSINE:
        raise VectorStoreUnavailable("Qdrant 向量集合维度或距离类型不匹配，请检查集合配置。")
    # 本地嵌入式客户端不支持 payload 索引；真实服务建立 doc_id / 服务商索引。
    if not isinstance(client._client, QdrantLocal):
        client.create_payload_index(name, "doc_id", models.PayloadSchemaType.KEYWORD, wait=True)
        if dimension is None:
            client.create_payload_index(name, "model_provider", models.PayloadSchemaType.KEYWORD, wait=True)


def initialize_database() -> QdrantClient:
    global _client
    with _client_lock:
        if _client is not None:
            return _client
        client = None
        try:
            client = QdrantClient(
                url=config.QDRANT_URL,
                api_key=config.QDRANT_API_KEY or None,
                timeout=config.QDRANT_TIMEOUT_SECONDS,
                # Qdrant 是基础设施连接，不使用模型接口的 HTTP 代理。
                trust_env=False,
            )
            _ensure_collection(client, document_collection(), None)
            for provider, dimension in config.EMBEDDING_DIM.items():
                _ensure_collection(client, chunk_collection(provider), dimension)
            _client = client
            return client
        except _STORE_ERRORS + (ValueError, VectorStoreUnavailable) as exc:
            if client is not None:
                client.close()
            if isinstance(exc, VectorStoreUnavailable):
                raise
            raise VectorStoreUnavailable("Qdrant 向量库初始化失败，请检查服务地址、API Key 和容器状态。") from None


def close_database():
    global _client
    with _client_lock:
        if _client is not None:
            _client.close()
            _client = None


@contextmanager
def _connection():
    try:
        yield initialize_database()
    except _STORE_ERRORS:
        raise VectorStoreUnavailable("Qdrant 向量库操作失败，请检查数据库状态。") from None


def _scroll(client, collection_name, *, scroll_filter=None, with_vectors=False):
    offset = None
    while True:
        points, offset = client.scroll(
            collection_name=collection_name, scroll_filter=scroll_filter,
            offset=offset, limit=256, with_payload=True, with_vectors=with_vectors,
        )
        yield from points
        if offset is None:
            break


def _doc_filter(doc_id: str) -> models.Filter:
    return models.Filter(must=[models.FieldCondition(key="doc_id", match=models.MatchValue(value=doc_id))])


def _visible_filter(client, model_provider: str) -> models.Filter | None:
    """只有最后发布了文档记录的分块才参与检索；失败/中断写入的孤立点不会召回。"""
    documents = _scroll(client, document_collection(), scroll_filter=models.Filter(must=[
        models.FieldCondition(key="model_provider", match=models.MatchValue(value=model_provider)),
        models.FieldCondition(key="status", match=models.MatchValue(value="completed")),
    ]))
    ids = [point.payload["doc_id"] for point in documents]
    return models.Filter(must=[models.FieldCondition(key="doc_id", match=models.MatchAny(any=ids))]) if ids else None


def _validate_vector(vector: list[float], model_provider: str):
    chunk_collection(model_provider)
    dimension = config.EMBEDDING_DIM[model_provider]
    if len(vector) != dimension:
        raise ValueError(f"{model_provider} 向量需要 {dimension} 维，实际为 {len(vector)} 维")
    if not all(math.isfinite(value) for value in vector) or not any(value != 0 for value in vector):
        raise ValueError("余弦检索需要有限且非零的向量")


def insert_chunks(doc_id: str, chunks: list[str], vectors: list[list[float]], model_provider: str = "openai", *, document: DocumentInfo):
    """先批量写分块，全部完成后发布文档记录；失败尽力清理分块，不伪装成事务。"""
    collection = chunk_collection(model_provider)
    if not chunks or len(chunks) != len(vectors):
        raise ValueError("分块与向量数量必须相同且不能为空")
    if document.doc_id != doc_id or document.model_provider != model_provider or document.chunk_count != len(chunks) or document.status != "completed":
        raise ValueError("文档元数据与分块不一致")
    if any(not isinstance(content, str) or not content.strip() for content in chunks):
        raise ValueError("分块内容必须为非空文本")
    for vector in vectors:
        _validate_vector(vector, model_provider)
    with _connection() as client:
        if client.retrieve(document_collection(), [_point_id(doc_id)], with_payload=False):
            raise ValueError("文档已存在，不覆盖已有数据")
        batch_size = max(1, config.QDRANT_BATCH_SIZE)
        try:
            for start in range(0, len(chunks), batch_size):
                client.upsert(collection, points=[
                    models.PointStruct(id=_point_id(doc_id, index), vector=vectors[index], payload={
                        "doc_id": doc_id, "chunk_index": index, "content": chunks[index],
                    }) for index in range(start, min(start + batch_size, len(chunks)))
                ], wait=True)
        except Exception:
            try:
                client.delete(collection, points_selector=_doc_filter(doc_id), wait=True)
            except _STORE_ERRORS:
                pass  # 即使清理失败，未发布的文档仍不参与检索。
            raise
        # 发布超时可能已成功：此时保留完整分块，避免删除已发布文档的向量。
        client.upsert(document_collection(), points=[models.PointStruct(
            id=_point_id(doc_id), vector={}, payload={
                **document.model_dump(), "created_at": datetime.now(timezone.utc).isoformat(),
            },
        )], wait=True)


def list_documents() -> list[DocumentInfo]:
    with _connection() as client:
        points = list(_scroll(client, document_collection(), scroll_filter=models.Filter(must=[
            models.FieldCondition(key="status", match=models.MatchValue(value="completed")),
        ])))
    points.sort(key=lambda point: (point.payload.get("created_at", ""), point.payload["doc_id"]), reverse=True)
    return [DocumentInfo.model_validate(point.payload) for point in points]


def get_document(doc_id: str) -> DocumentInfo | None:
    with _connection() as client:
        points = client.retrieve(document_collection(), [_point_id(doc_id)], with_payload=True)
    return DocumentInfo.model_validate(points[0].payload) if points and points[0].payload.get("status") == "completed" else None


def has_chunks(model_provider: str = "openai") -> bool:
    collection = chunk_collection(model_provider)
    with _connection() as client:
        visible = _visible_filter(client, model_provider)
        if visible is None:
            return False
        points, _ = client.scroll(collection, scroll_filter=visible, limit=1, with_payload=False, with_vectors=False)
    return bool(points)


def search_chunks(query_vector: list[float], model_provider: str = "openai", top_k: int = 5) -> list[dict]:
    _validate_vector(query_vector, model_provider)
    if not 1 <= top_k <= 100:
        raise ValueError("top_k 应在 1-100 之间")
    with _connection() as client:
        visible = _visible_filter(client, model_provider)
        if visible is None:
            return []
        points = client.query_points(
            collection_name=chunk_collection(model_provider), query=query_vector, query_filter=visible,
            search_params=models.SearchParams(hnsw_ef=max(config.HNSW_EF, top_k)),
            limit=top_k, with_payload=True, with_vectors=False,
        ).points
    return [{"doc_id": point.payload["doc_id"], "content": point.payload["content"], "score": point.score} for point in points]


def get_doc_chunks(doc_id: str, model_provider: str = "openai") -> list[dict]:
    collection = chunk_collection(model_provider)
    with _connection() as client:
        points = list(_scroll(client, collection, scroll_filter=_doc_filter(doc_id), with_vectors=True))
    return sorted([{"id": str(point.id), **point.payload, "vector": point.vector} for point in points], key=lambda row: row["chunk_index"])


def delete_document(doc_id: str) -> bool:
    with _connection() as client:
        exists = bool(client.retrieve(document_collection(), [_point_id(doc_id)], with_payload=False))
        # 先撤下发布状态，后删分块，最后删记录；保留删除标记供失败后重试。
        if exists:
            client.set_payload(document_collection(), payload={"status": "deleting"}, points=[_point_id(doc_id)], wait=True)
        for provider in config.EMBEDDING_DIM:
            client.delete(chunk_collection(provider), points_selector=_doc_filter(doc_id), wait=True)
        client.delete(document_collection(), points_selector=models.PointIdsList(points=[_point_id(doc_id)]), wait=True)
    return exists
