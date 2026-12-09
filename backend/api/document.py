import os
import json
import uuid
import logging
import time
import shutil
from pathlib import Path
from contextlib import asynccontextmanager
from datetime import datetime
from openai import APIError
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from starlette.concurrency import run_in_threadpool
from models.schema import DocumentInfo
import config
from embedding_models import EmbeddingConfig
from services.extract_service import extract_text
from services.pdf_vision_service import EXTRACTION_VERSION, VisionConfig, inspect_pdf, understand_pdf
from services.clean_service import clean_text
from services.chunk_service import chunk_text, count_tokens
from services.embedding_service import generate_embeddings, validate_embedding_provider
from services.api_error_service import api_error_status, describe_api_error
from services.upload_progress_service import start_upload, update_upload, get_upload_progress
from services.upload_lock import reserve_filename
from services.qdrant_service import (
    insert_chunks, get_doc_chunks, get_document, chunk_collection, document_embedding, find_upload_versions,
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
        filename = (file.filename or "unknown").replace("\\", "/").rsplit("/", 1)[-1]
        with reserve_filename(config.UPLOAD_DIR, filename):
            return await _process_document(file, filename, chunk_mode, chunk_size, overlap, model_provider, chat_model, progress_id)
    except BaseException:
        update_upload(progress_id, "error")
        raise


@router.get("/upload-progress/{upload_id}")
def upload_progress(upload_id: uuid.UUID):
    from fastapi.responses import JSONResponse
    return JSONResponse(get_upload_progress(str(upload_id)), headers={"Cache-Control": "no-store"})


async def _process_document(
    file: UploadFile,
    filename: str,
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

    file_ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "txt"
    if file_ext not in ("pdf", "docx", "txt", "md"):
        raise HTTPException(status_code=400, detail=f"不支持的文件类型: {file_ext}，仅支持 pdf/docx/txt/md")

    content = await file.read()
    vision_config = config.get_vision_config(model_provider) if file_ext == "pdf" else None
    versions = await run_in_threadpool(find_upload_versions, filename)
    latest = next((v for v in versions if v.status == "completed"), None)
    chunk_chat_model = chat_model if chunk_mode != "sliding" else None
    if (latest and document_embedding(latest) == embedding_config
            and (file_ext != "pdf" or (latest.extraction_version == EXTRACTION_VERSION
                                      and latest.vision_model == vision_config.model))
            and (latest.chunk_mode, latest.chunk_size, latest.overlap, latest.chunk_chat_model)
            == (chunk_mode, chunk_size, overlap, chunk_chat_model)
            and await run_in_threadpool(_matches_original, latest.doc_id, file_ext, content)):
        for old in versions:
            if old.doc_id != latest.doc_id:
                await run_in_threadpool(_remove_document, old.doc_id)
        update_upload(progress_id, "completed", doc_id=latest.doc_id, completed=latest.chunk_count, total=latest.chunk_count)
        return _upload_result(latest, "reused")

    doc_id = str(uuid.uuid4())
    save_path = os.path.join(config.UPLOAD_DIR, f"{doc_id}.{file_ext}")
    try:
        doc_info, chunks, vectors = await _prepare_version(
            doc_id, filename, save_path, file_ext, content, chunk_mode, chunk_size, overlap,
            model_provider, chunk_chat_model, embedding_config, progress_id, vision_config,
        )
    except BaseException:
        _remove_files(doc_id)
        raise

    # 原件和导出均就绪后再发布。数据库超时可能已成功，此时保留完整文件供重试。
    update_upload(progress_id, "storing", completed=len(chunks), total=len(chunks))
    async with _processing_stage(doc_id, "写入知识库"):
        await run_in_threadpool(insert_chunks, doc_id, chunks, vectors, model_provider=model_provider,
                                document=doc_info, replaces=tuple(versions))
    for old in versions:
        await run_in_threadpool(_remove_document, old.doc_id)
    update_upload(progress_id, "completed")
    return _upload_result(doc_info, "replaced" if latest else "created")


def _matches_original(doc_id: str, extension: str, content: bytes) -> bool:
    if "/" in doc_id or "\\" in doc_id:
        return False
    if not all((Path(CHUNK_RESULTS_DIR) / f"{doc_id}.{ext}").is_file() for ext in ("json", "md")):
        return False
    try:
        with (Path(config.UPLOAD_DIR) / f"{doc_id}.{extension}").open("rb") as source:
            if os.fstat(source.fileno()).st_size != len(content):
                return False
            uploaded = memoryview(content)
            block = 1024 * 1024
            return all(source.read(block) == uploaded[i:i + block] for i in range(0, len(content), block))
    except FileNotFoundError:
        return False


def _upload_result(document: DocumentInfo, action: str):
    return {**document.model_dump(include={"doc_id", "filename", "chunk_count", "status", "model_provider"}), "action": action}


async def _prepare_version(doc_id: str, filename: str, save_path: str, file_ext: str, content: bytes, chunk_mode: str,
                           chunk_size: int, overlap: int, model_provider: str, chat_model: str | None,
                           embedding_config: EmbeddingConfig, progress_id: str | None,
                           vision_config: VisionConfig | None = None):
    with open(save_path, "wb") as f:
        f.write(content)

    update_upload(progress_id, "extracting", doc_id=doc_id, model_provider=model_provider)
    pages = None
    async with _processing_stage(doc_id, "提取文本"):
        if file_ext == "pdf":
            pages = await run_in_threadpool(inspect_pdf, save_path)
            cleaned = "\n".join(page.text for page in pages)
        else:
            raw_text = await run_in_threadpool(extract_text, save_path, file_ext)
            cleaned = await run_in_threadpool(clean_text, raw_text)

    if not cleaned.strip() and not any(page.visual for page in pages or []):
        raise HTTPException(status_code=400, detail="文档内容为空")

    # 先确认向量模型可用，避免先花几分钟调用聊天模型，最后才发现无法入库。
    update_upload(progress_id, "validating")
    async with _processing_stage(doc_id, "向量接口检查"):
        await validate_embedding_provider(model_provider, embedding_config=embedding_config)

    if pages is not None:
        async with _processing_stage(doc_id, "图片理解"):
            await understand_pdf(save_path, pages, str(Path(config.UPLOAD_DIR) / f"{doc_id}.pages"), vision_config,
                                 on_progress=lambda completed, total: update_upload(progress_id, "vision", completed=completed, total=total))

    logger.info("Upload doc_id=%s mode=%s provider=%s chat_model=%s characters=%s", doc_id, chunk_mode, model_provider, chat_model or "provider_default", len(cleaned))
    update_upload(progress_id, "chunking", completed=0, total=0)
    async with _processing_stage(doc_id, "文档分块"):
        options = dict(mode=chunk_mode, chunk_size=chunk_size, overlap=overlap,
                       model_provider=model_provider, chat_model=chat_model)
        if pages is None:
            chunks = await chunk_text(cleaned, **options)
        else:
            chunks = []
            for page in pages:
                text = page.content()
                if not text.strip():
                    continue
                # 语义接口当前读取前 8000 字符，按页分批，避免视觉转录被静默截断。
                sections = [text] if chunk_mode == "sliding" else [text[i:i + 7500] for i in range(0, len(text), 7500)]
                for section in sections:
                    parts = await chunk_text(section, **options)
                    chunks.extend(f"来源：{filename}（PDF 第 {page.number} 页）\n{part}" for part in parts)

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
        chunk_chat_model=chat_model,
        chunk_size=chunk_size,
        overlap=overlap,
        extraction_version=EXTRACTION_VERSION if pages is not None else None,
        vision_model=vision_config.model if vision_config else None,
        page_count=len(pages) if pages is not None else 0,
        visual_page_count=sum(page.visual for page in pages or []),
    )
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
        chat_model=chat_model,
        embedding_config=embedding_config,
        extraction={
            "version": EXTRACTION_VERSION,
            "vision_model": vision_config.model,
            "pages": [{"page": page.number, "text": page.text, "visual_description": page.description,
                       "image_url": f"/api/document/{doc_id}/pages/{page.number}" if page.visual else None}
                      for page in pages],
        } if pages is not None else None,
    )

    return doc_info, chunks, vectors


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


