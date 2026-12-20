from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings, build_gemini_embedding_quota_policy, build_gemini_tutor_quota_policy
from app.db.engine import create_ai_database_engine_from_settings
from app.embeddings.postgres_quota import PostgresQuotaLedger
from app.embeddings.provider import create_gemini_embedding_provider
from app.retrieval.service import PostgresCourseRetriever
from app.tutor.errors import TutorConfigurationError, TutorDisabledError
from app.tutor.provider import GeminiTutorProvider, QuotaAwareTutorGenerator
from app.tutor.query_embedder import QuotaAwareQueryEmbedder
from app.tutor.repository import PostgresTutorSessionRepository
from app.tutor.service import CourseTutorService


@dataclass(frozen=True, slots=True)
class TutorRuntime:
    engine: AsyncEngine
    service: CourseTutorService
    sessions: PostgresTutorSessionRepository

    async def close(self) -> None:
        await self.engine.dispose()


def create_tutor_runtime(settings: Settings) -> TutorRuntime:
    """Create a production tutor runtime only after all independent gates pass."""
    if not settings.gemini_tutor_enabled:
        raise TutorDisabledError()
    if not settings.gemini_enabled or settings.gemini_api_key is None:
        raise TutorConfigurationError()
    if not settings.gemini_api_audience_18_plus_confirmed or not settings.gemini_tutor_data_boundary_confirmed:
        raise TutorConfigurationError()
    embedding_policy = build_gemini_embedding_quota_policy(settings)
    tutor_policy = build_gemini_tutor_quota_policy(settings)
    if embedding_policy is None or tutor_policy is None:
        raise TutorConfigurationError()
    if settings.database_url is None:
        raise TutorConfigurationError()

    engine = create_ai_database_engine_from_settings(settings)
    ledger = PostgresQuotaLedger(engine)
    embedding_provider = create_gemini_embedding_provider(settings)
    query_embedder = QuotaAwareQueryEmbedder(embedding_provider, ledger, embedding_policy)
    tutor_provider = GeminiTutorProvider(
        settings.gemini_api_key,
        settings.gemini_tutor_model,
        timeout_seconds=settings.gemini_request_timeout_seconds,
    )
    generator = QuotaAwareTutorGenerator(tutor_provider, ledger, tutor_policy)
    retriever = PostgresCourseRetriever(engine)
    service = CourseTutorService(query_embedder, retriever, generator)
    sessions = PostgresTutorSessionRepository(engine)
    return TutorRuntime(engine=engine, service=service, sessions=sessions)
