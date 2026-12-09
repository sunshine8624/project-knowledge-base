import os
import json
from threading import RLock
from dotenv import load_dotenv
from embedding_models import DEFAULT_EMBEDDING_MODELS, EMBEDDING_MODELS, EmbeddingConfig

load_dotenv()

# 将固定版本的分词词表随源码交付，首次导入不再联网下载。
os.environ.setdefault("TIKTOKEN_CACHE_DIR", os.path.join(os.path.dirname(__file__), "tokenizer_cache"))

# Ensure local model API endpoints bypass proxy
_no_proxy = os.environ.get("no_proxy", "")
if "localhost" not in _no_proxy:
    os.environ["no_proxy"] = f"{_no_proxy},localhost,127.0.0.1" if _no_proxy else "localhost,127.0.0.1"
    os.environ["NO_PROXY"] = os.environ["no_proxy"]

# --- settings.json 路径 ---
SETTINGS_FILE = os.getenv("SETTINGS_FILE") or os.path.join(os.path.dirname(__file__), "settings.json")


def _load_settings() -> dict:
    """从 settings.json 读取配置"""
    if os.path.exists(SETTINGS_FILE):
        with open(SETTINGS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


_settings = _load_settings()
_settings_lock = RLock()


def resolve_embedding(provider: str, settings: dict) -> tuple[str, int]:
    model = settings.get(f"{provider}_embedding_model") or os.getenv(f"{provider.upper()}_EMBEDDING_MODEL") or DEFAULT_EMBEDDING_MODELS[provider]
    dimension = settings.get(f"{provider}_embedding_dimension")
    if dimension is None:
        dimension = int(os.getenv(f"{provider.upper()}_EMBEDDING_DIMENSION") or EMBEDDING_MODELS[provider].get(model, 0))
    EmbeddingConfig(provider, model, dimension)
    return model, dimension

# --- Model Provider ---
# "openai" or "bailian"
MODEL_PROVIDER = _settings.get("default_model_provider") or os.getenv("MODEL_PROVIDER", "openai")

# --- OpenAI ---
# settings.json 优先，环境变量兜底
OPENAI_API_KEY = _settings.get("openai_api_key") or os.getenv("OPENAI_API_KEY", "")
OPENAI_BASE_URL = _settings.get("openai_base_url") or os.getenv("OPENAI_BASE_URL") or "https://api.openai.com/v1"
OPENAI_EMBEDDING_MODEL, _openai_embedding_dimension = resolve_embedding("openai", _settings)
OPENAI_CHAT_MODEL = _settings.get("openai_chat_model") or os.getenv("OPENAI_CHAT_MODEL", "gpt-4o")
OPENAI_VISION_MODEL = _settings.get("openai_vision_model") or os.getenv("OPENAI_VISION_MODEL") or "gpt-4o"

# --- 百炼 (DashScope Compatible Mode) ---
BAILIAN_API_KEY = _settings.get("bailian_api_key") or os.getenv("BAILIAN_API_KEY", "")
BAILIAN_DEFAULT_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1"
BAILIAN_BASE_URL = _settings.get("bailian_base_url") or os.getenv("BAILIAN_BASE_URL") or BAILIAN_DEFAULT_BASE_URL
BAILIAN_EMBEDDING_MODEL, _bailian_embedding_dimension = resolve_embedding("bailian", _settings)
BAILIAN_CHAT_MODEL = _settings.get("bailian_chat_model") or os.getenv("BAILIAN_CHAT_MODEL", "qwen-plus")
BAILIAN_VISION_MODEL = _settings.get("bailian_vision_model") or os.getenv("BAILIAN_VISION_MODEL") or "qwen-vl-plus"

# 单次请求的总等待上限；禁用 SDK 自动重试，避免失败请求反复等待。
LLM_TIMEOUT_SECONDS = float(os.getenv("LLM_TIMEOUT_SECONDS", "120"))
EMBEDDING_TIMEOUT_SECONDS = float(os.getenv("EMBEDDING_TIMEOUT_SECONDS", "30"))
EMBEDDING_BATCH_SIZE = int(os.getenv("EMBEDDING_BATCH_SIZE", "32"))
EMBEDDING_CONCURRENCY = max(1, int(os.getenv("EMBEDDING_CONCURRENCY", "3")))
VISION_CONCURRENCY = max(1, int(os.getenv("VISION_CONCURRENCY", "2")))


def reload_from_settings():
    """热更新配置；向量请求以快照保证模型、维度与连接在处理中保持一致。"""
    global OPENAI_API_KEY, OPENAI_BASE_URL, OPENAI_CHAT_MODEL, OPENAI_EMBEDDING_MODEL
    global BAILIAN_API_KEY, BAILIAN_BASE_URL, BAILIAN_CHAT_MODEL, BAILIAN_EMBEDDING_MODEL, EMBEDDING_DIM, MODEL_PROVIDER, _settings
    global OPENAI_VISION_MODEL, BAILIAN_VISION_MODEL
    with _settings_lock:
        settings = _load_settings()
        openai_model, openai_dim = resolve_embedding("openai", settings)
        bailian_model, bailian_dim = resolve_embedding("bailian", settings)
        _settings = settings
        MODEL_PROVIDER = settings.get("default_model_provider") or os.getenv("MODEL_PROVIDER", "openai")
        OPENAI_API_KEY = settings.get("openai_api_key") or os.getenv("OPENAI_API_KEY", "")
        OPENAI_BASE_URL = settings.get("openai_base_url") or os.getenv("OPENAI_BASE_URL") or "https://api.openai.com/v1"
        OPENAI_CHAT_MODEL = settings.get("openai_chat_model") or os.getenv("OPENAI_CHAT_MODEL", "gpt-4o")
        OPENAI_VISION_MODEL = settings.get("openai_vision_model") or os.getenv("OPENAI_VISION_MODEL") or "gpt-4o"
        BAILIAN_API_KEY = settings.get("bailian_api_key") or os.getenv("BAILIAN_API_KEY", "")
        BAILIAN_BASE_URL = settings.get("bailian_base_url") or os.getenv("BAILIAN_BASE_URL") or BAILIAN_DEFAULT_BASE_URL
        BAILIAN_CHAT_MODEL = settings.get("bailian_chat_model") or os.getenv("BAILIAN_CHAT_MODEL", "qwen-plus")
        BAILIAN_VISION_MODEL = settings.get("bailian_vision_model") or os.getenv("BAILIAN_VISION_MODEL") or "qwen-vl-plus"
        OPENAI_EMBEDDING_MODEL, BAILIAN_EMBEDDING_MODEL = openai_model, bailian_model
        EMBEDDING_DIM = {"openai": openai_dim, "bailian": bailian_dim}


def get_chat_model(provider: str) -> str:
    with _settings_lock:
        if provider == "openai":
            return OPENAI_CHAT_MODEL
        if provider == "bailian":
            return BAILIAN_CHAT_MODEL
        raise ValueError("model_provider 仅支持 openai 或 bailian")


def get_embedding_config(provider: str = "openai") -> EmbeddingConfig:
    with _settings_lock:
        if provider == "openai":
            return EmbeddingConfig(provider, OPENAI_EMBEDDING_MODEL, EMBEDDING_DIM[provider], OPENAI_API_KEY, OPENAI_BASE_URL)
        if provider == "bailian":
            return EmbeddingConfig(provider, BAILIAN_EMBEDDING_MODEL, EMBEDDING_DIM[provider], BAILIAN_API_KEY, BAILIAN_BASE_URL)
        raise ValueError("model_provider 仅支持 openai 或 bailian")


def get_vision_config(provider: str):
    from services.pdf_vision_service import VisionConfig
    with _settings_lock:
        if provider == "openai":
            return VisionConfig(provider, OPENAI_VISION_MODEL, OPENAI_API_KEY, OPENAI_BASE_URL)
        if provider == "bailian":
            return VisionConfig(provider, BAILIAN_VISION_MODEL, BAILIAN_API_KEY, BAILIAN_BASE_URL)
        raise ValueError("model_provider 仅支持 openai 或 bailian")

# --- Qdrant ---
QDRANT_URL = os.getenv("QDRANT_URL", "http://localhost:6333")
QDRANT_API_KEY = os.getenv("QDRANT_API_KEY", "")
QDRANT_COLLECTION_PREFIX = os.getenv("QDRANT_COLLECTION_PREFIX", "rag")
QDRANT_TIMEOUT_SECONDS = float(os.getenv("QDRANT_TIMEOUT_SECONDS", "30"))
QDRANT_BATCH_SIZE = int(os.getenv("QDRANT_BATCH_SIZE", "64"))

# --- Embedding dimensions ---
EMBEDDING_DIM = {
    "openai": _openai_embedding_dimension,
    "bailian": _bailian_embedding_dimension,
}

# --- Qdrant HNSW Index ---
HNSW_M = 16
HNSW_EF_CONSTRUCTION = 200
HNSW_EF = 64
SEARCH_TOP_K = 5

# --- Chunk ---
DEFAULT_CHUNK_SIZE = 500
DEFAULT_OVERLAP = 100

# --- Upload ---
UPLOAD_DIR = os.path.join(os.path.dirname(__file__), "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)
