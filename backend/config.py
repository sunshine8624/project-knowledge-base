import os
import json
from dotenv import load_dotenv

load_dotenv()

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

# --- Model Provider ---
# "openai" or "bailian"
MODEL_PROVIDER = os.getenv("MODEL_PROVIDER", "openai")

# --- OpenAI ---
# settings.json 优先，环境变量兜底
OPENAI_API_KEY = _settings.get("openai_api_key") or os.getenv("OPENAI_API_KEY", "")
OPENAI_BASE_URL = _settings.get("openai_base_url") or os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
OPENAI_EMBEDDING_MODEL = "text-embedding-3-small"
OPENAI_CHAT_MODEL = _settings.get("openai_chat_model") or os.getenv("OPENAI_CHAT_MODEL", "gpt-4o")

# --- 百炼 (DashScope Compatible Mode) ---
BAILIAN_API_KEY = _settings.get("bailian_api_key") or os.getenv("BAILIAN_API_KEY", "")
BAILIAN_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1"
BAILIAN_EMBEDDING_MODEL = "text-embedding-v1"
BAILIAN_CHAT_MODEL = _settings.get("bailian_chat_model") or os.getenv("BAILIAN_CHAT_MODEL", "qwen-plus")

# 单次请求的总等待上限；禁用 SDK 自动重试，避免失败请求反复等待。
LLM_TIMEOUT_SECONDS = float(os.getenv("LLM_TIMEOUT_SECONDS", "120"))
EMBEDDING_TIMEOUT_SECONDS = float(os.getenv("EMBEDDING_TIMEOUT_SECONDS", "30"))
EMBEDDING_BATCH_SIZE = int(os.getenv("EMBEDDING_BATCH_SIZE", "32"))


def reload_from_settings():
    """热更新：重新从 settings.json 加载接口与聊天模型配置"""
    global OPENAI_API_KEY, OPENAI_BASE_URL, OPENAI_CHAT_MODEL
    global BAILIAN_API_KEY, BAILIAN_CHAT_MODEL, _settings
    _settings = _load_settings()
    OPENAI_API_KEY = _settings.get("openai_api_key") or os.getenv("OPENAI_API_KEY", "")
    OPENAI_BASE_URL = _settings.get("openai_base_url") or os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
    OPENAI_CHAT_MODEL = _settings.get("openai_chat_model") or os.getenv("OPENAI_CHAT_MODEL", "gpt-4o")
    BAILIAN_API_KEY = _settings.get("bailian_api_key") or os.getenv("BAILIAN_API_KEY", "")
    BAILIAN_CHAT_MODEL = _settings.get("bailian_chat_model") or os.getenv("BAILIAN_CHAT_MODEL", "qwen-plus")

# --- PostgreSQL + pgvector ---
# DATABASE_URL 优先；不配置时使用下列独立参数，与 Docker Compose 默认值一致。
DATABASE_URL = os.getenv("DATABASE_URL", "")
POSTGRES_HOST = os.getenv("POSTGRES_HOST", "localhost")
POSTGRES_PORT = int(os.getenv("POSTGRES_PORT", "5432"))
POSTGRES_DB = os.getenv("POSTGRES_DB", "rag_knowledge_base")
POSTGRES_USER = os.getenv("POSTGRES_USER", "rag")
POSTGRES_PASSWORD = os.getenv("POSTGRES_PASSWORD", "rag_local_dev")
POSTGRES_POOL_SIZE = int(os.getenv("POSTGRES_POOL_SIZE", "8"))

# --- Embedding dimensions ---
EMBEDDING_DIM = {
    "openai": 1536,
    "bailian": 768,
}

# --- pgvector HNSW Index ---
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