@router.get("/{doc_id}/pages/{page_number}")
def get_pdf_page(doc_id: uuid.UUID, page_number: int):
    from fastapi.responses import FileResponse
    if get_document(str(doc_id)) is None or page_number < 1:
        raise HTTPException(404, "文档或页面不存在")
    path = Path(config.UPLOAD_DIR) / f"{doc_id}.pages" / f"{page_number}.jpg"
    if not path.is_file():
        raise HTTPException(404, "该页没有保存图片预览，请重新导入 PDF")
    return FileResponse(path, media_type="image/jpeg")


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
    if _remove_document(doc_id):
        return {"message": "删除成功"}
    raise HTTPException(status_code=404, detail="文档不存在")


def _remove_document(doc_id: str) -> bool:
    deleted = delete_stored_document(doc_id)
    # 数据库删除结果超时时，重试仍可清理上次尚未删除的文件。
    return _remove_files(doc_id) or deleted


def _remove_files(doc_id: str) -> bool:
    if "/" in doc_id or "\\" in doc_id:
        return False
    deleted = False
    pages = Path(config.UPLOAD_DIR) / f"{doc_id}.pages"
    if pages.is_dir():
        shutil.rmtree(pages)
        deleted = True
    for directory, extensions in ((CHUNK_RESULTS_DIR, ("json", "md")), (config.UPLOAD_DIR, ("pdf", "docx", "txt", "md"))):
        for ext in extensions:
            path = os.path.join(directory, f"{doc_id}.{ext}")
            if os.path.exists(path):
                os.remove(path)
                deleted = True
    return deleted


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
    extraction: dict | None = None,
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
        "extraction": extraction,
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
    if extraction:
        separator = lines.index("---")
        lines[separator:separator] = [
            f"- **PDF 页数**: {len(extraction['pages'])}",
            f"- **图片理解模型**: {extraction['vision_model']}",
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
