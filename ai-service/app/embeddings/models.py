from __future__ import annotations

import math
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class QuotaLimits(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    rpm: int = Field(gt=0)
    tpm: int = Field(gt=0)
    rpd: int = Field(gt=0)


class QuotaPolicy(BaseModel):
    """A dashboard-verified, model-specific Free Tier quota snapshot."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    provider: Literal["gemini"] = "gemini"
    model_id: str = Field(default="gemini-embedding-2", min_length=1, max_length=100)
    limits: QuotaLimits
    verified_at: datetime
    valid_until: datetime
    source_label: str = Field(min_length=1, max_length=160)
    warning_ratio: float = Field(default=0.50, gt=0, lt=1)
    hard_stop_ratio: float = Field(default=0.60, gt=0, le=1)
    daily_reset_timezone: Literal["America/Los_Angeles"] = "America/Los_Angeles"
    quota_scope_key: str = Field(default="default-gemini-project", min_length=1, max_length=128)

    @model_validator(mode="after")
    def validate_window(self) -> "QuotaPolicy":
        if self.verified_at.tzinfo is None or self.verified_at.utcoffset() is None:
            raise ValueError("verified_at must be timezone-aware")
        if self.valid_until.tzinfo is None or self.valid_until.utcoffset() is None:
            raise ValueError("valid_until must be timezone-aware")
        if self.valid_until <= self.verified_at:
            raise ValueError("valid_until must be after verified_at")
        if self.warning_ratio >= self.hard_stop_ratio:
            raise ValueError("warning_ratio must be lower than hard_stop_ratio")
        return self

    def is_current(self, now: datetime) -> bool:
        if now.tzinfo is None or now.utcoffset() is None:
            return False
        return self.verified_at <= now < self.valid_until


class EmbeddingVector(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    model_id: Literal["gemini-embedding-2"] = "gemini-embedding-2"
    dimensions: Literal[1536] = 1536
    values: list[float] = Field(min_length=1536, max_length=1536)
    prompt_token_count: int | None = Field(default=None, ge=0)

    @field_validator("values")
    @classmethod
    def values_must_be_finite(cls, values: list[float]) -> list[float]:
        if len(values) != 1536 or not all(math.isfinite(value) for value in values):
            raise ValueError("embedding must contain exactly 1536 finite values")
        return values


class EmbeddedChunk(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    chunk_index: int = Field(ge=0)
    content: str = Field(min_length=1)
    source_page_number: int | None = Field(default=None, ge=1)
    source_timestamp_seconds: int | None = Field(default=None, ge=0)
    embedding: EmbeddingVector


class EmbeddedIngestion(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    job_id: str = Field(pattern=r"^aiingest_[a-f0-9]{48}$")
    source_hash: str = Field(pattern=r"^[a-f0-9]{64}$")
    tenant_id: str
    course_id: str
    module_id: str
    lecture_id: str
    embedding_model: Literal["gemini-embedding-2"] = "gemini-embedding-2"
    chunks: tuple[EmbeddedChunk, ...] = Field(min_length=1)
