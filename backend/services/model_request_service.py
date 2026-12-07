import asyncio
from contextlib import asynccontextmanager

import httpx
from openai import APITimeoutError, AsyncOpenAI


@asynccontextmanager
async def request_deadline(client: AsyncOpenAI, seconds: float, resource: str):
    """同时限制连接、读取和流式处理的总时间，保持统一的 SDK 错误类型。"""
    try:
        async with asyncio.timeout(seconds):
            yield
    except TimeoutError as exc:
        request = httpx.Request("POST", str(client.base_url).rstrip("/") + "/" + resource)
        raise APITimeoutError(request=request) from exc
