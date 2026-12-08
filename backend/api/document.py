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
from services.extract_service import extract_text
from services.clean_service import clean_text
from services.chunk_service import chunk_text, count_tokens
from services.embedding_service import generate_embeddings, validate_embedding_provider
from services.api_error_service import api_error_status, describe_api_error
from services.pgvector_service import (
    insert_chunks, get_doc_chunks, get_document, chunk_table,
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
    model_provider: str = Form("openai"),
    chat_model: str | None = Form(None, min_length=1, max_length=200),
):
    if chunk_size < 50 or chunk_size > 5000:
        raise HTTPException(status_code=400, detail="chunk_size 应在 50-5000 之间")
    if overlap < 0 or overlap >= chunk_size:
        raise HTTPException(status_code=400, detail="overlap 应大于等于 0 且小于 chunk_size")
    if model_provider not in ("openai", "bailian"):
        raise HTTPException(status_code=400, detail="model_provider 仅支持 openai 或 bailian")
    if chunk_mode not in ("sliding", "semantic", "hybrid"):
        raise HTTPException(status_code=400, detail="chunk_mode 仅支持 sliding/semantic/hybrid")

    filename = file.filename or "unknown"
    file_ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "txt"
    if file_ext not in ("pdf", "docx", "txt", "md"):
        raise HTTPException(status_code=400, detail=f"不支持的文件类型: {file_ext}，仅支持 pdf/docx/txt/md")

    doc_id = str(uuid.uuid4())
    save_path = os.path.join(config.UPLOAD_DIR, f"{doc_id}.{file_ext}")

    content = await file.read()
    with open(save_path, "wb") as f:
        f.write(content)

    async with _processing_stage(doc_id, "提取文本"):
        raw_text = extract_text(save_path, file_ext)
        cleaned = clean_text(raw_text)

    if not cleaned.strip():
        raise HTTPException(status_code=400, detail="文档内容为空")

    # 先确认向量模型可用，避免先花几分钟调用聊天模型，最后才发现无法入库。
    async with _processing_stage(doc_id, "向量接口检查"):
        await validate_embedding_provider(model_provider)

    logger.info("Upload doc_id=%s mode=%s provider=%s chat_model=%s characters=%s", doc_id, chunk_mode, model_provider, chat_model or "provider_default", len(cleaned))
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

    async with _processing_stage(doc_id, "生成向量"):
        vectors = await generate_embeddings(chunks, model_provider=model_provider)
    doc_info = DocumentInfo(
        doc_id=doc_id,
        filename=filename,
        chunk_count=len(chunks),
        status="completed",
        model_provider=model_provider,
        chunk_mode=chunk_mode,
        chunk_size=chunk_size,
        overlap=overlap,
    )
    async with _processing_stage(doc_id, "写入知识库"):
        await run_in_threadpool(insert_chunks, doc_id, chunks, vectors, model_provider=model_provider, document=doc_info)

    _save_chunk_results(
        doc_id=doc_id,
        filename=filename,
        chunks=chunks,
        vectors=vectors,
        chunk_mode=chunk_mode,
        chunk_size=chunk_size,
        overlap=overlap,
        model_provider=model_provider,
        chat_model=(chat_model or (config.BAILIAN_CHAT_MODEL if model_provider == "bailian" else config.OPENAI_CHAT_MODEL)) if chunk_mode != "sliding" else None,
    )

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
    rows = get_doc_chunks(doc_id, model_provider=provider)
    dim = config.EMBEDDING_DIM[provider]
    records = []
    for row in rows:
        vec = row.get("vector", [])
        vec_list = [float(v) for v in vec]
        records.append({
            "id": int(row.get("id", 0)),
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
        "database": "PostgreSQL + pgvector",
        "table": chunk_table(provider),
        "schema": {
            "fields": [
                {"name": "id", "type": "BIGINT", "primary_key": True, "identity": True},
                {"name": "doc_id", "type": "TEXT", "references": "rag_documents.doc_id", "on_delete": "CASCADE"},
                {"name": "chunk_index", "type": "INTEGER"},
                {"name": "content", "type": "TEXT"},
                {"name": "vector", "type": f"vector({dim})", "dim": dim},
            ],
            "index": {
                "field": "vector",
                "type": "HNSW",
                "metric": "COSINE",
                "operator_class": "vector_cosine_ops",
                "params": {"m": config.HNSW_M, "ef_construction": config.HNSW_EF_CONSTRUCTION, "ef_search": config.HNSW_EF},
            },
        },
        "total_records": len(records),
        "records": records,
    }


@router.delete("/{doc_id}")
def delete_document(doc_id: str):
    if delete_stored_document(doc_id):
        for ext in ("json", "md"):
            path = os.path.join(CHUNK_RESULTS_DIR, f"{doc_id}.{ext}")
            if os.path.exists(path):
                os.remove(path)
        for ext in ("pdf", "docx", "txt", "md"):
            path = os.path.join(config.UPLOAD_DIR, f"{doc_id}.{ext}")
            if os.path.exists(path):
                os.remove(path)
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
):
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    json_data = {
        "doc_id": doc_id,
        "filename": filename,
        "created_at": now,
        "config": {
            "chunk_mode": chunk_mode,
            "chunk_size": chunk_size,
            "overlap": overlap,
            "model_provider": model_provider,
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
