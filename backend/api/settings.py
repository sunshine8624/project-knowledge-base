import json
import os
import tempfile
from asyncio import Lock
from dataclasses import replace
import math
from typing import Literal
from fastapi import APIRouter, HTTPException
import config
from services.llm_service import _get_chat_client
from services.embedding_service import generate_embedding, validate_embedding_provider
from embedding_models import EMBEDDING_MODELS, EmbeddingConfig

router = APIRouter(prefix="/api/settings", tags=["settings"])

_ALLOWED_KEYS = {
    "default_model_provider",
    "openai_api_key",
    "openai_base_url",
    "openai_chat_model",
    "openai_vision_model",
    "openai_embedding_model",
    "openai_embedding_dimension",
    "bailian_api_key",
    "bailian_base_url",
    "bailian_chat_model",
    "bailian_vision_model",
    "bailian_embedding_model",
    "bailian_embedding_dimension",
}
_SENSITIVE_KEYS = {"openai_api_key", "bailian_api_key"}
_save_lock = Lock()


def _read_settings() -> dict:
    if os.path.exists(config.SETTINGS_FILE):
        with open(config.SETTINGS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def _write_settings(data: dict):
    directory = os.path.dirname(os.path.abspath(config.SETTINGS_FILE))
    os.makedirs(directory, exist_ok=True)
    # 临时文件权限为 0600；原子替换，避免写到一半破坏已有配置。
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=directory, delete=False) as f:
        temporary_path = f.name
        try:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.close()
            os.replace(temporary_path, config.SETTINGS_FILE)
        finally:
            if os.path.exists(temporary_path):
                os.unlink(temporary_path)


def _mask(value: str) -> str:
    if not value or len(value) <= 8:
        return "*" * len(value) if value else ""
    return value[:4] + "*" * (len(value) - 8) + value[-4:]


@router.get("")
async def get_settings():
    return {
        "default_model_provider": config.MODEL_PROVIDER,
        "openai_api_key": _mask(config.OPENAI_API_KEY),
        "openai_base_url": config.OPENAI_BASE_URL,
        "openai_chat_model": config.OPENAI_CHAT_MODEL,
        "openai_vision_model": config.OPENAI_VISION_MODEL,
        "openai_embedding_model": config.OPENAI_EMBEDDING_MODEL,
        "openai_embedding_dimension": config.EMBEDDING_DIM["openai"],
        "bailian_api_key": _mask(config.BAILIAN_API_KEY),
        "bailian_base_url": config.BAILIAN_BASE_URL,
        "bailian_chat_model": config.BAILIAN_CHAT_MODEL,
        "bailian_vision_model": config.BAILIAN_VISION_MODEL,
        "bailian_embedding_model": config.BAILIAN_EMBEDDING_MODEL,
        "bailian_embedding_dimension": config.EMBEDDING_DIM["bailian"],
    }


