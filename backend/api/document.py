import os
import json
import uuid
import logging
import time
from contextlib import asynccontextmanager
from datetime import datetime
from openai import APIError
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from starlette.concurrency import run_in_threadpool
from models.schema import DocumentInfo
import config
from embedding_models import EmbeddingConfig
from services.extract_service import extract_text
from services.clean_service import clean_text
from services.chunk_service import chunk_text, count_tokens
from services.embedding_service import generate_embeddings, validate_embedding_provider
from services.api_error_service import api_error_status, describe_api_error
from services.upload_progress_service import start_upload, update_upload, get_upload_progress
from services.qdrant_service import (
    insert_chunks, get_doc_chunks, get_document, chunk_collection, document_embedding,
    list_documents as list_stored_documents,
    delete_document as delete_stored_document,
)

router = APIRouter(prefix="/api/document", tags=["document"])
logger = logging.getLogger("uvicorn.error")

CHUNK_RESULTS_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "chunk_results")
os.makedirs(CHUNK_RESULTS_DIR, exist_ok=True)

@asynccontextmanager
async def _processing_stage(doc_id: str, stage: str):
    started = time.monotonic()
    logger.info("Upload doc_id=%s stage=%s started", doc_id, stage)
    try:
        yield
    except APIError as exc:
        logger.warning("Upload doc_id=%s stage=%s failed elapsed=%.2fs upstream_status=%s error=%s", doc_id, stage, time.monotonic() - started, getattr(exc, "status_code", None), type(exc).__name__)
        raise HTTPException(status_code=api_error_status(exc), detail=f"{stage}失败：{describe_api_error(exc)}") from exc
    except Exception:
        logger.warning("Upload doc_id=%s stage=%s failed elapsed=%.2fs", doc_id, stage, time.monotonic() - started)
        raise
    else:
        logger.info("Upload doc_id=%s stage=%s completed elapsed=%.2fs", doc_id, stage, time.monotonic() - started)


@router.post("/upload")
async def upload_document(
    file: UploadFile = File(...),
    chunk_mode: str = Form("sliding"),
    chunk_size: int = Form(500),
    overlap: int = Form(100),
    model_provider: str | None = Form(None),
    chat_model: str | None = Form(None, min_length=1, max_length=200),
    upload_id: uuid.UUID | None = Form(None),
):
    progress_id = str(upload_id) if upload_id else None
    if progress_id:
        start_upload(progress_id)
    try:
        return await _process_document(file, chunk_mode, chunk_size, overlap, model_provider, chat_model, progress_id)
    except BaseException:
        update_upload(progress_id, "error")
        raise


@router.get("/upload-progress/{upload_id}")
def upload_progress(upload_id: uuid.UUID):
    from fastapi.responses import JSONResponse
    return JSONResponse(get_upload_progress(str(upload_id)), headers={"Cache-Control": "no-store"})


