"""Qdrant 文档 payload 持久化、分块向量存储与余弦检索。"""
from contextlib import contextmanager
from datetime import datetime, timezone
import math
from hashlib import sha256
from threading import Lock
from uuid import NAMESPACE_URL, uuid5

from qdrant_client import QdrantClient, models
from qdrant_client.http.exceptions import ResponseHandlingException, UnexpectedResponse
from qdrant_client.local.qdrant_local import QdrantLocal

import config
from embedding_models import DEFAULT_EMBEDDING_MODELS, EMBEDDING_MODELS, EmbeddingConfig
from models.schema import DocumentInfo

_client: QdrantClient | None = None
_client_lock = Lock()
_ensured_collections: set[str] = set()
_STORE_ERRORS = (UnexpectedResponse, ResponseHandlingException, OSError)


class VectorStoreUnavailable(Exception):
    """数据库未就绪或操作失败；对外不暴露地址、API Key 或上游响应。"""


def document_collection() -> str:
    return f"{config.QDRANT_COLLECTION_PREFIX}_documents"


def chunk_collection(model_provider: str, embedding_config: EmbeddingConfig | None = None) -> str:
    settings = embedding_config or config.get_embedding_config(model_provider)
    if settings.provider != model_provider:
        raise ValueError("向量配置的服务商不一致")
    default = DEFAULT_EMBEDDING_MODELS[model_provider]
    # 保留原有默认模型的集合名，升级后仍能直接检索已有文档。
    if (settings.model, settings.dimension) == (default, EMBEDDING_MODELS[model_provider][default]):
        suffix = "bailian_v4" if model_provider == "bailian" else model_provider
    else:
        identity = sha256(f"{settings.model}\0{settings.dimension}".encode()).hexdigest()[:20]
        suffix = f"{model_provider}_{identity}"
    return f"{config.QDRANT_COLLECTION_PREFIX}_chunks_{suffix}"


def document_embedding(document: DocumentInfo) -> EmbeddingConfig:
    provider = document.model_provider
    if provider == "bailian" and not document.embedding_model:
        raise ValueError("旧百炼文档缺少向量模型信息，请重新入库")
    model = document.embedding_model or DEFAULT_EMBEDDING_MODELS.get(provider, "")
    dimension = document.embedding_dim if document.embedding_dim is not None else EMBEDDING_MODELS.get(provider, {}).get(model, 0)
    return EmbeddingConfig(provider, model, dimension)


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
            client.create_payload_index(name, "filename", models.PayloadSchemaType.KEYWORD, wait=True)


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
            for provider in EMBEDDING_MODELS:
                settings = config.get_embedding_config(provider)
                name = chunk_collection(provider, settings)
                _ensure_collection(client, name, settings.dimension)
                _ensured_collections.add(name)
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
        _ensured_collections.clear()


def _ensure_embedding_collection(client, settings: EmbeddingConfig) -> str:
    name = chunk_collection(settings.provider, settings)
    with _client_lock:
        if name not in _ensured_collections:
            _ensure_collection(client, name, settings.dimension)
            _ensured_collections.add(name)
    return name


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


def _visible_filter(client, model_provider: str, embedding_config: EmbeddingConfig | None = None) -> models.Filter | None:
    """只有最后发布了文档记录的分块才参与检索；失败/中断写入的孤立点不会召回。"""
    conditions = [
        models.FieldCondition(key="model_provider", match=models.MatchValue(value=model_provider)),
        models.FieldCondition(key="status", match=models.MatchValue(value="completed")),
    ]
    settings = embedding_config or config.get_embedding_config(model_provider)
    documents = _scroll(client, document_collection(), scroll_filter=models.Filter(must=conditions))
    ids = [point.payload["doc_id"] for point in documents if _matches_embedding(point.payload, settings)]
    return models.Filter(must=[models.FieldCondition(key="doc_id", match=models.MatchAny(any=ids))]) if ids else None


def _validate_vector(vector: list[float], model_provider: str, embedding_config: EmbeddingConfig | None = None):
    settings = embedding_config or config.get_embedding_config(model_provider)
    chunk_collection(model_provider, settings)
    dimension = settings.dimension
    if len(vector) != dimension:
        raise ValueError(f"{model_provider} 向量需要 {dimension} 维，实际为 {len(vector)} 维")
    if not all(math.isfinite(value) for value in vector) or not any(value != 0 for value in vector):
        raise ValueError("余弦检索需要有限且非零的向量")


