from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.contracts.learning_tools import Flashcard, QuizDraftQuestion


@dataclass(frozen=True, slots=True)
class TranscriptChunk:
    chunk_id: UUID
    lecture_id: UUID
    lecture_title: str
    content: str
    timestamp_seconds: int | None
    page_number: int | None
    source_hash: str
    classification: str


@dataclass(frozen=True, slots=True)
class TranscriptBundle:
    module_id: UUID
    chunks: tuple[TranscriptChunk, ...]
    source_hash: str
    lecture_ids: tuple[UUID, ...]
    lecture_title: str | None = None

    @property
    def transcript_text(self) -> str:
        return "\n\n".join(chunk.content for chunk in self.chunks)


class SummaryGeneration(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    key_points: list[str] = Field(min_length=3, max_length=12)
    cited_chunk_ids: list[UUID] = Field(min_length=1, max_length=20)


class QuizDraftGeneration(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    questions: list[QuizDraftQuestion] = Field(min_length=5, max_length=10)


class FlashcardGeneration(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    cards: list[Flashcard] = Field(min_length=1, max_length=30)


class StudyPlanGeneration(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    plan: dict[str, object]

    @field_validator("plan")
    @classmethod
    def require_non_empty_plan(cls, value: dict[str, object]) -> dict[str, object]:
        if not value:
            raise ValueError("plan must not be empty")
        return value
