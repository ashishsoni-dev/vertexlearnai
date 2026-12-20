from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

SourceType = Literal[
    "lecture_transcript",
    "synthetic_document",
    "public_document",
    "licensed_document",
]
SourceClassification = Literal["synthetic", "public", "licensed"]


class SourceProvenance(BaseModel):
    """Server-asserted provenance; private/unclassified content is not representable."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    tenant_id: UUID
    course_id: UUID
    module_id: UUID
    lecture_id: UUID
    source_type: SourceType
    classification: SourceClassification
    source_title: str = Field(min_length=1, max_length=200)
    source_reference: str | None = Field(default=None, max_length=500)

    @field_validator("source_reference")
    @classmethod
    def reject_blank_reference(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("source_reference must not be blank")
        return value

    @model_validator(mode="after")
    def validate_provenance_policy(self) -> "SourceProvenance":
        required_classification = {
            "synthetic_document": "synthetic",
            "public_document": "public",
            "licensed_document": "licensed",
        }.get(self.source_type)
        if required_classification and self.classification != required_classification:
            raise ValueError("source classification must match source type")
        if self.classification in {"public", "licensed"} and not self.source_reference:
            raise ValueError("public and licensed sources require a source reference")
        return self


@dataclass(frozen=True, slots=True)
class ExtractedSegment:
    segment_index: int
    text: str
    page_number: int | None = None
    timestamp_seconds: int | None = None


@dataclass(frozen=True, slots=True)
class PreparedChunk:
    chunk_index: int
    content: str
    source_page_number: int | None
    source_timestamp_seconds: int | None


@dataclass(frozen=True, slots=True)
class PreparedIngestion:
    job_id: str
    source_hash: str
    tenant_id: UUID
    course_id: UUID
    module_id: UUID
    lecture_id: UUID
    source_type: SourceType
    classification: SourceClassification
    source_title: str
    mime_type: str
    source_reference: str | None
    segments_extracted: int
    characters_extracted: int
    chunks: tuple[PreparedChunk, ...]

    @property
    def source_metadata(self) -> dict[str, str]:
        metadata = {
            "source_title": self.source_title,
            "source_type": self.source_type,
            "mime_type": self.mime_type,
            "original_hash": self.source_hash,
            "classification": self.classification,
        }
        if self.source_reference:
            metadata["source_reference"] = self.source_reference
        return metadata

    @property
    def job_state(self) -> "IngestionJobState":
        return IngestionJobState(job_id=self.job_id, status=IngestionJobStatus.WAITING)


class IngestionJobStatus(StrEnum):
    WAITING = "waiting"
    ACTIVE = "active"
    COMPLETED = "completed"
    FAILED = "failed"


class IngestionJobState(BaseModel):
    """Serializable projection of the existing BullMQ job lifecycle."""

    model_config = ConfigDict(extra="forbid")

    job_id: str = Field(pattern=r"^aiingest_[a-f0-9]{48}$")
    status: IngestionJobStatus = IngestionJobStatus.WAITING
    error_code: str | None = Field(default=None, pattern=r"^[A-Z0-9_]{1,64}$")
