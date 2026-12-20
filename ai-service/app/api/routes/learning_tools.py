from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.contracts.learning_tools import (
    FlashcardResponse,
    GenerateFlashcardsRequest,
    GenerateQuizDraftRequest,
    LectureSummaryRequest,
    LectureSummaryResponse,
    QuizDraftResponse,
    StudyPlanRequest,
    StudyPlanResponse,
)
from app.core.security import require_internal_service
from app.embeddings.errors import (
    QuotaExceededError,
    QuotaLedgerUnavailableError,
    QuotaPolicyUnavailableError,
    QuotaReservationConflictError,
)
from app.learning_tools.errors import (
    LearningToolsError,
    LearningToolsNoSourceError,
    LearningToolsPersistenceError,
    LearningToolsPrivacyBoundaryError,
    LearningToolsProviderError,
)
from app.retrieval.errors import CourseAccessDeniedError


router = APIRouter(
    prefix="/_internal/v1/ai/learning-tools",
    tags=["ai-learning-tools"],
    dependencies=[Depends(require_internal_service)],
)


def _runtime(request: Request):
    runtime = getattr(request.app.state, "learning_tools_runtime", None)
    if runtime is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI learning tools are not configured safely.",
        )
    return runtime


def _raise_safe(error: Exception) -> None:
    if isinstance(error, (LearningToolsPrivacyBoundaryError,)):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=error.safe_message) from None
    if isinstance(error, CourseAccessDeniedError):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Course access is not authorized.") from None
    if isinstance(error, LearningToolsNoSourceError):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=error.safe_message) from None
    if isinstance(error, QuotaReservationConflictError):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=error.safe_message) from None
    if isinstance(error, QuotaExceededError):
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="AI learning-tools quota safety limit reached.") from None
    if isinstance(error, (QuotaPolicyUnavailableError, QuotaLedgerUnavailableError)):
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="AI learning-tools quota state is unavailable.") from None
    if isinstance(error, LearningToolsProviderError) and error.code == "LEARNING_TOOLS_PROVIDER_RATE_LIMITED":
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=error.safe_message) from None
    if isinstance(error, (LearningToolsPersistenceError, LearningToolsProviderError, LearningToolsError)):
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=error.safe_message) from None
    raise error


@router.post("/lectures/summary", response_model=LectureSummaryResponse)
async def summarize_lecture(body: LectureSummaryRequest, request: Request) -> LectureSummaryResponse:
    runtime = _runtime(request)
    try:
        return await runtime.service.summarize_lecture(body)
    except Exception as exc:
        _raise_safe(exc)
        raise


@router.post("/lectures/quiz-drafts", response_model=QuizDraftResponse, status_code=status.HTTP_201_CREATED)
async def generate_quiz_draft(body: GenerateQuizDraftRequest, request: Request) -> QuizDraftResponse:
    runtime = _runtime(request)
    try:
        return await runtime.service.generate_quiz_draft(body)
    except Exception as exc:
        _raise_safe(exc)
        raise


@router.post("/modules/flashcards", response_model=FlashcardResponse)
async def generate_flashcards(body: GenerateFlashcardsRequest, request: Request) -> FlashcardResponse:
    runtime = _runtime(request)
    try:
        return await runtime.service.generate_flashcards(body)
    except Exception as exc:
        _raise_safe(exc)
        raise


@router.post("/study-plans", response_model=StudyPlanResponse)
async def generate_study_plan(body: StudyPlanRequest, request: Request) -> StudyPlanResponse:
    runtime = _runtime(request)
    try:
        return await runtime.service.generate_study_plan(body)
    except Exception as exc:
        _raise_safe(exc)
        raise
