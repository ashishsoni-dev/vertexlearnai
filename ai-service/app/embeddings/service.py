from __future__ import annotations

import logging
from typing import Protocol

from app.embeddings.errors import (
    EmbeddingConfigurationError,
    EmbeddingInputError,
    QuotaPolicyUnavailableError,
)
from app.embeddings.models import EmbeddedChunk, EmbeddedIngestion, QuotaPolicy
from app.embeddings.provider import ProviderEmbedding, format_document_for_embedding
from app.embeddings.quota import QuotaLedger
from app.ingestion.models import PreparedIngestion

_quota_logger = logging.getLogger("vertexlearn.ai.quota")


class EmbeddingProvider(Protocol):
    async def embed_text(self, text: str) -> ProviderEmbedding: ...


class EmbeddingService:
    """Quota-gated embedding preparation. Database vector writes are P3-5b."""

    def __init__(
        self,
        provider: EmbeddingProvider,
        quota_ledger: QuotaLedger,
        quota_policy: QuotaPolicy | None,
        *,
        allow_test_ledger: bool = False,
    ) -> None:
        if quota_policy is None:
            raise QuotaPolicyUnavailableError()
        if getattr(quota_ledger, "test_only", False) and not allow_test_ledger:
            raise EmbeddingConfigurationError()
        self._provider = provider
        self._quota_ledger = quota_ledger
        self._quota_policy = quota_policy

    async def embed_prepared_ingestion(self, prepared: PreparedIngestion) -> EmbeddedIngestion:
        if not prepared.chunks:
            raise EmbeddingInputError()
        if prepared.classification not in {"synthetic", "public", "licensed"}:
            raise EmbeddingInputError()

        embedded_chunks: list[EmbeddedChunk] = []
        for chunk in prepared.chunks:
            prompt = format_document_for_embedding(prepared.source_title, chunk.content)
            # Use a deliberately padded byte-based pre-call estimate. This is a
            # safety heuristic rather than a tokenizer; provider token metadata
            # reconciles it after success. Unknown outcomes retain the estimate.
            estimate = max(1, len(prompt.encode("utf-8")) * 2)
            reservation = await self._quota_ledger.reserve(self._quota_policy, estimate)
            if reservation.warning_metrics:
                _quota_logger.warning(
                    "Gemini embedding quota reached warning threshold",
                    extra={
                        "event": "provider_quota_warning",
                        "provider": "gemini",
                        "model": self._quota_policy.model_id,
                        "metrics": list(reservation.warning_metrics),
                    },
                )
            try:
                provider_result = await self._provider.embed_text(prompt)
            except Exception:
                # Unknown provider outcome is conservatively charged at the
                # reserved estimate; do not retry or release quota blindly.
                await self._quota_ledger.settle(reservation, None)
                raise

            embedding = provider_result.embedding
            await self._quota_ledger.settle(reservation, embedding.prompt_token_count)
            embedded_chunks.append(
                EmbeddedChunk(
                    chunk_index=chunk.chunk_index,
                    content=chunk.content,
                    source_page_number=chunk.source_page_number,
                    source_timestamp_seconds=chunk.source_timestamp_seconds,
                    embedding=embedding,
                )
            )

        return EmbeddedIngestion(
            job_id=prepared.job_id,
            source_hash=prepared.source_hash,
            tenant_id=str(prepared.tenant_id),
            course_id=str(prepared.course_id),
            module_id=str(prepared.module_id),
            lecture_id=str(prepared.lecture_id),
            chunks=tuple(embedded_chunks),
        )
