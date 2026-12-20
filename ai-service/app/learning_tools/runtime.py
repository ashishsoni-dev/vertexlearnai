from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings, build_gemini_tutor_quota_policy
from app.db.engine import create_ai_database_engine_from_settings
from app.embeddings.postgres_quota import PostgresQuotaLedger
from app.learning_tools.errors import LearningToolsConfigurationError, LearningToolsDisabledError
from app.learning_tools.provider import QuotaAwareLearningToolsGenerator
from app.learning_tools.repository import PostgresLearningToolsRepository
from app.learning_tools.service import LearningToolsService
from app.tutor.provider import GeminiTutorProvider


@dataclass(frozen=True, slots=True)
class LearningToolsRuntime:
    engine: AsyncEngine
    service: LearningToolsService

    async def close(self) -> None:
        await self.engine.dispose()


def create_learning_tools_runtime(settings: Settings) -> LearningToolsRuntime:
    """Create provider access only after Free-tier, privacy, and quota gates pass."""
    if not settings.gemini_learning_tools_enabled:
        raise LearningToolsDisabledError()
    if not settings.gemini_enabled or settings.gemini_api_key is None:
        raise LearningToolsConfigurationError()
    if not settings.gemini_api_audience_18_plus_confirmed or not settings.gemini_tutor_data_boundary_confirmed:
        raise LearningToolsConfigurationError()
    if settings.database_url is None:
        raise LearningToolsConfigurationError()
    policy = build_gemini_tutor_quota_policy(settings)
    if policy is None:
        raise LearningToolsConfigurationError()

    engine = create_ai_database_engine_from_settings(settings)
    ledger = PostgresQuotaLedger(engine)
    provider = GeminiTutorProvider(
        settings.gemini_api_key,
        settings.gemini_tutor_model,
        timeout_seconds=settings.gemini_request_timeout_seconds,
    )
    generator = QuotaAwareLearningToolsGenerator(provider, ledger, policy)
    repository = PostgresLearningToolsRepository(engine)
    return LearningToolsRuntime(
        engine=engine,
        service=LearningToolsService(repository, generator),
    )
