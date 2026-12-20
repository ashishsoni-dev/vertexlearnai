from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncEngine

from app.adaptation.repository import PostgresAdaptationRepository
from app.adaptation.service import AdaptationService
from app.db.engine import create_ai_database_engine_from_settings


@dataclass(frozen=True, slots=True)
class AdaptationRuntime:
    engine: AsyncEngine
    service: AdaptationService

    async def close(self) -> None:
        await self.engine.dispose()


def create_adaptation_runtime(settings) -> AdaptationRuntime:
    """Create read-only adaptation access; no provider or migration is involved."""
    if settings.database_url is None:
        raise ValueError("AI_DATABASE_URL is required for mastery and recommendations")
    engine = create_ai_database_engine_from_settings(settings)
    return AdaptationRuntime(
        engine=engine,
        service=AdaptationService(PostgresAdaptationRepository(engine)),
    )
