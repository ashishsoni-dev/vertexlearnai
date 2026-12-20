from __future__ import annotations

from uuid import UUID
import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.contracts.chat import (
    ChatMessageResponse,
    ModeUpdateResponse,
    SendChatMessageRequest,
    SetChatModeRequest,
    StartChatSessionRequest,
    StartChatSessionResponse,
)
from app.core.security import require_internal_service
from app.adaptation.errors import AdaptationError
from app.retrieval.errors import CourseAccessDeniedError, RetrievalUnavailableError
from app.embeddings.errors import (
    EmbeddingError,
    QuotaExceededError,
    QuotaLedgerUnavailableError,
    QuotaPolicyUnavailableError,
    QuotaReservationConflictError,
)
from app.tutor.errors import ChatSessionNotFoundError, TutorError, TutorProviderError, TutorPrivacyBoundaryError


_logger = logging.getLogger("vertexlearn.ai.tutor")


router = APIRouter(
    prefix="/_internal/v1/ai/chat",
    tags=["ai-tutor"],
    dependencies=[Depends(require_internal_service)],
)


def _runtime(request: Request):
    runtime = getattr(request.app.state, "tutor_runtime", None)
    if runtime is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI Tutor is not configured safely.",
        )
    return runtime


def _raise_safe(error: Exception) -> None:
    if isinstance(error, TutorPrivacyBoundaryError):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=error.safe_message) from None
    if isinstance(error, CourseAccessDeniedError):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Course access is not authorized.") from None
    if isinstance(error, ChatSessionNotFoundError):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session was not found.") from None
    if isinstance(error, QuotaReservationConflictError):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=error.safe_message) from None
    if isinstance(error, QuotaExceededError):
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="AI Tutor quota safety limit reached.") from None
    if isinstance(error, (QuotaPolicyUnavailableError, QuotaLedgerUnavailableError, EmbeddingError)):
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="AI Tutor quota state is unavailable.") from None
    if isinstance(error, RetrievalUnavailableError):
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="AI Tutor is temporarily unavailable.") from None
    if isinstance(error, TutorProviderError) and error.code == "TUTOR_PROVIDER_RATE_LIMITED":
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=error.safe_message) from None
    if isinstance(error, TutorError):
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=error.safe_message) from None
    raise error


@router.post("/sessions", response_model=StartChatSessionResponse, status_code=status.HTTP_201_CREATED)
async def start_chat_session(body: StartChatSessionRequest, request: Request) -> StartChatSessionResponse:
    runtime = _runtime(request)
    try:
        session_id = await runtime.sessions.create_session(body.context, body.mode)
        return StartChatSessionResponse(session_id=session_id, mode=body.mode)
    except Exception as exc:
        _raise_safe(exc)
        raise


@router.post("/sessions/{session_id}/messages", response_model=ChatMessageResponse)
async def send_chat_message(
    session_id: UUID,
    body: SendChatMessageRequest,
    request: Request,
) -> ChatMessageResponse:
    runtime = _runtime(request)
    try:
        if not body.context.request_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A trusted request_id is required.")
        session = await runtime.sessions.load_session(body.context, session_id)
        recommended_mode = None
        if body.context.role == "student" and body.context.module_id is not None:
            adaptation_runtime = getattr(request.app.state, "adaptation_runtime", None)
            if adaptation_runtime is not None:
                try:
                    mastery = await adaptation_runtime.service.get_module_mastery(body.context)
                    recommended_mode = mastery.recommended_explanation_mode
                except AdaptationError:
                    # Adaptation is advisory: preserve the explicitly selected mode.
                    _logger.warning(
                        "Tutor mastery suggestion unavailable",
                        extra={"event": "tutor_mastery_suggestion_unavailable"},
                    )
        answer = await runtime.service.answer(
            body.context,
            body.message,
            session.mode,
            history=session.history,
            idempotency_key=f"tutor:{session_id}:{body.context.request_id}",
        )
        citations = [item.model_dump(mode="json") for item in answer.sources]
        await runtime.sessions.append_turn(
            body.context,
            session_id,
            body.message,
            answer.reply,
            citations,
        )
        return ChatMessageResponse(
            reply=answer.reply,
            sources=answer.sources,
            mode=answer.mode,
            no_context=answer.no_context,
            recommended_mode=recommended_mode,
        )
    except Exception as exc:
        _raise_safe(exc)
        raise


@router.put("/sessions/{session_id}/mode", response_model=ModeUpdateResponse)
async def set_chat_mode(
    session_id: UUID,
    body: SetChatModeRequest,
    request: Request,
) -> ModeUpdateResponse:
    runtime = _runtime(request)
    try:
        await runtime.sessions.set_mode(body.context, session_id, body.mode)
        return ModeUpdateResponse(mode=body.mode)
    except Exception as exc:
        _raise_safe(exc)
        raise
