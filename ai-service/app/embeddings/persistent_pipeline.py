from __future__ import annotations

import logging
from typing import Protocol

from pydantic import BaseModel, ConfigDict, Field

from app.embeddings.errors import (
    EmbeddingConfigurationError,
    EmbeddingInputError,
    QuotaPolicyUnavailableError,
)
from app.embeddings.models import EmbeddedChunk, QuotaPolicy
from app.embeddings.provider import ProviderEmbedding, format_document_for_embedding
from app.embeddings.quota import QuotaLedger
from app.embeddings.vector_repository import PostgresVectorRepository
from app.ingestion.models import PreparedIngestion

_logger = logging.getLogger("vertexlearn.ai.quota")


class PersistentEmbeddingProvider(Protocol):
    async def embed_text(self, text: str) -> ProviderEmbedding: ...


class PersistedEmbeddingResult(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    job_id: str
    source_hash: str
    total_chunks: int = Field(ge=1)
    persisted_chunks: int = Field(ge=0)
    skipped_chunks: int = Field(ge=0)


class PersistentEmbeddingPipeline:
    """Durable quota-gated embedding pipeline; never uses the test-only ledger."""

    def __init__(
        self,
        provider: PersistentEmbeddingProvider,
        quota_ledger: QuotaLedger,
        vector_repository: PostgresVectorRepository,
        quota_policy: QuotaPolicy | None,
    ) -> None:
        if quota_policy is None:
            raise QuotaPolicyUnavailableError()
        if getattr(quota_ledger, "test_only", False):
            raise EmbeddingConfigurationError()
        self._provider = provider
        self._quota_ledger = quota_ledger
        self._vector_repository = vector_repository
        self._quota_policy = quota_policy

    async def embed_and_persist(self, prepared: PreparedIngestion) -> PersistedEmbeddingResult:
        if not prepared.chunks or prepared.classification not in {"synthetic", "public", "licensed"}:
            raise EmbeddingInputError()

        persisted = 0
        skipped = 0
        for chunk in prepared.chunks:
            already_embedded = await self._vector_repository.has_embedded_chunk(
                prepared, chunk.chunk_index, model_id=self._quota_policy.model_id
            )
            if already_embedded:
                skipped += 1
                continue

            prompt = format_document_for_embedding(prepared.source_title, chunk.content)
            # Conservative pre-call estimate; token usage returned by Gemini
            # reconciles TPM after a successful response. No tokenizer API call.
            estimate = max(1, len(prompt.encode("utf-8")) * 2)
            idempotency_key = (
                f"{prepared.job_id}:{prepared.source_hash}:{chunk.chunk_index}:"
                f"{self._quota_policy.model_id}"
            )
            reservation = await self._quota_ledger.reserve(
                self._quota_policy,
                estimate,
                idempotency_key=idempotency_key,
            )
            if reservation.warning_metrics:
                _logger.warning(
                    "Gemini embedding quota reached warning threshold",
                    extra={
                        "event": "provider_quota_warning",
                        "provider": self._quota_policy.provider,
                        "model": self._quota_policy.model_id,
                        "metrics": list(reservation.warning_metrics),
                    },
                )

            try:
                provider_result = await self._provider.embed_text(prompt)
            except Exception:
                # The provider may have received the request before a timeout.
                # Settle the reservation at its estimate and never release blindly.
                await self._quota_ledger.settle(reservation, None)
                raise

            embedded_chunk = EmbeddedChunk(
                chunk_index=chunk.chunk_index,
                content=chunk.content,
                source_page_number=chunk.source_page_number,
                source_timestamp_seconds=chunk.source_timestamp_seconds,
                embedding=provider_result.embedding,
            )
            await self._vector_repository.persist_chunk_and_settle(
                prepared,
                embedded_chunk,
                reservation,
                model_id=self._quota_policy.model_id,
            )
            persisted += 1

        return PersistedEmbeddingResult(
            job_id=prepared.job_id,
            source_hash=prepared.source_hash,
            total_chunks=len(prepared.chunks),
            persisted_chunks=persisted,
            skipped_chunks=skipped,
        )
