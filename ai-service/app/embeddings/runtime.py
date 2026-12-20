from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings
from app.db.engine import create_ai_database_engine_from_settings
from app.embeddings.errors import EmbeddingDisabledError
from app.embeddings.persistent_pipeline import PersistentEmbeddingPipeline
from app.embeddings.postgres_quota import PostgresQuotaLedger
from app.embeddings.provider import create_gemini_embedding_provider
from app.embeddings.quota_factory import require_current_quota_policy
from app.embeddings.vector_repository import PostgresVectorRepository


@dataclass(frozen=True, slots=True)
class PersistentEmbeddingRuntime:
    """Production composition: PostgreSQL quota ledger + pgvector repository."""

    engine: AsyncEngine
    pipeline: PersistentEmbeddingPipeline

    async def close(self) -> None:
        await self.engine.dispose()


def create_persistent_embedding_runtime(settings: Settings) -> PersistentEmbeddingRuntime:
    """Build the production-only embedding path after every fail-closed gate.

    This factory does not make a provider call or connect eagerly. The caller
    must keep AI_GEMINI_ENABLED=false until privacy, age eligibility, billing,
    current model availability, and the dashboard quota snapshot are approved.
    """
    if not settings.gemini_enabled:
        raise EmbeddingDisabledError()

    policy = require_current_quota_policy(settings)
    provider = create_gemini_embedding_provider(settings)
    engine = create_ai_database_engine_from_settings(settings)
    ledger = PostgresQuotaLedger(engine)
    repository = PostgresVectorRepository(engine)
    pipeline = PersistentEmbeddingPipeline(provider, ledger, repository, policy)
    return PersistentEmbeddingRuntime(engine=engine, pipeline=pipeline)
