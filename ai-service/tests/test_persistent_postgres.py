from __future__ import annotations

import asyncio
import os
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.engine import make_url

from app.db.engine import create_ai_database_engine
from app.embeddings.errors import QuotaExceededError, QuotaReservationConflictError
from app.embeddings.models import EmbeddingVector, QuotaLimits, QuotaPolicy
from app.embeddings.persistent_pipeline import PersistentEmbeddingPipeline
from app.embeddings.postgres_quota import PostgresQuotaLedger
from app.embeddings.provider import ProviderEmbedding
from app.embeddings.vector_repository import PostgresVectorRepository
from app.ingestion.models import SourceProvenance
from app.ingestion.service import prepare_ingestion


class SyntheticProvider:
    def __init__(self) -> None:
        self.calls = 0

    async def embed_text(self, text_value: str) -> ProviderEmbedding:
        assert "synthetic" in text_value.lower()
        self.calls += 1
        return ProviderEmbedding(
            embedding=EmbeddingVector(values=[0.03125] * 1536, prompt_token_count=13)
        )


def test_postgres_quota_reservation_and_pgvector_upsert_are_atomic_and_idempotent() -> None:
    database_url = os.getenv("AI_TEST_DATABASE_URL")
    if not database_url:
        pytest.skip("Set AI_TEST_DATABASE_URL to the isolated localhost:5433 Phase 3 test database")

    parsed = make_url(database_url)
    if (
        parsed.drivername != "postgresql+asyncpg"
        or parsed.host not in {"127.0.0.1", "localhost"}
        or parsed.port != 5433
        or parsed.database != "vertexlearn_phase3_test"
    ):
        raise RuntimeError(
            "Safety stop: P3-5b integration tests only allow postgresql+asyncpg on "
            "127.0.0.1:5433/vertexlearn_phase3_test"
        )

    async def run() -> None:
        engine = create_ai_database_engine(database_url)
        tenant_id, user_id, course_id, module_id, lecture_id = [uuid4() for _ in range(5)]
        nonce = uuid4().hex
        main_scope = f"p3-5b-smoke-{nonce}"
        concurrency_scope = f"p3-5b-concurrency-{nonce}"
        now = datetime.now(timezone.utc)
        main_policy = QuotaPolicy(
            limits=QuotaLimits(rpm=10, tpm=10_000, rpd=10),
            verified_at=now - timedelta(minutes=1),
            valid_until=now + timedelta(hours=1),
            source_label="synthetic local PostgreSQL integration test",
            quota_scope_key=main_scope,
        )
        concurrency_policy = main_policy.model_copy(update={"quota_scope_key": concurrency_scope})
        ledger = PostgresQuotaLedger(engine)
        repository = PostgresVectorRepository(engine)
        provider = SyntheticProvider()
        try:
            async with engine.begin() as connection:
                await connection.execute(
                    text("INSERT INTO tenants (id, name, slug) VALUES (:id, :name, :slug)"),
                    {"id": tenant_id, "name": "P3 synthetic test tenant", "slug": f"p3-{nonce}"},
                )
                await connection.execute(
                    text("INSERT INTO users (id, tenant_id, full_name, email, password_hash) "
                         "VALUES (:id, :tenant_id, :name, :email, :password_hash)"),
                    {
                        "id": user_id, "tenant_id": tenant_id,
                        "name": "Synthetic Test User", "email": f"p3-{nonce}@example.invalid",
                        "password_hash": "synthetic-test-hash-not-a-real-credential",
                    },
                )
                await connection.execute(
                    text("INSERT INTO courses (id, tenant_id, instructor_id, title, status) "
                         "VALUES (:id, :tenant_id, :instructor_id, :title, 'approved')"),
                    {"id": course_id, "tenant_id": tenant_id, "instructor_id": user_id, "title": "Synthetic Test Course"},
                )
                await connection.execute(
                    text("INSERT INTO modules (id, tenant_id, course_id, title, order_index) "
                         "VALUES (:id, :tenant_id, :course_id, :title, 0)"),
                    {"id": module_id, "tenant_id": tenant_id, "course_id": course_id, "title": "Synthetic Test Module"},
                )
                await connection.execute(
                    text("INSERT INTO lectures (id, tenant_id, module_id, title, order_index) "
                         "VALUES (:id, :tenant_id, :module_id, :title, 0)"),
                    {"id": lecture_id, "tenant_id": tenant_id, "module_id": module_id, "title": "Synthetic Test Lecture"},
                )

            provenance = SourceProvenance(
                tenant_id=tenant_id,
                course_id=course_id,
                module_id=module_id,
                lecture_id=lecture_id,
                source_type="lecture_transcript",
                classification="synthetic",
                source_title="Synthetic lecture transcript fixture",
            )
            prepared = prepare_ingestion(
                b"Synthetic retrieval fixture. A process is a running program. This is public test text.",
                "synthetic-fixture.txt",
                provenance,
            )
            pipeline = PersistentEmbeddingPipeline(provider, ledger, repository, main_policy)

            first = await pipeline.embed_and_persist(prepared)
            assert first.persisted_chunks == len(prepared.chunks)
            assert first.skipped_chunks == 0
            assert provider.calls == len(prepared.chunks)

            second = await pipeline.embed_and_persist(prepared)
            assert second.persisted_chunks == 0
            assert second.skipped_chunks == len(prepared.chunks)
            assert provider.calls == len(prepared.chunks), "repeat ingestion must not call Gemini again"

            first_chunk_key = (
                f"{prepared.job_id}:{prepared.source_hash}:0:gemini-embedding-2"
            )
            with pytest.raises(QuotaReservationConflictError):
                await ledger.reserve(main_policy, 1, idempotency_key=first_chunk_key)

            async with engine.connect() as connection:
                vector_result = await connection.execute(
                    text("SELECT vector_dims(embedding) FROM document_chunks "
                         "WHERE tenant_id = :tenant AND course_id = :course AND lecture_id = :lecture "
                         "AND source_hash = :source_hash ORDER BY chunk_index"),
                    {"tenant": tenant_id, "course": course_id, "lecture": lecture_id, "source_hash": prepared.source_hash},
                )
                assert [row[0] for row in vector_result.fetchall()] == [1536] * len(prepared.chunks)

                usage_result = await connection.execute(
                    text("SELECT metric, used_units, reserved_units FROM provider_quota_buckets "
                         "WHERE scope_key = :scope ORDER BY metric"),
                    {"scope": main_scope},
                )
                usage = {row[0]: (row[1], row[2]) for row in usage_result.fetchall()}
                assert usage["rpm"] == (len(prepared.chunks), 0)
                assert usage["rpd"] == (len(prepared.chunks), 0)
                assert usage["tpm"][1] == 0
                assert usage["tpm"][0] == 13 * len(prepared.chunks)

            async def reserve_one(index: int):
                try:
                    return await ledger.reserve(
                        concurrency_policy,
                        1,
                        now=now,
                        idempotency_key=f"{concurrency_scope}:{index}",
                    )
                except QuotaExceededError:
                    return None

            reservations = await asyncio.gather(*(reserve_one(index) for index in range(12)))
            assert sum(item is not None for item in reservations) == 6

        finally:
            async with engine.begin() as connection:
                await connection.execute(
                    text("DELETE FROM provider_quota_reservations WHERE scope_key IN (:main, :concurrency)"),
                    {"main": main_scope, "concurrency": concurrency_scope},
                )
                await connection.execute(
                    text("DELETE FROM provider_quota_buckets WHERE scope_key IN (:main, :concurrency)"),
                    {"main": main_scope, "concurrency": concurrency_scope},
                )
                await connection.execute(
                    text("DELETE FROM document_chunks WHERE tenant_id = :tenant"),
                    {"tenant": tenant_id},
                )
                await connection.execute(text("DELETE FROM lectures WHERE id = :id"), {"id": lecture_id})
                await connection.execute(text("DELETE FROM modules WHERE id = :id"), {"id": module_id})
                await connection.execute(text("DELETE FROM courses WHERE id = :id"), {"id": course_id})
                await connection.execute(text("DELETE FROM users WHERE id = :id"), {"id": user_id})
                await connection.execute(text("DELETE FROM tenants WHERE id = :id"), {"id": tenant_id})
            await engine.dispose()

    asyncio.run(run())