async def _process_document(
    file: UploadFile,
    chunk_mode: str,
    chunk_size: int,
    overlap: int,
    model_provider: str | None,
    chat_model: str | None,
    progress_id: str | None,
):
    model_provider = model_provider or config.MODEL_PROVIDER
    if chunk_size < 50 or chunk_size > 5000:
        raise HTTPException(status_code=400, detail="chunk_size 应在 50-5000 之间")
    if overlap < 0 or overlap >= chunk_size:
        raise HTTPException(status_code=400, detail="overlap 应大于等于 0 且小于 chunk_size")
    if model_provider not in ("openai", "bailian"):
        raise HTTPException(status_code=400, detail="model_provider 仅支持 openai 或 bailian")
    if chunk_mode not in ("sliding", "semantic", "hybrid"):
        raise HTTPException(status_code=400, detail="chunk_mode 仅支持 sliding/semantic/hybrid")
    embedding_config = config.get_embedding_config(model_provider)
    chat_model = chat_model or config.get_chat_model(model_provider)

    filename = file.filename or "unknown"
    file_ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "txt"
    if file_ext not in ("pdf", "docx", "txt", "md"):
        raise HTTPException(status_code=400, detail=f"不支持的文件类型: {file_ext}，仅支持 pdf/docx/txt/md")

    doc_id = str(uuid.uuid4())
    save_path = os.path.join(config.UPLOAD_DIR, f"{doc_id}.{file_ext}")

    content = await file.read()
    with open(save_path, "wb") as f:
        f.write(content)

    update_upload(progress_id, "extracting", doc_id=doc_id, model_provider=model_provider)
    async with _processing_stage(doc_id, "提取文本"):
        raw_text = await run_in_threadpool(extract_text, save_path, file_ext)
        cleaned = await run_in_threadpool(clean_text, raw_text)

    if not cleaned.strip():
        raise HTTPException(status_code=400, detail="文档内容为空")

    # 先确认向量模型可用，避免先花几分钟调用聊天模型，最后才发现无法入库。
    update_upload(progress_id, "validating")
    async with _processing_stage(doc_id, "向量接口检查"):
        await validate_embedding_provider(model_provider, embedding_config=embedding_config)

    logger.info("Upload doc_id=%s mode=%s provider=%s chat_model=%s characters=%s", doc_id, chunk_mode, model_provider, chat_model or "provider_default", len(cleaned))
    update_upload(progress_id, "chunking")
    async with _processing_stage(doc_id, "文档分块"):
        chunks = await chunk_text(
            cleaned,
            mode=chunk_mode,
            chunk_size=chunk_size,
            overlap=overlap,
            model_provider=model_provider,
            chat_model=chat_model,
        )

    if not chunks:
        raise HTTPException(status_code=400, detail="文档内容为空，无法分块")

    update_upload(progress_id, "embedding", completed=0, total=len(chunks))
    async with _processing_stage(doc_id, "生成向量"):
        progress_options = {"on_progress": lambda completed, total: update_upload(progress_id, "embedding", completed=completed, total=total)} if progress_id else {}
        vectors = await generate_embeddings(chunks, model_provider=model_provider, embedding_config=embedding_config, **progress_options)
    doc_info = DocumentInfo(
        doc_id=doc_id,
        filename=filename,
        chunk_count=len(chunks),
        status="completed",
        model_provider=model_provider,
        embedding_model=embedding_config.model,
        embedding_dim=embedding_config.dimension,
        chunk_mode=chunk_mode,
        chunk_size=chunk_size,
        overlap=overlap,
    )
    update_upload(progress_id, "storing", completed=len(chunks), total=len(chunks))
    async with _processing_stage(doc_id, "写入知识库"):
        await run_in_threadpool(insert_chunks, doc_id, chunks, vectors, model_provider=model_provider, document=doc_info)

    update_upload(progress_id, "exporting")
    await run_in_threadpool(_save_chunk_results,
        doc_id=doc_id,
        filename=filename,
        chunks=chunks,
        vectors=vectors,
        chunk_mode=chunk_mode,
        chunk_size=chunk_size,
        overlap=overlap,
        model_provider=model_provider,
        chat_model=(chat_model or (config.BAILIAN_CHAT_MODEL if model_provider == "bailian" else config.OPENAI_CHAT_MODEL)) if chunk_mode != "sliding" else None,
        embedding_config=embedding_config,
    )

    update_upload(progress_id, "completed")
    return {
        "doc_id": doc_id,
        "filename": filename,
        "chunk_count": len(chunks),
        "status": "completed",
        "model_provider": model_provider,
    }


@router.get("/list")
def list_documents():
    return list_stored_documents()


@router.get("/{doc_id}/chunks")
def get_chunk_results(doc_id: str):
    if get_document(doc_id) is None:
        raise HTTPException(status_code=404, detail="文档不存在")
    json_path = os.path.join(CHUNK_RESULTS_DIR, f"{doc_id}.json")
    if not os.path.exists(json_path):
        raise HTTPException(status_code=404, detail="分块结果不存在")
    with open(json_path, "r", encoding="utf-8") as f:
        return json.load(f)


