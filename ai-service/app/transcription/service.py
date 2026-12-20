from __future__ import annotations

import hashlib
import io
import logging
import math
import wave
from dataclasses import dataclass

from app.embeddings.errors import (
    QuotaExceededError,
    QuotaLedgerUnavailableError,
    QuotaPolicyUnavailableError,
)
from app.embeddings.models import QuotaPolicy
from app.embeddings.postgres_quota import PostgresQuotaLedger
from app.transcription.errors import (
    TranscriptionInputError,
    TranscriptionPrivacyBoundaryError,
)
from app.transcription.models import LectureTranscriptionRequest, LectureTranscriptionResponse
from app.transcription.provider import GeminiTranscriptionProvider


_logger = logging.getLogger("vertexlearn.ai.transcription")
_AUDIO_TOKEN_ESTIMATE_PER_SECOND = 25  # Provider's published audio-token estimate.
_MAX_AUDIO_DURATION_SECONDS = 60 * 60


@dataclass(frozen=True, slots=True)
class AudioInfo:
    duration_seconds: int
    sha256: str


def inspect_wav(audio_wav: bytes) -> AudioInfo:
    """Validate the exact FFmpeg output profile and derive duration/hash."""
    try:
        with wave.open(io.BytesIO(audio_wav), "rb") as wav:
            channels = wav.getnchannels()
            sample_width = wav.getsampwidth()
            sample_rate = wav.getframerate()
            frames = wav.getnframes()
            compression = wav.getcomptype()
            if (
                channels != 1
                or sample_width != 2
                or sample_rate != 16_000
                or frames <= 0
                or compression != "NONE"
            ):
                raise TranscriptionInputError()
            exact_duration = frames / sample_rate
            if exact_duration > _MAX_AUDIO_DURATION_SECONDS:
                raise TranscriptionInputError()
            duration = max(1, math.ceil(exact_duration))
    except (wave.Error, EOFError, OSError) as exc:
        raise TranscriptionInputError() from exc

    return AudioInfo(duration_seconds=duration, sha256=hashlib.sha256(audio_wav).hexdigest())


class QuotaAwareLectureTranscriptionService:
    """Transcribe approved non-confidential audio after atomic quota reservation."""

    def __init__(
        self,
        provider: GeminiTranscriptionProvider,
        ledger: PostgresQuotaLedger,
        policy: QuotaPolicy,
    ) -> None:
        self._provider = provider
        self._ledger = ledger
        self._policy = policy

    async def transcribe(self, body: LectureTranscriptionRequest) -> LectureTranscriptionResponse:
        if body.source_classification not in {"synthetic", "public", "licensed"}:
            raise TranscriptionPrivacyBoundaryError()

        try:
            import base64
            audio_wav = base64.b64decode(body.audio_wav_base64, validate=True)
        except (ValueError, TypeError) as exc:
            raise TranscriptionInputError() from exc
        if not audio_wav or len(audio_wav) > 50 * 1024 * 1024:
            raise TranscriptionInputError()

        audio = inspect_wav(audio_wav)
        estimated_input_tokens = max(1, audio.duration_seconds * _AUDIO_TOKEN_ESTIMATE_PER_SECOND)
        reservation = await self._ledger.reserve(
            self._policy,
            estimated_input_tokens,
            idempotency_key=f"transcription:{body.context.request_id}",
        )
        if reservation.warning_metrics:
            _logger.warning(
                "Gemini transcription quota reached warning threshold",
                extra={
                    "event": "provider_quota_warning",
                    "provider": self._policy.provider,
                    "model": self._policy.model_id,
                    "metrics": list(reservation.warning_metrics),
                },
            )

        try:
            result = await self._provider.transcribe_wav(audio_wav)
        except Exception:
            await self._ledger.settle(reservation, None)
            raise

        await self._ledger.settle(reservation, result.input_token_count)
        return LectureTranscriptionResponse(
            tenant_id=body.context.tenant_id,
            course_id=body.context.course_id,
            module_id=body.context.module_id,
            lecture_id=body.context.lecture_id,
            source_title=body.source_title,
            source_classification=body.source_classification,
            source_reference=body.source_reference,
            source_sha256=audio.sha256,
            audio_duration_seconds=audio.duration_seconds,
            transcript=result.transcript,
            provider_input_tokens=result.input_token_count,
        )
