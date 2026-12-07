import os
import httpx
from openai import AsyncOpenAI
import config
from fastapi import HTTPException
from services.model_request_service import request_deadline


def _make_http_client() -> httpx.AsyncClient | None:
    proxy = os.environ.get("http_proxy") or os.environ.get("https_proxy")
    if proxy:
        return httpx.AsyncClient(proxy=proxy)
    return None


def _get_client(model_provider: str) -> tuple[AsyncOpenAI, str]:
    http_client = _make_http_client()
    if model_provider == "bailian":
        client = AsyncOpenAI(
            api_key=config.BAILIAN_API_KEY,
            base_url=config.BAILIAN_BASE_URL,
            timeout=httpx.Timeout(config.EMBEDDING_TIMEOUT_SECONDS, connect=10.0),
            max_retries=0,
            **({"http_client": http_client} if http_client else {}),
        )
        model = config.BAILIAN_EMBEDDING_MODEL
    else:
        client = AsyncOpenAI(
            api_key=config.OPENAI_API_KEY,
            base_url=config.OPENAI_BASE_URL,
            timeout=httpx.Timeout(config.EMBEDDING_TIMEOUT_SECONDS, connect=10.0),
            max_retries=0,
            **({"http_client": http_client} if http_client else {}),
        )
        model = config.OPENAI_EMBEDDING_MODEL
    return client, model


async def generate_embedding(text: str, model_provider: str = "openai") -> list[float]:
    client, model = _get_client(model_provider)
    async with client:
        async with request_deadline(client, config.EMBEDDING_TIMEOUT_SECONDS, "embeddings"):
            response = await client.embeddings.create(input=text, model=model)
    return response.data[0].embedding


async def validate_embedding_provider(model_provider: str = "openai") -> None:
    """在耗时的语义分析前，以固定短文本验证向量接口及数据库维度。"""
    vector = await generate_embedding("向量接口连接测试", model_provider=model_provider)
    expected_dim = config.EMBEDDING_DIM[model_provider]
    if len(vector) != expected_dim:
        raise HTTPException(status_code=502, detail=f"向量接口返回 {len(vector)} 维，当前知识库需要 {expected_dim} 维，请检查向量模型配置。")


async def generate_embeddings(texts: list[str], model_provider: str = "openai") -> list[list[float]]:
    if not texts:
        return []
    client, model = _get_client(model_provider)
    vectors = []
    batch_size = max(1, config.EMBEDDING_BATCH_SIZE)
    async with client:
        for offset in range(0, len(texts), batch_size):
            batch = texts[offset:offset + batch_size]
            async with request_deadline(client, config.EMBEDDING_TIMEOUT_SECONDS, "embeddings"):
                response = await client.embeddings.create(input=batch, model=model)
            ordered = sorted(response.data, key=lambda item: item.index)
            if [item.index for item in ordered] != list(range(len(batch))):
                raise HTTPException(status_code=502, detail="向量接口返回的结果数量或序号不完整，文档未入库，请重试。")
            vectors.extend(item.embedding for item in ordered)
    return vectors
