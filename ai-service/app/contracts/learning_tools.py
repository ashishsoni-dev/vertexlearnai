from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.contracts.common import InternalRequestContext


class LearningSourceCitation(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    chunk_id: UUID
    lecture_id: UUID
    lecture_title: str = Field(min_length=1, max_length=200)
    timestamp_seconds: int | None = Field(default=None, ge=0)
    page_number: int | None = Field(default=None, ge=1)


class LectureSummaryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    context: InternalRequestContext

    @model_validator(mode="after")
    def require_selected_lecture(self):
        if self.context.role == "admin":
            raise ValueError("Admin is not permitted to use learning tools.")
        if self.context.module_id is None or self.context.lecture_id is None:
            raise ValueError("A trusted module_id and lecture_id are required.")
        if not self.context.request_id:
            raise ValueError("A trusted request_id is required.")
        return self


class LectureSummaryResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    status: Literal["completed", "no_context"]
    lecture_id: UUID
    lecture_title: str = Field(min_length=1, max_length=200)
    key_points: list[str] = Field(default_factory=list, max_length=12)
    citations: list[LearningSourceCitation] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def keep_no_context_empty(self):
        if self.status == "no_context" and (self.key_points or self.citations):
            raise ValueError("A no-context summary cannot contain generated key points or citations.")
        if self.status == "completed" and not self.key_points:
            raise ValueError("A completed summary must contain key points.")
        return self


class GenerateQuizDraftRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    context: InternalRequestContext
    question_count: int = Field(default=5, ge=5, le=10)

    @model_validator(mode="after")
    def restrict_quiz_generation_to_instructors(self):
        # GAP-07: Instructor review only; Admin and Student are denied.
        if self.context.role != "instructor":
            raise ValueError("Only the owning Instructor may generate a quiz draft.")
        if self.context.module_id is None or self.context.lecture_id is None:
            raise ValueError("A trusted module_id and lecture_id are required.")
        if not self.context.request_id:
            raise ValueError("A trusted request_id is required.")
        return self


class QuizDraftQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    question: str = Field(min_length=1, max_length=1000)
    options: list[str] = Field(min_length=2, max_length=6)
    correct_option_indices: list[int] = Field(min_length=1)
    explanation: str = Field(default="", max_length=2000)

    @field_validator("question", "explanation")
    @classmethod
    def trim_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("options")
    @classmethod
    def trim_options(cls, values: list[str]) -> list[str]:
        cleaned = [value.strip() for value in values]
        if any(not value for value in cleaned) or len(set(cleaned)) != len(cleaned):
            raise ValueError("Quiz options must be non-empty and unique.")
        return cleaned

    @model_validator(mode="after")
    def validate_correct_option_indices(self):
        if len(set(self.correct_option_indices)) != len(self.correct_option_indices):
            raise ValueError("correct_option_indices must not contain duplicates")
        if any(index < 0 or index >= len(self.options) for index in self.correct_option_indices):
            raise ValueError("correct_option_indices must reference an existing option")
        return self


class QuizDraftResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    quiz_id: UUID
    status: Literal["review_required"] = "review_required"
    is_published: Literal[False] = False
    questions: list[QuizDraftQuestion] = Field(min_length=5, max_length=10)


class GenerateFlashcardsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    context: InternalRequestContext
    card_count: int = Field(default=10, ge=1, le=30)

    @model_validator(mode="after")
    def validate_module_and_role(self):
        if self.context.role not in {"student", "instructor"}:
            raise ValueError("Admin is not permitted to use learning tools.")
        if self.context.module_id is None:
            raise ValueError("A trusted module_id is required.")
        if not self.context.request_id:
            raise ValueError("A trusted request_id is required.")
        return self


class Flashcard(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    question: str = Field(min_length=1, max_length=1000)
    answer: str = Field(min_length=1, max_length=3000)

    @field_validator("question", "answer")
    @classmethod
    def trim_text(cls, value: str) -> str:
        return value.strip()


class FlashcardResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    module_id: UUID
    generation_id: UUID
    cards: list[Flashcard] = Field(min_length=1, max_length=30)
    reused_existing_generation: bool = False


class QuizScoreHistory(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    module_title: str = Field(min_length=1, max_length=200)
    quiz_title: str = Field(min_length=1, max_length=200)
    score_percentage: float = Field(ge=0, le=100)
    assessed_at: datetime

    @field_validator("assessed_at")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("assessed_at must be timezone-aware")
        return value


class StudyPlanRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    context: InternalRequestContext
    quiz_history: list[QuizScoreHistory] = Field(min_length=1, max_length=50)
    history_data_classification: Literal["synthetic"]

    @model_validator(mode="after")
    def restrict_study_plan_to_student_and_synthetic_history(self):
        if self.context.role != "student":
            raise ValueError("Personalized study plans are student-scoped.")
        if not self.context.request_id:
            raise ValueError("A trusted request_id is required.")
        return self


class StudyPlanResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    plan_id: UUID
    course_id: UUID
    plan: dict[str, object]
    history_data_classification: Literal["synthetic"] = "synthetic"
