from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.ingestion.models import SourceProvenance


_MAX_SOURCE_BYTES = 1_048_576
_MAX_BASE64_CHARS = ((_MAX_SOURCE_BYTES + 2) // 3) * 4


class PrepareIngestionRequest(BaseModel):
    """Private, bounded request for extraction/chunk preparation only.

    P4-5A intentionally accepts synthetic lecture transcripts only. Real user
    uploads, public/licensed files and provider-backed embedding are not enabled.
    """

    model_config = ConfigDict(extra="forbid", frozen=True, str_strip_whitespace=True)

    file_name: str = Field(min_length=1, max_length=128)
    source_bytes_base64: str = Field(min_length=4, max_length=_MAX_BASE64_CHARS + 8)
    provenance: SourceProvenance

    @field_validator("file_name")
    @classmethod
    def validate_file_name(cls, value: str) -> str:
        if "/" in value or "\\" in value or value in {".", ".."}:
            raise ValueError("file_name must be a simple file name")
        return value

    @model_validator(mode="after")
    def enforce_synthetic_fixture_boundary(self) -> "PrepareIngestionRequest":
        if self.provenance.source_type != "lecture_transcript" or self.provenance.classification != "synthetic":
            raise ValueError("P4-5A accepts synthetic lecture transcripts only")
        return self


class PreparedIngestionSummary(BaseModel):
    """Content-free summary returned to the BullMQ worker."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    job_id: str = Field(pattern=r"^aiingest_[a-f0-9]{48}$")
    source_hash: str = Field(pattern=r"^[a-f0-9]{64}$")
    source_type: str = Field(pattern=r"^lecture_transcript$")
    classification: str = Field(pattern=r"^synthetic$")
    mime_type: str = Field(pattern=r"^(text/plain|text/vtt|application/x-subrip)$")
    segments_extracted: int = Field(ge=1, le=50_000)
    characters_extracted: int = Field(ge=1, le=1_000_000)
    chunks_prepared: int = Field(ge=1, le=50_000)
