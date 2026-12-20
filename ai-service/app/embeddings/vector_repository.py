from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.exc import SQLAlchemyError

from app.db.schema import document_chunks, provider_quota_buckets, provider_quota_reservations
from app.embeddings.errors import QuotaPolicyUnavailableError, VectorPersistenceError
from app.embeddings.models import EmbeddedChunk
from app.embeddings.postgres_quota import _lock_quota_buckets
from app.embeddings.quota import QuotaReservation
from app.ingestion.models import PreparedIngestion


class PostgresVectorRepository:
    """Idempotent tenant/course-scoped vector persistence via the Drizzle schema."""

    def __init__(self, engine: AsyncEngine) -> None:
        self._engine = engine

    async def has_embedded_chunk(
        self,
        prepared: PreparedIngestion,
        chunk_index: int,
        *,
        model_id: str,
    ) -> bool:
        statement = select(document_chunks.c.id).where(
            document_chunks.c.tenant_id == prepared.tenant_id,
            document_chunks.c.course_id == prepared.course_id,
            document_chunks.c.lecture_id == prepared.lecture_id,
            document_chunks.c.source_hash == prepared.source_hash,
            document_chunks.c.chunk_index == chunk_index,
            document_chunks.c.embedding_model == model_id,
            document_chunks.c.embedding.is_not(None),
        ).limit(1)
        try:
            async with self._engine.connect() as connection:
                result = await connection.execute(statement)
                return result.first() is not None
        except SQLAlchemyError as exc:
            raise VectorPersistenceError() from exc

    async def persist_chunk_and_settle(
        self,
        prepared: PreparedIngestion,
        chunk: EmbeddedChunk,
        reservation: QuotaReservation,
        *,
        model_id: str,
    ) -> None:
        """Commit vector upsert and quota settlement in one DB transaction.

        If persistence fails, the transaction rolls back and the quota stays
        reserved (fail-closed). A provider response is never repeated blindly.
        """
        try:
            reservation_id = uuid.UUID(reservation.reservation_id)
            moment = datetime.now(timezone.utc)
            async with self._engine.begin() as connection:
                reservation_result = await connection.execute(
                    select(provider_quota_reservations)
                    .where(provider_quota_reservations.c.id == reservation_id)
                    .with_for_update()
                )
                reservation_row = reservation_result.mappings().one_or_none()
                expected_idempotency_key = (
                    f"{prepared.job_id}:{prepared.source_hash}:{chunk.chunk_index}:{model_id}"
                )
                if (
                    reservation_row is None
                    or reservation_row["status"] != "reserved"
                    or reservation_row["idempotency_key"] != expected_idempotency_key
                    or reservation_row["provider"] != "gemini"
                    or reservation_row["model_id"] != model_id
                ):
                    raise QuotaPolicyUnavailableError()

                insert_statement = pg_insert(document_chunks).values(
                    id=uuid.uuid4(),
                    tenant_id=prepared.tenant_id,
                    course_id=prepared.course_id,
                    module_id=prepared.module_id,
                    lecture_id=prepared.lecture_id,
                    source_type=prepared.source_type,
                    source_hash=prepared.source_hash,
                    chunk_index=chunk.chunk_index,
                    content=chunk.content,
                    source_timestamp_seconds=chunk.source_timestamp_seconds,
                    source_page_number=chunk.source_page_number,
                    source_metadata=prepared.source_metadata,
                    embedding=chunk.embedding.values,
                    embedding_model=model_id,
                    embedded_at=moment,
                    created_at=moment,
                    updated_at=moment,
                )
                upsert = insert_statement.on_conflict_do_update(
                    index_elements=[
                        document_chunks.c.tenant_id,
                        document_chunks.c.course_id,
                        document_chunks.c.lecture_id,
                        document_chunks.c.source_hash,
                        document_chunks.c.chunk_index,
                    ],
                    set_={
                        "source_type": insert_statement.excluded.source_type,
                        "module_id": insert_statement.excluded.module_id,
                        "content": insert_statement.excluded.content,
                        "source_timestamp_seconds": insert_statement.excluded.source_timestamp_seconds,
                        "source_page_number": insert_statement.excluded.source_page_number,
                        "source_metadata": insert_statement.excluded.source_metadata,
                        "embedding": insert_statement.excluded.embedding,
                        "embedding_model": insert_statement.excluded.embedding_model,
                        "embedded_at": insert_statement.excluded.embedded_at,
                        "updated_at": insert_statement.excluded.updated_at,
                    },
                )
                await connection.execute(upsert)

                bucket_ids = {
                    "rpm": reservation_row["rpm_bucket_id"],
                    "tpm": reservation_row["tpm_bucket_id"],
                    "rpd": reservation_row["rpd_bucket_id"],
                }
                buckets = await _lock_quota_buckets(connection, bucket_ids)
                if set(buckets) != {"rpm", "tpm", "rpd"}:
                    raise QuotaPolicyUnavailableError()
                for metric, bucket in buckets.items():
                    if (
                        bucket["id"] != bucket_ids[metric]
                        or bucket["provider"] != reservation_row["provider"]
                        or bucket["model_id"] != reservation_row["model_id"]
                        or bucket["scope_key"] != reservation_row["scope_key"]
                    ):
                        raise QuotaPolicyUnavailableError()

                actual_tokens = chunk.embedding.prompt_token_count
                charged_tokens = (
                    int(reservation_row["estimated_input_tokens"])
                    if actual_tokens is None else actual_tokens
                )
                for metric, reserved_units, used_units in (
                    ("rpm", 1, 1),
                    ("tpm", int(reservation_row["estimated_input_tokens"]), charged_tokens),
                    ("rpd", 1, 1),
                ):
                    if int(buckets[metric]["reserved_units"]) < reserved_units:
                        raise QuotaPolicyUnavailableError()
                    await connection.execute(
                        update(provider_quota_buckets)
                        .where(provider_quota_buckets.c.id == bucket_ids[metric])
                        .values(
                            reserved_units=provider_quota_buckets.c.reserved_units - reserved_units,
                            used_units=provider_quota_buckets.c.used_units + used_units,
                            updated_at=moment,
                        )
                    )
                await connection.execute(
                    update(provider_quota_reservations)
                    .where(provider_quota_reservations.c.id == reservation_id)
                    .values(
                        actual_input_tokens=actual_tokens,
                        status="unknown" if actual_tokens is None else "settled",
                        settled_at=moment,
                    )
                )
        except (QuotaPolicyUnavailableError, VectorPersistenceError):
            raise
        except SQLAlchemyError as exc:
            raise VectorPersistenceError() from exc
