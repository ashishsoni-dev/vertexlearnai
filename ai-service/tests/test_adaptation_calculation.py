from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

import pytest

from app.adaptation.models import AnswerEvidence, calculate_module_mastery, recommend_difficulty


def _evidence(
    *,
    correct: bool | None,
    question_type: str = "mcq",
    status: str = "submitted",
    submitted: bool = True,
    reviewed: bool = False,
    answer_id=None,
) -> AnswerEvidence:
    moment = datetime.now(timezone.utc)
    return AnswerEvidence(
        answer_id=answer_id or uuid4(),
        question_type=question_type,
        attempt_status=status,
        submitted_at=moment if submitted else None,
        reviewed_at=moment if reviewed else None,
        is_correct=correct,
    )


def test_mastery_counts_correct_and_incorrect_submitted_objective_answers() -> None:
    result = calculate_module_mastery([
        _evidence(correct=True),
        _evidence(correct=False),
        _evidence(correct=False),
        _evidence(correct=False),
    ])
    assert result.eligible_answer_count == 4
    assert result.correct_answer_count == 1
    assert result.mastery_percent == 25.0
    assert result.assessment_status == "assessed"


def test_only_finally_reviewed_short_answers_are_eligible() -> None:
    result = calculate_module_mastery([
        _evidence(correct=True, question_type="short_answer", status="reviewed", reviewed=True),
        _evidence(correct=False, question_type="short_answer", status="submitted", reviewed=False),
        _evidence(correct=True, question_type="short_answer", status="reviewed", reviewed=False),
    ])
    assert result.eligible_answer_count == 1
    assert result.correct_answer_count == 1
    assert result.mastery_percent == 100.0


def test_incomplete_unanswered_and_pending_evidence_are_excluded() -> None:
    result = calculate_module_mastery([
        _evidence(correct=False, status="in_progress"),
        _evidence(correct=None),
        _evidence(correct=True, submitted=False),
        _evidence(correct=None, question_type="short_answer", status="reviewed", reviewed=True),
    ])
    assert result.assessment_status == "not_assessed"
    assert result.eligible_answer_count == 0
    assert result.correct_answer_count == 0
    assert result.mastery_percent is None


def test_zero_percent_is_distinct_from_not_assessed() -> None:
    result = calculate_module_mastery([_evidence(correct=False)])
    assert result.assessment_status == "assessed"
    assert result.eligible_answer_count == 1
    assert result.mastery_percent == 0.0


def test_duplicate_answer_ids_are_counted_once_on_retry() -> None:
    answer = _evidence(correct=True)
    result = calculate_module_mastery([answer, answer, answer])
    assert result.eligible_answer_count == 1
    assert result.correct_answer_count == 1
    assert result.mastery_percent == 100.0


@pytest.mark.parametrize(
    ("mastery", "expected"),
    [
        (None, "intermediate"),
        (0.0, "beginner"),
        (39.99, "beginner"),
        (40.0, "intermediate"),
        (79.99, "intermediate"),
        (80.0, "advanced"),
        (100.0, "advanced"),
    ],
)
def test_mastery_difficulty_bands_are_deterministic(mastery: float | None, expected: str) -> None:
    decision = recommend_difficulty(mastery)
    assert decision.explanation_mode == expected
    assert decision.quiz_difficulty == expected


@pytest.mark.parametrize("mastery", [-0.01, 100.01, float("nan"), float("inf")])
def test_invalid_mastery_percent_is_rejected(mastery: float) -> None:
    with pytest.raises(ValueError):
        recommend_difficulty(mastery)

def test_individually_reviewed_short_answer_counts_while_sibling_answer_is_pending() -> None:
    # Phase 2 keeps the attempt status="submitted" until every short answer
    # is reviewed, but a reviewed answer is final independently.
    result = calculate_module_mastery([
        _evidence(correct=True, question_type="mcq", status="submitted"),
        _evidence(correct=False, question_type="short_answer", status="submitted", reviewed=True),
        _evidence(correct=None, question_type="short_answer", status="submitted", reviewed=False),
    ])
    assert result.eligible_answer_count == 2
    assert result.correct_answer_count == 1
    assert result.mastery_percent == 50.0
