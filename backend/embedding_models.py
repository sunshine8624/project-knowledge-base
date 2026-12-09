"""向量模型目录与单次请求使用的不可变配置。"""
from dataclasses import dataclass, field


EMBEDDING_MODELS = {
    "openai": {
        "text-embedding-3-small": 1536,
        "text-embedding-3-large": 3072,
        "text-embedding-ada-002": 1536,
    },
    "bailian": {
        "text-embedding-v4": 1024,
        "text-embedding-v3": 1024,
        "text-embedding-v2": 1536,
    },
}
DEFAULT_EMBEDDING_MODELS = {"openai": "text-embedding-3-small", "bailian": "text-embedding-v4"}


@dataclass(frozen=True)
class EmbeddingConfig:
    provider: str
    model: str
    dimension: int
    api_key: str = field(default="", repr=False, compare=False)
    base_url: str = field(default="", repr=False, compare=False)

    def __post_init__(self):
        if self.provider not in EMBEDDING_MODELS:
            raise ValueError("model_provider 仅支持 openai 或 bailian")
        if not isinstance(self.model, str) or not self.model.strip() or len(self.model) > 200:
            raise ValueError("向量模型 ID 必须为 1–200 个字符")
        if type(self.dimension) is not int or not 1 <= self.dimension <= 65536:
            raise ValueError("向量维度必须为 1–65536 之间的整数")

    @property
    def request_options(self) -> dict:
        # v2 / ada 以及未知兼容模型使用原生维度，不发送未必支持的参数。
        if self.model in EMBEDDING_MODELS[self.provider] and (self.model.startswith("text-embedding-3-") or self.model in ("text-embedding-v3", "text-embedding-v4")):
            return {"dimensions": self.dimension}
        return {}
