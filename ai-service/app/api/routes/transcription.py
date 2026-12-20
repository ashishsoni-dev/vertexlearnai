from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.core.security import require_internal_service
from app.embeddings.errors import (
    QuotaExceededError,
    QuotaLedgerUnavailableError,
    QuotaPolicyUnavailableError,
    QuotaReservationConflictError,
)
from app.transcription.errors import (
    TranscriptionConfigurationError,
    TranscriptionDisabledError,
    TranscriptionError,
    TranscriptionInputError,
    TranscriptionPrivacyBoundaryError,
    TranscriptionProviderError,
)
from app.transcription.models import LectureTranscriptionRequest, LectureTranscriptionResponse


router = APIRouter(
    prefix="/_internal/v1/ai/ingestion",
    tags=["ai-transcription"],
    dependencies=[Depends(require_internal_service)],
)


def _runtime(request: Request):
    runtime = getattr(request.app.state, "transcription_runtime", None)
    if runtime is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Lecture transcription is not configured safely.",
        )
    return runtime


@router.post("/lectures/transcriptions", response_model=LectureTranscriptionResponse)
async def transcribe_lecture_audio(
    body: LectureTranscriptionRequest,
    request: Request,
) -> LectureTranscriptionResponse:
    runtime = _runtime(request)
    try:
        return await runtime.service.transcribe(body)
    except TranscriptionPrivacyBoundaryError as exc:
        raise HTTPException(status_code=400, detail=exc.safe_message) from None
    except TranscriptionInputError as exc:
        raise HTTPException(status_code=400, detail=exc.safe_message) from None
    except QuotaReservationConflictError as exc:
        raise HTTPException(status_code=409, detail=exc.safe_message) from None
    except QuotaExceededError:
        raise HTTPException(status_code=429, detail="AI transcription quota safety limit reached.") from None
    except (QuotaPolicyUnavailableError, QuotaLedgerUnavailableError, TranscriptionConfigurationError, TranscriptionDisabledError) as exc:
        safe_message = getattr(exc, "safe_message", "AI transcription quota state is unavailable.")
        raise HTTPException(status_code=503, detail=safe_message) from None
    except TranscriptionProviderError as exc:
        provider_status = 429 if exc.code == "TRANSCRIPTION_PROVIDER_RATE_LIMITED" else 503
        raise HTTPException(status_code=provider_status, detail=exc.safe_message) from None
    except TranscriptionError as exc:
        raise HTTPException(status_code=503, detail=exc.safe_message) from None
