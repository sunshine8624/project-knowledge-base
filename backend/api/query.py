import json
import config
from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool
from openai import APIError
from services.api_error_service import describe_api_error
from models.schema import QueryRequest, QueryResponse, RetrievalHit
from services.embedding_service import generate_embedding
from services.qdrant_service import has_chunks, search_chunks, VectorStoreUnavailable
from services.llm_service import generate_answer, stream_answer

router = APIRouter(prefix="/api", tags=["query"])


def empty_knowledge_message(model_provider: str) -> str:
    provider = "百炼" if model_provider == "bailian" else "OpenAI / 兼容接口"
    return f"当前选择的「{provider}」知识库暂无可检索片段，请先上传文档，并使用与文档入库一致的服务商、向量模型和维度。"


async def retrieve_hits(req: QueryRequest) -> list[dict]:
    embedding_config = config.get_embedding_config(req.model_provider)
    # 文档总数不能代表当前服务商的向量空间；检查对应集合中已发布的分块。
    # 查询失败应继续抛出数据库错误，而不是被当作空知识库处理。
    if not await run_in_threadpool(has_chunks, model_provider=req.model_provider, embedding_config=embedding_config):
        return []
    query_vector = await generate_embedding(req.question, model_provider=req.model_provider, embedding_config=embedding_config)
    return await run_in_threadpool(search_chunks, query_vector, model_provider=req.model_provider, top_k=req.top_k, embedding_config=embedding_config)


async def rerank_chunks(question: str, chunks: list[dict], model_provider: str = "openai", chat_model: str | None = None) -> list[dict]:
    from services.llm_service import call_llm
    import json

    contents = [c["content"] for c in chunks]
    numbered = "\n".join([f"[{i}] {c}" for i, c in enumerate(contents)])

    prompt = (
        "请对以下文本段落与问题的相关性进行打分（0-10分），返回 JSON 格式。\n"
        "格式: {\"scores\": [分数1, 分数2, ...]}\n"
        "只返回 JSON，不要其他内容。\n\n"
        f"问题：{question}\n\n"
        f"段落：\n{numbered}"
    )

    try:
        response = await call_llm(
            messages=[{"role": "user", "content": prompt}],
            model_provider=model_provider,
            temperature=0,
            chat_model=chat_model,
        )
        data = json.loads(response)
        scores = data.get("scores", [])
        if len(scores) == len(chunks):
            for i, chunk in enumerate(chunks):
                chunk["rerank_score"] = scores[i]
            chunks.sort(key=lambda x: x.get("rerank_score", 0), reverse=True)
    except Exception:
        pass

    return chunks


@router.post("/query", response_model=QueryResponse)
async def query(req: QueryRequest):
    answer_provider = req.chat_model_provider or req.model_provider
    req = req.model_copy(update={"chat_model": req.chat_model or config.get_chat_model(answer_provider)})
    hits = await retrieve_hits(req)

    if not hits:
        return QueryResponse(answer=empty_knowledge_message(req.model_provider), contexts=[], retrieval=[], status="empty_knowledge_base")

    if req.use_rerank:
        hits = await rerank_chunks(req.question, hits, model_provider=answer_provider, chat_model=req.chat_model)

    retrieval = []
    for hit in hits:
        retrieval.append(RetrievalHit(
            content=hit["content"],
            score=float(hit.get("score", 0)),
            rerank_score=float(hit["rerank_score"]) if hit.get("rerank_score") is not None else None,
        ))

    contexts = [hit["content"] for hit in hits]
    answer, prompt = await generate_answer(req.question, contexts, model_provider=answer_provider, chat_model=req.chat_model)

    return QueryResponse(
        answer=answer,
        contexts=contexts,
        retrieval=retrieval,
        use_rerank=req.use_rerank,
        prompt=prompt,
    )


@router.post("/query/stream")
async def query_stream(req: QueryRequest):
    answer_provider = req.chat_model_provider or req.model_provider
    req = req.model_copy(update={"chat_model": req.chat_model or config.get_chat_model(answer_provider)})
    async def event_generator():
        hits = await retrieve_hits(req)

        if not hits:
            yield f"event: metadata\ndata: {json.dumps({'retrieval': [], 'contexts': [], 'use_rerank': False, 'prompt': '', 'status': 'empty_knowledge_base'})}\n\n"
            yield f"event: delta\ndata: {json.dumps({'content': empty_knowledge_message(req.model_provider)}, ensure_ascii=False)}\n\n"
            yield "event: done\ndata: {}\n\n"
            return

        if req.use_rerank:
            hits = await rerank_chunks(req.question, hits, model_provider=answer_provider, chat_model=req.chat_model)

        retrieval = []
        for hit in hits:
            retrieval.append({
                "content": hit["content"],
                "score": float(hit.get("score", 0)),
                "rerank_score": float(hit["rerank_score"]) if hit.get("rerank_score") is not None else None,
            })

        contexts = [hit["content"] for hit in hits]
        gen, prompt = await stream_answer(req.question, contexts, model_provider=answer_provider, chat_model=req.chat_model)

        metadata = {
            "retrieval": retrieval,
            "contexts": contexts,
            "use_rerank": req.use_rerank,
            "prompt": prompt,
        }
        yield f"event: metadata\ndata: {json.dumps(metadata, ensure_ascii=False)}\n\n"

        async for chunk_text in gen:
            yield f"event: delta\ndata: {json.dumps({'content': chunk_text}, ensure_ascii=False)}\n\n"

        yield "event: done\ndata: {}\n\n"

    async def guarded_events():
        try:
            async for event in event_generator():
                yield event
        except APIError as exc:
            yield f"event: error\ndata: {json.dumps({'detail': describe_api_error(exc)}, ensure_ascii=False)}\n\n"
        except VectorStoreUnavailable as exc:
            yield f"event: error\ndata: {json.dumps({'detail': str(exc)}, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        guarded_events(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
