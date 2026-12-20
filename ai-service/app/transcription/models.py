from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.contracts.common import InternalRequestContext


MAX_AUDIO_WAV_BYTES = 50 * 1024 * 1024
MAX_AUDIO_BASE64_CHARS = ((MAX_AUDIO_WAV_BYTES + 2) // 3) * 4


class LectureTranscriptionRequest(BaseModel):
    """Internal-only transcription request; context must be asserted by Express."""

    model_config = ConfigDict(extra="forbid")

    context: InternalRequestContext
    audio_wav_base64: str = Field(min_length=16, max_length=MAX_AUDIO_BASE64_CHARS)
    source_classification: Literal["synthetic", "public", "licensed"]
    gemini_free_data_boundary_verified: Literal[True]
    source_title: str = Field(min_length=1, max_length=200)
    source_reference: str | None = Field(default=None, max_length=1000)

    @field_validator("source_title")
    @classmethod
    def trim_source_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("A source title is required.")
        return cleaned

    @field_validator("source_reference")
    @classmethod
    def trim_source_reference(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_trusted_context_and_provenance(self) -> "LectureTranscriptionRequest":
        if self.context.role not in {"instructor", "admin"}:
            raise ValueError("Only an authorized course content manager may request lecture transcription.")
        if self.context.module_id is None or self.context.lecture_id is None:
            raise ValueError("A trusted module_id and lecture_id are required.")
        if not self.context.request_id:
            raise ValueError("A trusted request_id is required for quota idempotency.")
        if self.source_classification in {"public", "licensed"} and not self.source_reference:
            raise ValueError("Public and licensed audio require a provenance reference.")
        return self


class LectureTranscriptionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    tenant_id: UUID
    course_id: UUID
    module_id: UUID
    lecture_id: UUID
    source_title: str
    source_classification: Literal["synthetic", "public", "licensed"]
    source_reference: str | None = None
    source_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    audio_duration_seconds: int = Field(ge=1, le=3600)
    transcript: str = Field(min_length=1, max_length=500_000)
    model_id: Literal["gemini-3.5-transcribe"] = "gemini-3.5-transcribe"
    provider_input_tokens: int | None = Field(default=None, ge=0)
