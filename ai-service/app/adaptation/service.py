from __future__ import annotations

from app.adaptation.repository import PostgresAdaptationRepository
from app.contracts.common import InternalRequestContext


class AdaptationService:
    """Authorized learner mastery and supplemental embedding recommendations."""

    def __init__(self, repository: PostgresAdaptationRepository) -> None:
        self._repository = repository

    async def get_module_mastery(self, context: InternalRequestContext):
        return await self._repository.get_module_mastery(context)

    async def get_embedding_recommendations(
        self,
        context: InternalRequestContext,
        *,
        top_k: int = 3,
    ):
        return await self._repository.get_embedding_recommendations(context, top_k=top_k)
