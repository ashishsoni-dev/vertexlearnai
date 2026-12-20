from __future__ import annotations

import math
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.embeddings.models import EmbeddingVector


class RetrievalRequest(BaseModel):
    """Internal retrieval input built by the trusted AI-service workflow."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    query_embedding: EmbeddingVector
    top_k: int = Field(default=5, ge=1, le=10)


class RetrievedChunk(BaseModel):
    """Course-grounded passage and its citation coordinates."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    chunk_id: UUID
    lecture_id: UUID
    lecture_title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1)
    timestamp_seconds: int | None = Field(default=None, ge=0)
    page_number: int | None = Field(default=None, ge=1)
    similarity: float

    @field_validator("similarity")
    @classmethod
    def similarity_must_be_finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("similarity must be finite")
        return value
