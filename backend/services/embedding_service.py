import os
import math
import asyncio
from collections.abc import Callable
import httpx
from openai import AsyncOpenAI
import config
from embedding_models import EmbeddingConfig
from fastapi import HTTPException
from services.model_request_service import request_deadline


def _make_http_client() -> httpx.AsyncClient | None:
    proxy = os.environ.get("http_proxy") or os.environ.get("https_proxy")
    if proxy:
        return httpx.AsyncClient(proxy=proxy)
    return None


def _get_client(model_provider: str, embedding_config: EmbeddingConfig | None = None) -> tuple[AsyncOpenAI, str]:
    settings = embedding_config or config.get_embedding_config(model_provider)
    if settings.provider != model_provider:
        raise ValueError("向量配置的服务商不一致")
    http_client = _make_http_client()
    client = AsyncOpenAI(
        api_key=settings.api_key,
        base_url=settings.base_url,
        timeout=httpx.Timeout(config.EMBEDDING_TIMEOUT_SECONDS, connect=10.0),
        max_retries=0,
        **({"http_client": http_client} if http_client else {}),
    )
    return client, settings.model


async def generate_embedding(text: str, model_provider: str = "openai", *, embedding_config: EmbeddingConfig | None = None) -> list[float]:
    settings = embedding_config or config.get_embedding_config(model_provider)
    client, model = _get_client(model_provider, settings)
    async with client:
        async with request_deadline(client, config.EMBEDDING_TIMEOUT_SECONDS, "embeddings"):
            response = await client.embeddings.create(
                input=text, model=model,
                **settings.request_options,
            )
    return response.data[0].embedding


async def validate_embedding_provider(model_provider: str = "openai", *, embedding_config: EmbeddingConfig | None = None) -> None:
    """在耗时的语义分析前，以固定短文本验证向量接口及数据库维度。"""
    settings = embedding_config or config.get_embedding_config(model_provider)
    vector = await generate_embedding("向量接口连接测试", model_provider=model_provider, embedding_config=settings)
    expected_dim = settings.dimension
    if len(vector) != expected_dim:
        raise HTTPException(status_code=502, detail=f"向量接口返回 {len(vector)} 维，当前知识库需要 {expected_dim} 维，请检查向量模型配置。")
    if not all(math.isfinite(value) for value in vector) or not any(vector):
        raise HTTPException(status_code=502, detail="向量接口返回了无效向量，请检查模型配置。")


async def generate_embeddings(texts: list[str], model_provider: str = "openai", *, embedding_config: EmbeddingConfig | None = None, on_progress: Callable[[int, int], None] | None = None) -> list[list[float]]:
    if not texts:
        return []
    settings = embedding_config or config.get_embedding_config(model_provider)
    client, model = _get_client(model_provider, settings)
    vectors: list[list[float]] = [[] for _ in texts]
    batch_size = max(1, config.EMBEDDING_BATCH_SIZE)
    if model_provider == "bailian":
        # text-embedding-v4 每次最多接收 10 条文本。
        batch_size = min(batch_size, 10)
    offsets = iter(range(0, len(texts), batch_size))
    completed = 0

    async def worker():
        nonlocal completed
        for offset in offsets:
            batch = texts[offset:offset + batch_size]
            async with request_deadline(client, config.EMBEDDING_TIMEOUT_SECONDS, "embeddings"):
                response = await client.embeddings.create(
                    input=batch, model=model,
                    **settings.request_options,
                )
            ordered = sorted(response.data, key=lambda item: item.index)
            if [item.index for item in ordered] != list(range(len(batch))):
                raise HTTPException(status_code=502, detail="向量接口返回的结果数量或序号不完整，文档未入库，请重试。")
            # 各批可乱序完成，但向量必须与原始文本逐条对应。
            vectors[offset:offset + len(batch)] = [item.embedding for item in ordered]
            completed += len(batch)
            if on_progress:
                on_progress(completed, len(texts))

    async with client:
        workers = [asyncio.create_task(worker()) for _ in range(min(config.EMBEDDING_CONCURRENCY, math.ceil(len(texts) / batch_size)))]
        try:
            await asyncio.gather(*workers)
        except BaseException:
            # 一个批次失败后停止其余请求；客户端关闭前等待取消完成。
            for task in workers:
                task.cancel()
            await asyncio.gather(*workers, return_exceptions=True)
            raise
    return vectors
