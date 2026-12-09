from pydantic import BaseModel, Field
from typing import Literal, Optional
import config


class UploadRequest(BaseModel):
    chunk_mode: str = "sliding"  # "sliding" | "semantic" | "hybrid"
    chunk_size: int = 500
    overlap: int = 100
    model_provider: Literal["openai", "bailian"] = Field(default_factory=lambda: config.MODEL_PROVIDER)


class QueryRequest(BaseModel):
    question: str
    model_provider: Literal["openai", "bailian"] = Field(default_factory=lambda: config.MODEL_PROVIDER)
    chat_model_provider: Optional[Literal["openai", "bailian"]] = None
    chat_model: Optional[str] = Field(default=None, min_length=1, max_length=200)
    top_k: int = Field(default=5, ge=1, le=100)
    use_rerank: bool = True


class RetrievalHit(BaseModel):
    content: str
    score: float
    rerank_score: Optional[float] = None


class QueryResponse(BaseModel):
    answer: str
    contexts: list[str]
    status: Literal["answered", "empty_knowledge_base"] = "answered"
    retrieval: Optional[list[RetrievalHit]] = None
    use_rerank: bool = False
    prompt: Optional[str] = None


class DocumentInfo(BaseModel):
    doc_id: str
    filename: str
    chunk_count: int
    status: str
    model_provider: str = "openai"
    embedding_model: Optional[str] = None
    embedding_dim: Optional[int] = None
    chunk_mode: str = "sliding"
    chunk_chat_model: Optional[str] = None
    chunk_size: int = 500
    overlap: int = 100
    extraction_version: Optional[str] = None
    vision_model: Optional[str] = None
    page_count: int = 0
    visual_page_count: int = 0