@router.post("")
async def save_settings(body: dict):
    # 验证期间串行化保存，避免慢速上游验证覆盖另一请求刚保存的配置。
    async with _save_lock:
        current = _read_settings()
        for key in _ALLOWED_KEYS.intersection(body):
            value = body[key]
            if key.endswith("_embedding_dimension"):
                if type(value) is not int or not 1 <= value <= 65536:
                    raise HTTPException(status_code=422, detail=f"{key} 必须为 1–65536 之间的整数")
                current[key] = value
                continue
            if not isinstance(value, str):
                raise HTTPException(status_code=422, detail=f"{key} 必须是字符串")
            value = value.strip()
            if key == "default_model_provider" and value not in ("openai", "bailian"):
                raise HTTPException(status_code=422, detail="默认服务商仅支持 openai 或 bailian")
            if key.endswith("_embedding_model") and (not value or len(value) > 200):
                raise HTTPException(status_code=422, detail="向量模型 ID 必须为 1–200 个字符")
            if key.endswith("_vision_model") and len(value) > 200:
                raise HTTPException(status_code=422, detail="图片理解模型 ID 不能超过 200 个字符")
            if key in _SENSITIVE_KEYS and "*" in value:
                continue
            current[key] = value

        changed = []
        for provider in EMBEDDING_MODELS:
            before = config.get_embedding_config(provider)
            model_key, dim_key = f"{provider}_embedding_model", f"{provider}_embedding_dimension"
            model = current.get(model_key) or before.model
            changing_model = model != before.model
            if not changing_model:
                if dim_key in body and body[dim_key] != before.dimension:
                    raise HTTPException(status_code=422, detail="向量维度由模型自动匹配，不能单独修改；请通过模型选择切换向量配置。")
                continue
            dimension = EMBEDDING_MODELS[provider].get(model)
            if dimension is not None and dim_key in body and body[dim_key] != dimension:
                raise HTTPException(status_code=422, detail=f"{model} 在当前系统中使用 {dimension} 维，维度由模型自动匹配。")
            key_name, url_name = f"{provider}_api_key", f"{provider}_base_url"
            api_key = (current[key_name] or os.getenv(f"{provider.upper()}_API_KEY", "")) if key_name in current else before.api_key
            default_url = config.BAILIAN_DEFAULT_BASE_URL if provider == "bailian" else "https://api.openai.com/v1"
            base_url = (current[url_name] or os.getenv(f"{provider.upper()}_BASE_URL") or default_url) if url_name in current else before.base_url
            try:
                after = EmbeddingConfig(provider, model, dimension or 1, api_key, base_url)
            except ValueError as error:
                raise HTTPException(status_code=422, detail=str(error)) from None
            if changing_model:
                confirmations = body.get("embedding_change_confirmation")
                expected = {"model": before.model, "dimension": before.dimension}
                if not isinstance(confirmations, dict) or confirmations.get(provider) != expected:
                    raise HTTPException(status_code=409, detail="切换向量模型或维度需要二次确认；请重新读取当前配置后确认切换。")
                if not after.api_key:
                    raise HTTPException(status_code=400, detail="请先配置该服务商的 API Key，再切换向量模型。")
                changed.append((after, dimension is None))

        # 失败不会保存任何字段；使用草稿中的连接验证新模型及真实输出维度。
        for settings, detect_dimension in changed:
            if detect_dimension:
                vector = await generate_embedding("向量接口连接测试", model_provider=settings.provider, embedding_config=settings)
                if not vector or not all(math.isfinite(value) for value in vector) or not any(vector):
                    raise HTTPException(status_code=502, detail="向量接口返回了无效向量，配置未保存。")
                try:
                    settings = replace(settings, dimension=len(vector))
                except ValueError as error:
                    raise HTTPException(status_code=502, detail=str(error)) from None
            else:
                await validate_embedding_provider(settings.provider, embedding_config=settings)
            current[f"{settings.provider}_embedding_dimension"] = settings.dimension

        _write_settings(current)
        config.reload_from_settings()

        return {"message": "配置已保存"}


@router.get("/embedding-models")
async def get_embedding_models(model_provider: Literal["openai", "bailian"] = "openai"):
    settings = config.get_embedding_config(model_provider)
    models = dict(EMBEDDING_MODELS[model_provider])
    models[settings.model] = settings.dimension
    return {"models": [{"id": model, "dimension": dimension} for model, dimension in models.items()]}


@router.get("/models")
async def get_models(model_provider: Literal["openai", "bailian"] = "openai"):
    api_key = config.BAILIAN_API_KEY if model_provider == "bailian" else config.OPENAI_API_KEY
    if not api_key:
        raise HTTPException(status_code=400, detail="请先在「API 配置」中保存该服务商的 API Key。")
    client, model = _get_chat_client(model_provider)
    async with client:
        result = await client.with_options(timeout=20.0, max_retries=0).models.list()
    return {"models": sorted({item.id for item in result.data}), "chat_model": model}