@router.get("/{doc_id}/vectors")
def get_vector_data(doc_id: str):
    document = get_document(doc_id)
    if document is None:
        raise HTTPException(status_code=404, detail="文档不存在")
    provider = document.model_provider
    embedding_config = document_embedding(document)
    rows = get_doc_chunks(doc_id, model_provider=provider, embedding_config=embedding_config)
    dim = embedding_config.dimension
    records = []
    for row in rows:
        vec = row.get("vector", [])
        vec_list = [float(v) for v in vec]
        records.append({
            "id": str(row["id"]),
            "doc_id": row.get("doc_id"),
            "chunk_index": row.get("chunk_index"),
            "content": row.get("content"),
            "vector": {
                "dim": len(vec_list),
                "values_preview": [round(v, 6) for v in vec_list[:16]],
                "values_tail": [round(v, 6) for v in vec_list[-4:]],
            },
        })
    return {
        "database": "Qdrant",
        "collection": chunk_collection(provider, embedding_config),
        "schema": {
            "fields": [
                {"name": "id", "type": "UUID", "primary_key": True},
                {"name": "doc_id", "type": "keyword", "storage": "payload"},
                {"name": "chunk_index", "type": "integer", "storage": "payload"},
                {"name": "content", "type": "text", "storage": "payload"},
                {"name": "vector", "type": "dense_vector", "dim": dim},
            ],
            "index": {
                "field": "vector",
                "type": "HNSW",
                "metric": "COSINE",
                "params": {"m": config.HNSW_M, "ef_construct": config.HNSW_EF_CONSTRUCTION, "hnsw_ef": config.HNSW_EF},
            },
        },
        "total_records": len(records),
        "records": records,
    }


@router.delete("/{doc_id}")
def delete_document(doc_id: str):
    deleted = delete_stored_document(doc_id)
    # 数据库删除结果超时时，重试仍可清理上次尚未删除的文件。
    for directory, extensions in ((CHUNK_RESULTS_DIR, ("json", "md")), (config.UPLOAD_DIR, ("pdf", "docx", "txt", "md"))):
        for ext in extensions:
            path = os.path.join(directory, f"{doc_id}.{ext}")
            if os.path.exists(path):
                os.remove(path)
                deleted = True
    if deleted:
        return {"message": "删除成功"}
    raise HTTPException(status_code=404, detail="文档不存在")


def _save_chunk_results(
    doc_id: str,
    filename: str,
    chunks: list[str],
    vectors: list[list[float]],
    chunk_mode: str,
    chunk_size: int,
    overlap: int,
    model_provider: str,
    chat_model: str | None = None,
    embedding_config: EmbeddingConfig | None = None,
):
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    embedding_config = embedding_config or config.get_embedding_config(model_provider)

    json_data = {
        "doc_id": doc_id,
        "filename": filename,
        "created_at": now,
        "config": {
            "chunk_mode": chunk_mode,
            "chunk_size": chunk_size,
            "overlap": overlap,
            "model_provider": model_provider,
            "embedding_model": embedding_config.model,
            "embedding_dim": embedding_config.dimension,
            "chat_model": chat_model,
        },
        "total_chunks": len(chunks),
        "chunks": [],
    }
    for i, (text, vec) in enumerate(zip(chunks, vectors)):
        json_data["chunks"].append({
            "index": i,
            "token_count": count_tokens(text),
            "char_count": len(text),
            "content": text,
            "embedding_dim": len(vec),
            "embedding_preview": [round(v, 6) for v in vec[:8]],
        })

    json_path = os.path.join(CHUNK_RESULTS_DIR, f"{doc_id}.json")
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(json_data, f, ensure_ascii=False, indent=2)

    lines = [
        f"# 分块结果：{filename}",
        "",
        f"- **文档 ID**: `{doc_id}`",
        f"- **处理时间**: {now}",
        f"- **分块模式**: {chunk_mode}",
        f"- **Chunk Size**: {chunk_size}",
        f"- **Overlap**: {overlap}",
        f"- **模型**: {model_provider}",
        f"- **分块分析模型**: {chat_model or '无需聊天模型（滑动窗口）'}",
        f"- **总分块数**: {len(chunks)}",
        "",
        "---",
        "",
    ]
    for i, (text, vec) in enumerate(zip(chunks, vectors)):
        lines.append(f"## Chunk {i} ({count_tokens(text)} tokens, {len(text)} chars)")
        lines.append("")
        lines.append(f"**Embedding** ({len(vec)}d): `[{', '.join(f'{v:.4f}' for v in vec[:6])}  ...]`")
        lines.append("")
        lines.append("```")
        lines.append(text)
        lines.append("```")
        lines.append("")

    md_path = os.path.join(CHUNK_RESULTS_DIR, f"{doc_id}.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
