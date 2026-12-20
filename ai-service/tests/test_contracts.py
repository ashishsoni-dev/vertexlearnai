from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.contracts.chat import ChatMessageResponse, CitationSource, SendChatMessageRequest, StartChatSessionRequest
from app.contracts.common import InternalRequestContext
from app.contracts.learning_tools import GenerateQuizDraftRequest, QuizDraftResponse, StudyPlanRequest


def make_context(**overrides) -> dict[str, object]:
    values: dict[str, object] = {
        "tenant_id": uuid4(),
        "user_id": uuid4(),
        "role": "student",
        "course_id": uuid4(),
        "module_id": uuid4(),
        "lecture_id": uuid4(),
        "request_id": "contract-test-request",
    }
    values.update(overrides)
    return values


def test_internal_context_requires_server_asserted_tenant_and_course() -> None:
    context = InternalRequestContext.model_validate(make_context())

    assert context.tenant_id
    assert context.course_id
    assert context.role == "student"


def test_internal_context_rejects_unrecognized_fields() -> None:
    with pytest.raises(ValidationError):
        InternalRequestContext.model_validate(make_context(authorized=True))


def test_chat_message_is_bounded_and_context_scoped() -> None:
    request = SendChatMessageRequest.model_validate({
        "context": make_context(),
        "message": "  Explain binary search.  ",
    })

    assert request.message == "Explain binary search."
    with pytest.raises(ValidationError):
        SendChatMessageRequest.model_validate({"context": make_context(), "message": "x" * 4001})
    with pytest.raises(ValidationError):
        SendChatMessageRequest.model_validate({"context": make_context(), "message": "   "})


def test_admin_is_denied_ai_tutor_chat_and_quiz_draft_generation() -> None:
    with pytest.raises(ValidationError):
        StartChatSessionRequest(context=make_context(role="admin"))
    with pytest.raises(ValidationError):
        GenerateQuizDraftRequest(context=make_context(role="admin"), question_count=5)


def test_student_cannot_generate_instructor_quiz_draft() -> None:
    with pytest.raises(ValidationError):
        GenerateQuizDraftRequest(context=make_context(role="student"), question_count=5)


def test_study_plan_is_student_scoped_and_requires_synthetic_quiz_history() -> None:
    request = StudyPlanRequest(
        context=make_context(),
        history_data_classification="synthetic",
        quiz_history=[{
            "module_title": "Operating Systems",
            "quiz_title": "Scheduling Basics",
            "score_percentage": 78,
            "assessed_at": "2026-12-01T12:00:00Z",
        }],
    )
    assert request.context.role == "student"
    assert request.history_data_classification == "synthetic"

    with pytest.raises(ValidationError):
        StudyPlanRequest(
            context=make_context(role="instructor"),
            history_data_classification="synthetic",
            quiz_history=[],
        )

    with pytest.raises(ValidationError):
        StudyPlanRequest.model_validate({
            "context": make_context(),
            "history_data_classification": "real",
            "quiz_history": [{"score": 100}],
        })


def test_quiz_draft_count_must_match_prd_range() -> None:
    assert GenerateQuizDraftRequest(context=make_context(role="instructor"), question_count=5).question_count == 5
    assert GenerateQuizDraftRequest(context=make_context(role="instructor"), question_count=10).question_count == 10
    with pytest.raises(ValidationError):
        GenerateQuizDraftRequest(context=make_context(role="instructor"), question_count=4)
    with pytest.raises(ValidationError):
        GenerateQuizDraftRequest(context=make_context(role="instructor"), question_count=11)


def test_quiz_draft_response_requires_review_status_and_5_to_10_questions() -> None:
    question = {
        "question": "What does HTTP stand for?",
        "options": ["Hypertext Transfer Protocol", "High Transfer Text Process"],
        "correct_option_indices": [0],
    }
    response = QuizDraftResponse(quiz_id=uuid4(), questions=[question] * 5)

    assert response.status == "review_required"
    assert len(response.questions) == 5

    with pytest.raises(ValidationError):
        QuizDraftResponse(quiz_id=uuid4(), questions=[question] * 4)
    with pytest.raises(ValidationError):
        QuizDraftResponse(quiz_id=uuid4(), questions=[{**question, "correct_option_indices": [2]}] * 5)


def test_chat_citation_requires_source_identity() -> None:
    citation = CitationSource(
        chunk_id=uuid4(),
        lecture_id=uuid4(),
        lecture_title="Sorting Algorithms",
        timestamp_seconds=120,
    )
    response = ChatMessageResponse(
        reply="Binary search halves the remaining search interval.",
        sources=[citation],
        mode="intermediate",
    )

    assert response.sources[0].timestamp_seconds == 120
