from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings, build_gemini_transcription_quota_policy
from app.db.engine import create_ai_database_engine_from_settings
from app.embeddings.postgres_quota import PostgresQuotaLedger
from app.transcription.errors import TranscriptionConfigurationError, TranscriptionDisabledError
from app.transcription.provider import GeminiTranscriptionProvider
from app.transcription.service import QuotaAwareLectureTranscriptionService


@dataclass(frozen=True, slots=True)
class TranscriptionRuntime:
    engine: AsyncEngine
    service: QuotaAwareLectureTranscriptionService

    async def close(self) -> None:
        await self.engine.dispose()


def create_transcription_runtime(settings: Settings) -> TranscriptionRuntime:
    if not settings.gemini_transcription_enabled:
        raise TranscriptionDisabledError()
    if not settings.gemini_enabled or settings.gemini_api_key is None or settings.database_url is None:
        raise TranscriptionConfigurationError()
    if not settings.gemini_api_audience_18_plus_confirmed or not settings.gemini_tutor_data_boundary_confirmed:
        raise TranscriptionConfigurationError()
    policy = build_gemini_transcription_quota_policy(settings)
    if policy is None:
        raise TranscriptionConfigurationError()

    engine = create_ai_database_engine_from_settings(settings)
    provider = GeminiTranscriptionProvider(
        settings.gemini_api_key,
        settings.gemini_transcription_model,
        timeout_seconds=settings.gemini_transcription_timeout_seconds,
    )
    service = QuotaAwareLectureTranscriptionService(provider, PostgresQuotaLedger(engine), policy)
    return TranscriptionRuntime(engine=engine, service=service)
