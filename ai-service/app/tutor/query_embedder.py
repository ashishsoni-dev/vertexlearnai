from __future__ import annotations

import logging
import uuid

from app.embeddings.errors import QuotaExceededError, QuotaLedgerUnavailableError, QuotaPolicyUnavailableError
from app.embeddings.models import EmbeddingVector, QuotaPolicy
from app.embeddings.postgres_quota import PostgresQuotaLedger
from app.embeddings.provider import GeminiEmbeddingProvider

_quota_logger = logging.getLogger("vertexlearn.ai.quota")


class QuotaAwareQueryEmbedder:
    """Embed a learner query under its own verified embedding quota snapshot."""

    def __init__(
        self,
        provider: GeminiEmbeddingProvider,
        ledger: PostgresQuotaLedger,
        policy: QuotaPolicy,
    ) -> None:
        self._provider = provider
        self._ledger = ledger
        self._policy = policy

    async def embed_query(self, query: str) -> EmbeddingVector:
        prompt = f"task: retrieval_query | query: {query.strip()}"
        estimate = max(1, len(prompt.encode("utf-8")) * 2)
        reservation = await self._ledger.reserve(
            self._policy,
            estimate,
            idempotency_key=f"tutor-query:{uuid.uuid4().hex}",
        )
        if reservation.warning_metrics:
            _quota_logger.warning(
                "Gemini embedding quota reached warning threshold",
                extra={
                    "event": "provider_quota_warning",
                    "provider": self._policy.provider,
                    "model": self._policy.model_id,
                    "metrics": list(reservation.warning_metrics),
                },
            )
        try:
            result = await self._provider.embed_text(prompt)
        except Exception:
            await self._ledger.settle(reservation, None)
            raise
        await self._ledger.settle(reservation, result.embedding.prompt_token_count)
        return result.embedding
