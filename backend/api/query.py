import asyncio
import json
import re
from itertools import zip_longest
import config
from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool
from openai import APIError
from services.api_error_service import describe_api_error
from models.schema import QueryRequest, QueryResponse, RetrievalHit
from services.embedding_service import generate_embedding, generate_embeddings
from services.qdrant_service import has_chunks, search_chunks, VectorStoreUnavailable
from services.llm_service import generate_answer, stream_answer

router = APIRouter(prefix="/api", tags=["query"])


def empty_knowledge_message(model_provider: str) -> str:
    provider = "百炼" if model_provider == "bailian" else "OpenAI / 兼容接口"
    return f"当前选择的「{provider}」知识库暂无可检索片段，请先上传文档，并使用与文档入库一致的服务商、向量模型和维度。"


def retrieval_questions(question: str) -> list[str]:
    """为共用一个问句的并列对象补充独立查询，同时保留原问句。"""
    shared = re.fullmatch(r"(.+?)(?:分别|各自)?((?:是?怎么|是?如何|为什么|有哪些|是什么|的).*)", question.strip())
    if not shared or re.search(r"关系|区别|异同|差异|之间|共同|配合|协作|相互|互相|比较", shared[2]):
        return [question]
    subjects = re.split(r"(?:以及|和|与|及|、)", shared[1])
    if not 2 <= len(subjects) <= 3 or not all(re.fullmatch(r"[\w·-]{1,16}", s.strip()) for s in subjects):
        return [question]
    return list(dict.fromkeys([question, *(s.strip() + shared[2] for s in subjects)]))


def merge_rankings(rankings: list[list[dict]], limit: int) -> list[dict]:
    hits = []
    seen = set()
    for group in zip_longest(*rankings):
        for hit in group:
            if hit is not None and hit["content"] not in seen:
                hits.append(hit)
                seen.add(hit["content"])
                if len(hits) == limit:
                    return hits
    return hits


async def retrieve_hits(req: QueryRequest) -> list[dict]:
    embedding_config = config.get_embedding_config(req.model_provider)
    # 文档总数不能代表当前服务商的向量空间；检查对应集合中已发布的分块。
    # 查询失败应继续抛出数据库错误，而不是被当作空知识库处理。
    if not await run_in_threadpool(has_chunks, model_provider=req.model_provider, embedding_config=embedding_config):
        return []
    questions = retrieval_questions(req.question)
    if len(questions) == 1:
        vectors = [await generate_embedding(req.question, model_provider=req.model_provider, embedding_config=embedding_config)]
    else:
        vectors = await generate_embeddings(questions, model_provider=req.model_provider, embedding_config=embedding_config)

    # Top K 是交给回答模型的条数。重排需要更大的候选集才有机会补回遗漏。
    limit = max(req.top_k, min(10, req.top_k * 3)) if req.use_rerank else req.top_k
    searches = [run_in_threadpool(search_chunks, vector, model_provider=req.model_provider, top_k=limit,
                                  embedding_config=embedding_config, with_context=True) for vector in vectors]
    rankings = await asyncio.gather(*searches)
    if not req.use_rerank:
        return merge_rankings(rankings, req.top_k)

    if len(questions) == 1:
        pools = [(req.question, rankings[0])]
    else:
        # 每个对象单独评分，保留原问句召回的补充证据，再轮流选取各自最佳结果。
        pools = [(subject, merge_rankings([own + rankings[0][:2]], limit + 2))
                 for subject, own in zip(questions[1:], rankings[1:])]
    scoring = [rerank_chunks(subject, hits, model_provider=req.chat_model_provider or req.model_provider, chat_model=req.chat_model)
               for subject, hits in pools if hits]
    ranked = await asyncio.gather(*scoring)
    return merge_rankings(ranked, req.top_k)


async def rerank_chunks(question: str, chunks: list[dict], model_provider: str = "openai", chat_model: str | None = None) -> list[dict]:
    from services.llm_service import call_llm

    contents = [c["content"] for c in chunks]
    numbered = "\n".join([f"[{i}] {c}" for i, c in enumerate(contents)])

    prompt = (
        "按每段原文能否直接证明问题所问的事实打分（0-10分），按段落顺序返回 JSON。"
        "一个问题涉及多个对象时，能回答其中一个对象也应给高分。仅提到对象或相似事件给低分。\n"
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
        response = re.sub(r"^```(?:json)?\s*|\s*```$", "", response.strip(), flags=re.IGNORECASE)
        data = json.loads(response)
        scores = data.get("scores", [])
        if isinstance(scores, list) and len(scores) == len(chunks) and all(type(score) in (float, int) and 0 <= score <= 10 for score in scores):
            scored = [dict(chunk, rerank_score=score) for chunk, score in zip(chunks, scores)]
            return sorted(scored, key=lambda chunk: chunk["rerank_score"], reverse=True)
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