def insert_chunks(doc_id: str, chunks: list[str], vectors: list[list[float]], model_provider: str = "openai", *, document: DocumentInfo, replaces: tuple[DocumentInfo, ...] = ()):
    """先批量写分块，全部完成后发布文档记录；失败尽力清理分块，不伪装成事务。"""
    if not chunks or len(chunks) != len(vectors):
        raise ValueError("分块与向量数量必须相同且不能为空")
    if document.doc_id != doc_id or document.model_provider != model_provider or document.chunk_count != len(chunks) or document.status != "completed":
        raise ValueError("文档元数据与分块不一致")
    settings = document_embedding(document)
    if any(not isinstance(content, str) or not content.strip() for content in chunks):
        raise ValueError("分块内容必须为非空文本")
    for vector in vectors:
        _validate_vector(vector, model_provider, settings)
    with _connection() as client:
        if client.retrieve(document_collection(), [_point_id(doc_id)], with_payload=False):
            raise ValueError("文档已存在，不覆盖已有数据")
        collection = _ensure_embedding_collection(client, settings)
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
        # 同一次目录写入发布新版本并撤下旧版本；检索只读取 completed。
        retired = [models.PointStruct(id=_point_id(old.doc_id), vector={}, payload={
            **old.model_dump(), "status": "superseded",
        }) for old in replaces if old.status == "completed"]
        client.upsert(document_collection(), points=[*retired, models.PointStruct(
            id=_point_id(doc_id), vector={}, payload={
                **document.model_dump(), "created_at": datetime.now(timezone.utc).isoformat(),
            },
        )], wait=True)


def find_upload_versions(filename: str) -> list[DocumentInfo]:
    with _connection() as client:
        points = list(_scroll(client, document_collection(), scroll_filter=models.Filter(must=[
            models.FieldCondition(key="filename", match=models.MatchValue(value=filename)),
        ])))
    points.sort(key=lambda point: (point.payload.get("created_at", ""), point.payload["doc_id"]), reverse=True)
    return [DocumentInfo.model_validate(point.payload) for point in points
            if point.payload.get("status") in ("completed", "superseded", "deleting") and _readable_document(point.payload)]


def list_documents() -> list[DocumentInfo]:
    with _connection() as client:
        points = list(_scroll(client, document_collection(), scroll_filter=models.Filter(must=[
            models.FieldCondition(key="status", match=models.MatchValue(value="completed")),
        ])))
    points.sort(key=lambda point: (point.payload.get("created_at", ""), point.payload["doc_id"]), reverse=True)
    return [DocumentInfo.model_validate(point.payload) for point in points if _readable_document(point.payload)]


def _readable_document(payload: dict) -> bool:
    try:
        document_embedding(DocumentInfo.model_validate(payload))
        return True
    except ValueError:
        return False


def _matches_embedding(payload: dict, settings: EmbeddingConfig) -> bool:
    try:
        return document_embedding(DocumentInfo.model_validate(payload)) == settings
    except ValueError:
        return False


def get_document(doc_id: str) -> DocumentInfo | None:
    with _connection() as client:
        points = client.retrieve(document_collection(), [_point_id(doc_id)], with_payload=True)
    return DocumentInfo.model_validate(points[0].payload) if points and points[0].payload.get("status") == "completed" and _readable_document(points[0].payload) else None


def has_chunks(model_provider: str = "openai", *, embedding_config: EmbeddingConfig | None = None) -> bool:
    settings = embedding_config or config.get_embedding_config(model_provider)
    collection = chunk_collection(model_provider, settings)
    with _connection() as client:
        visible = _visible_filter(client, model_provider, settings)
        if visible is None:
            return False
        _ensure_embedding_collection(client, settings)
        points, _ = client.scroll(collection, scroll_filter=visible, limit=1, with_payload=False, with_vectors=False)
    return bool(points)


def _join_passages(left: str, right: str) -> str:
    # 滑动窗口按 token 切分，边界可能含不完整的 UTF-8 字符。
    left, right = left.rstrip("\ufffd"), right.lstrip("\ufffd")
    for size in range(min(len(left), len(right)), 3, -1):
        if left.endswith(right[:size]):
            return left + right[size:]
    return "\n\n".join(part for part in (left, right) if part)


