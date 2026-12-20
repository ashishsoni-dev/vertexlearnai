from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.contracts.common import ExplanationMode


QuestionType = Literal["mcq", "multi_select", "short_answer"]
AttemptStatus = Literal["in_progress", "submitted", "reviewed"]


@dataclass(frozen=True, slots=True)
class AnswerEvidence:
    """One authoritative answer row joined to its attempt and question."""

    answer_id: UUID
    question_type: str
    attempt_status: str
    submitted_at: datetime | None
    reviewed_at: datetime | None
    is_correct: bool | None


@dataclass(frozen=True, slots=True)
class MasteryCalculation:
    eligible_answer_count: int
    correct_answer_count: int
    mastery_percent: float | None

    @property
    def assessment_status(self) -> Literal["assessed", "not_assessed"]:
        return "assessed" if self.eligible_answer_count else "not_assessed"


@dataclass(frozen=True, slots=True)
class DifficultyRecommendation:
    explanation_mode: ExplanationMode
    quiz_difficulty: ExplanationMode


class ModuleMasteryResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    course_id: UUID
    module_id: UUID
    module_title: str = Field(min_length=1, max_length=200)
    assessment_status: Literal["assessed", "not_assessed"]
    eligible_answer_count: int = Field(ge=0)
    correct_answer_count: int = Field(ge=0)
    mastery_percent: float | None = Field(default=None, ge=0, le=100)
    recommended_explanation_mode: ExplanationMode
    recommended_quiz_difficulty: ExplanationMode

    @model_validator(mode="after")
    def validate_counts_and_percent(self) -> "ModuleMasteryResponse":
        if self.correct_answer_count > self.eligible_answer_count:
            raise ValueError("correct answers cannot exceed eligible answers")
        if self.assessment_status == "not_assessed":
            if self.eligible_answer_count != 0 or self.correct_answer_count != 0 or self.mastery_percent is not None:
                raise ValueError("not_assessed mastery must have null percent and zero counts")
        elif self.eligible_answer_count == 0 or self.mastery_percent is None:
            raise ValueError("assessed mastery requires eligible answers and a percentage")
        return self


class SimilarModuleRecommendation(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    course_id: UUID
    course_title: str = Field(min_length=1, max_length=200)
    module_id: UUID
    module_title: str = Field(min_length=1, max_length=200)
    similarity: float = Field(ge=-1, le=1)

    @model_validator(mode="after")
    def similarity_must_be_finite(self) -> "SimilarModuleRecommendation":
        if not math.isfinite(self.similarity):
            raise ValueError("similarity must be finite")
        return self


class EmbeddingRecommendationsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    status: Literal["recommended", "not_assessed", "source_embeddings_missing", "no_candidates"]
    source_course_id: UUID
    source_module_id: UUID | None = None
    source_module_title: str | None = None
    source_mastery_percent: float | None = Field(default=None, ge=0, le=100)
    recommendations: list[SimilarModuleRecommendation] = Field(default_factory=list, max_length=5)

    @model_validator(mode="after")
    def validate_status_payload(self) -> "EmbeddingRecommendationsResponse":
        if self.status == "not_assessed":
            if self.source_module_id is not None or self.recommendations:
                raise ValueError("not_assessed recommendations cannot name a weak module or candidates")
        elif self.source_module_id is None or self.source_module_title is None:
            raise ValueError("a selected source module is required")
        if self.status != "recommended" and self.recommendations:
            raise ValueError("only recommended status may contain candidates")
        if self.status == "recommended" and not self.recommendations:
            raise ValueError("recommended status requires at least one candidate")
        return self


def _is_eligible(item: AnswerEvidence) -> bool:
    """Apply the owner-approved GAP-06 inclusion rules to one answer."""
    if item.is_correct is None or item.submitted_at is None:
        return False

    if item.question_type in {"mcq", "multi_select"}:
        return item.attempt_status in {"submitted", "reviewed"}

    if item.question_type == "short_answer":
        # P2 reviews each short-answer row independently. An attempt remains
        # "submitted" while any sibling short answer is still pending, so a
        # graded answer must count as soon as its own reviewed_at/is_correct
        # fields are final; do not wait for the entire attempt to become
        # "reviewed". The global submitted_at/is_correct guards above still
        # exclude in-progress, unanswered, and ungraded evidence.
        return item.attempt_status in {"submitted", "reviewed"} and item.reviewed_at is not None

    return False


def calculate_module_mastery(evidence: list[AnswerEvidence] | tuple[AnswerEvidence, ...]) -> MasteryCalculation:
    """Recompute cumulative learner/module mastery from unique authoritative answer rows.

    Retries cannot increment a counter because the result is recomputed from the
    answer records and duplicate answer IDs are ignored. Pending, unanswered,
    unsubmitted and non-final short answers are excluded.
    """
    unique: dict[UUID, AnswerEvidence] = {}
    for item in evidence:
        unique.setdefault(item.answer_id, item)

    eligible = [item for item in unique.values() if _is_eligible(item)]
    total = len(eligible)
    correct = sum(1 for item in eligible if item.is_correct is True)
    if total == 0:
        return MasteryCalculation(0, 0, None)

    percent = (Decimal(correct) * Decimal("100") / Decimal(total)).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    return MasteryCalculation(total, correct, float(percent))


def recommend_difficulty(mastery_percent: float | None) -> DifficultyRecommendation:
    """Map GAP-06 mastery to deterministic chat and quiz defaults.

    Engineering bands for Phase 3: below 40 -> beginner; 40 to below 80 ->
    intermediate; 80 to 100 -> advanced. Unassessed learners default to
    intermediate rather than being treated as 0%.
    """
    if mastery_percent is None:
        mode: ExplanationMode = "intermediate"
    elif not math.isfinite(mastery_percent) or not 0 <= mastery_percent <= 100:
        raise ValueError("mastery_percent must be between 0 and 100")
    elif mastery_percent < 40:
        mode = "beginner"
    elif mastery_percent < 80:
        mode = "intermediate"
    else:
        mode = "advanced"
    return DifficultyRecommendation(explanation_mode=mode, quiz_difficulty=mode)
