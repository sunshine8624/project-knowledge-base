import json
import os
import tempfile
from typing import Literal
from fastapi import APIRouter, HTTPException
import config
from services.llm_service import _get_chat_client

router = APIRouter(prefix="/api/settings", tags=["settings"])

_ALLOWED_KEYS = {
    "openai_api_key",
    "openai_base_url",
    "openai_chat_model",
    "bailian_api_key",
    "bailian_chat_model",
}
_SENSITIVE_KEYS = {"openai_api_key", "bailian_api_key"}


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
        "openai_api_key": _mask(config.OPENAI_API_KEY),
        "openai_base_url": config.OPENAI_BASE_URL,
        "openai_chat_model": config.OPENAI_CHAT_MODEL,
        "bailian_api_key": _mask(config.BAILIAN_API_KEY),
        "bailian_chat_model": config.BAILIAN_CHAT_MODEL,
    }


@router.post("")
async def save_settings(body: dict):
    current = _read_settings()

    for key in _ALLOWED_KEYS:
        if key in body:
            value = body[key]
            if not isinstance(value, str):
                raise HTTPException(status_code=422, detail=f"{key} 必须是字符串")
            value = value.strip()
            if key in _SENSITIVE_KEYS and "*" in value:
                continue
            current[key] = value

    _write_settings(current)

    config.reload_from_settings()

    return {"message": "配置已保存"}


@router.get("/models")
async def get_models(model_provider: Literal["openai", "bailian"] = "openai"):
    api_key = config.BAILIAN_API_KEY if model_provider == "bailian" else config.OPENAI_API_KEY
    if not api_key:
        raise HTTPException(status_code=400, detail="请先在「API 配置」中保存该服务商的 API Key。")
    client, model = _get_chat_client(model_provider)
    async with client:
        result = await client.with_options(timeout=20.0, max_retries=0).models.list()
    return {"models": sorted({item.id for item in result.data}), "chat_model": model}