def _context_windows(client, collection, points, limit: int) -> list[dict]:
    # 只读取命中文档的前后块，旧索引已保存 doc_id / chunk_index，可直接定位。
    neighbor_ids = {_point_id(point.payload["doc_id"], point.payload["chunk_index"] + offset) for point in points
                    for offset in (-1, 1, 2) if point.payload["chunk_index"] + offset >= 0}
    rows = client.retrieve(collection, list(neighbor_ids), with_payload=True, with_vectors=False) if neighbor_ids else []
    neighbors = {(row.payload["doc_id"], row.payload["chunk_index"]): row.payload["content"] for row in rows}
    hits = []
    seen = set()
    for point in points:
        doc_id, index = point.payload["doc_id"], point.payload["chunk_index"]
        # 限制邻文长度，避免个别超长分块挤占回答模型的上下文。
        before = neighbors.get((doc_id, index - 1), "")[-450:]
        after = neighbors.get((doc_id, index + 1), "")[:650]
        if after and len(after) < 650:
            after = _join_passages(after, neighbors.get((doc_id, index + 2), "")[:650])[:650]
        content = _join_passages(_join_passages(before, point.payload["content"]), after)
        if content not in seen:
            hits.append({"doc_id": doc_id, "content": content, "score": point.score})
            seen.add(content)
        if len(hits) == limit:
            break
    return hits


def search_chunks(query_vector: list[float], model_provider: str = "openai", top_k: int = 5, *, embedding_config: EmbeddingConfig | None = None, with_context: bool = False) -> list[dict]:
    settings = embedding_config or config.get_embedding_config(model_provider)
    _validate_vector(query_vector, model_provider, settings)
    if not 1 <= top_k <= 100:
        raise ValueError("top_k 应在 1-100 之间")
    with _connection() as client:
        visible = _visible_filter(client, model_provider, settings)
        if visible is None:
            return []
        collection = _ensure_embedding_collection(client, settings)
        raw_limit = top_k * 3 if with_context else top_k
        points = client.query_points(
            collection_name=collection, query=query_vector, query_filter=visible,
            search_params=models.SearchParams(hnsw_ef=max(config.HNSW_EF, raw_limit)),
            limit=raw_limit, with_payload=True, with_vectors=False,
        ).points
        if with_context:
            return _context_windows(client, collection, points, top_k)
    return [{"doc_id": point.payload["doc_id"], "content": point.payload["content"], "score": point.score} for point in points]


def get_doc_chunks(doc_id: str, model_provider: str = "openai", *, embedding_config: EmbeddingConfig | None = None) -> list[dict]:
    document = get_document(doc_id) if embedding_config is None else None
    settings = embedding_config or (document_embedding(document) if document else config.get_embedding_config(model_provider))
    collection = chunk_collection(model_provider, settings)
    with _connection() as client:
        _ensure_embedding_collection(client, settings)
        points = list(_scroll(client, collection, scroll_filter=_doc_filter(doc_id), with_vectors=True))
    return sorted([{"id": str(point.id), **point.payload, "vector": point.vector} for point in points], key=lambda row: row["chunk_index"])


def delete_document(doc_id: str) -> bool:
    with _connection() as client:
        records = client.retrieve(document_collection(), [_point_id(doc_id)], with_payload=True)
        exists = bool(records)
        # 先撤下发布状态，后删分块，最后删记录；保留删除标记供失败后重试。
        if exists:
            client.set_payload(document_collection(), payload={"status": "deleting"}, points=[_point_id(doc_id)], wait=True)
        collections = {chunk_collection(provider) for provider in EMBEDDING_MODELS}
        if exists and _readable_document(records[0].payload):
            settings = document_embedding(DocumentInfo.model_validate(records[0].payload))
            collections.add(chunk_collection(settings.provider, settings))
        for collection in collections:
            if client.collection_exists(collection):
                client.delete(collection, points_selector=_doc_filter(doc_id), wait=True)
        client.delete(document_collection(), points_selector=models.PointIdsList(points=[_point_id(doc_id)]), wait=True)
    return exists
