from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

import pytest
from pydantic import SecretStr

from app.embeddings.errors import EmbeddingConfigurationError, QuotaReservationConflictError
from app.embeddings.models import EmbeddingVector, QuotaLimits, QuotaPolicy
from app.embeddings.persistent_pipeline import PersistentEmbeddingPipeline
from app.embeddings.postgres_quota import quota_policy_fingerprint, _quota_windows
from app.embeddings.provider import ProviderEmbedding
from app.embeddings.quota import InMemoryQuotaLedger, QuotaReservation
from app.ingestion.models import PreparedChunk, PreparedIngestion


def make_policy(now: datetime | None = None) -> QuotaPolicy:
    moment = now or datetime.now(timezone.utc)
    return QuotaPolicy(
        limits=QuotaLimits(rpm=10, tpm=10_000, rpd=10),
        verified_at=moment.replace(microsecond=0),
        valid_until=moment.replace(microsecond=0) + timedelta(hours=1),
        source_label="synthetic test policy",
        quota_scope_key="synthetic-persistent-test-scope",
    )


def make_prepared(chunk_count: int = 2) -> PreparedIngestion:
    from uuid import uuid4

    chunks = tuple(
        PreparedChunk(
            chunk_index=index,
            content=f"Synthetic content chunk {index} with harmless facts.",
            source_page_number=index + 1,
            source_timestamp_seconds=None,
        )
        for index in range(chunk_count)
    )
    return PreparedIngestion(
        job_id="aiingest_" + "a" * 48,
        source_hash="b" * 64,
        tenant_id=uuid4(),
        course_id=uuid4(),
        module_id=uuid4(),
        lecture_id=uuid4(),
        source_type="synthetic_document",
        classification="synthetic",
        source_title="Synthetic fixture",
        mime_type="text/plain",
        source_reference=None,
        segments_extracted=chunk_count,
        characters_extracted=sum(len(item.content) for item in chunks),
        chunks=chunks,
    )


class DurableFakeLedger:
    test_only = False

    def __init__(self) -> None:
        self.keys: list[str] = []
        self.settlements: list[int | None] = []

    async def reserve(self, policy, estimated_input_tokens, *, now=None, idempotency_key=None):
        assert policy.is_current(datetime.now(timezone.utc))
        assert idempotency_key
        if idempotency_key in self.keys:
            raise QuotaReservationConflictError()
        self.keys.append(idempotency_key)
        moment = now or datetime.now(timezone.utc)
        return QuotaReservation(
            reservation_id=str(len(self.keys)),
            model_id=policy.model_id,
            minute_key=moment.replace(second=0, microsecond=0),
            day_key=moment.date(),
            estimated_input_tokens=estimated_input_tokens,
            warning_metrics=(),
            idempotency_key=idempotency_key,
        )

    async def settle(self, reservation, actual_input_tokens):
        self.settlements.append(actual_input_tokens)


class FakeProvider:
    def __init__(self, *, fail: bool = False) -> None:
        self.calls: list[str] = []
        self.fail = fail

    async def embed_text(self, text: str):
        self.calls.append(text)
        if self.fail:
            raise TimeoutError("synthetic timeout")
        return ProviderEmbedding(
            embedding=EmbeddingVector(values=[0.125] * 1536, prompt_token_count=17)
        )


class FakeVectorRepository:
    def __init__(self) -> None:
        self.existing: set[int] = set()
        self.persisted: list[tuple[int, str, str]] = []

    async def has_embedded_chunk(self, prepared, chunk_index, *, model_id):
        return chunk_index in self.existing

    async def persist_chunk_and_settle(self, prepared, chunk, reservation, *, model_id):
        self.persisted.append((chunk.chunk_index, reservation.idempotency_key or "", model_id))
        self.existing.add(chunk.chunk_index)


def test_persistent_pipeline_requires_a_durable_ledger() -> None:
    with pytest.raises(EmbeddingConfigurationError):
        PersistentEmbeddingPipeline(
            FakeProvider(), InMemoryQuotaLedger(), FakeVectorRepository(), make_policy()
        )


def test_persistent_pipeline_uses_stable_reservation_keys_and_idempotent_vector_writes() -> None:
    async def run() -> None:
        prepared = make_prepared()
        ledger = DurableFakeLedger()
        provider = FakeProvider()
        repository = FakeVectorRepository()
        pipeline = PersistentEmbeddingPipeline(provider, ledger, repository, make_policy())

        first = await pipeline.embed_and_persist(prepared)
        assert first.total_chunks == 2
        assert first.persisted_chunks == 2
        assert first.skipped_chunks == 0
        assert len(provider.calls) == 2

        second = await pipeline.embed_and_persist(prepared)
        assert second.persisted_chunks == 0
        assert second.skipped_chunks == 2
        assert len(provider.calls) == 2
        assert len(ledger.keys) == 2
        assert len(repository.persisted) == 2
        assert all(key.startswith(prepared.job_id) for key in ledger.keys)

    asyncio.run(run())


def test_persistent_pipeline_settles_unknown_provider_outcome_conservatively() -> None:
    async def run() -> None:
        ledger = DurableFakeLedger()
        pipeline = PersistentEmbeddingPipeline(
            FakeProvider(fail=True), ledger, FakeVectorRepository(), make_policy()
        )
        with pytest.raises(TimeoutError):
            await pipeline.embed_and_persist(make_prepared(chunk_count=1))
        assert ledger.settlements == [None]

    asyncio.run(run())


def test_quota_policy_fingerprint_is_scope_and_limit_specific() -> None:
    policy = make_policy()
    assert quota_policy_fingerprint(policy) != quota_policy_fingerprint(
        policy.model_copy(update={"quota_scope_key": "different-project"})
    )
    assert quota_policy_fingerprint(policy) != quota_policy_fingerprint(
        policy.model_copy(update={"limits": QuotaLimits(rpm=11, tpm=10_000, rpd=10)})
    )


def test_pacific_rpd_window_tracks_dst_length() -> None:
    from zoneinfo import ZoneInfo
    from datetime import date

    zone = ZoneInfo("America/Los_Angeles")
    spring_day = datetime(2026, 3, 8, 12, tzinfo=zone)
    fall_day = datetime(2026, 11, 1, 12, tzinfo=zone)
    policy = make_policy(spring_day.astimezone(timezone.utc))
    spring = _quota_windows(policy, spring_day.astimezone(timezone.utc))["rpd"]
    fall = _quota_windows(policy, fall_day.astimezone(timezone.utc))["rpd"]
    assert (spring[1] - spring[0]).total_seconds() == 23 * 3600
    assert (fall[1] - fall[0]).total_seconds() == 25 * 3600


def test_quota_bucket_locks_use_one_global_order() -> None:
    from app.embeddings.postgres_quota import _lock_quota_buckets

    class MappingResult:
        def __init__(self, row):
            self._row = row

        def mappings(self):
            return self

        def one_or_none(self):
            return self._row

    class FakeConnection:
        def __init__(self):
            self.locked = []

        async def execute(self, statement):
            bound_values = statement.compile().params.values()
            bucket_id = next(value for value in bound_values if value in bucket_ids.values())
            metric = next(name for name, value in bucket_ids.items() if value == bucket_id)
            self.locked.append(metric)
            return MappingResult({"id": bucket_id, "metric": metric})

    async def run() -> None:
        connection = FakeConnection()
        buckets = await _lock_quota_buckets(connection, bucket_ids)
        assert connection.locked == ["rpm", "rpd", "tpm"]
        assert set(buckets) == {"rpm", "rpd", "tpm"}

    from uuid import uuid4
    bucket_ids = {metric: uuid4() for metric in ("rpm", "rpd", "tpm")}
    asyncio.run(run())


def test_persistent_pipeline_rejects_private_source_classification() -> None:
    from app.ingestion.models import SourceProvenance
    from uuid import uuid4

    with pytest.raises(ValueError):
        SourceProvenance(
            tenant_id=uuid4(), course_id=uuid4(), module_id=uuid4(), lecture_id=uuid4(),
            source_type="synthetic_document", classification="public",
            source_title="Misclassified fixture",
        )


def test_postgres_quota_ledger_maps_database_errors_to_safe_failure() -> None:
    from sqlalchemy.exc import OperationalError
    from app.embeddings.errors import QuotaLedgerUnavailableError
    from app.embeddings.postgres_quota import PostgresQuotaLedger

    class FailedContext:
        async def __aenter__(self):
            raise OperationalError("SELECT 1", {}, RuntimeError("private database detail"))

        async def __aexit__(self, exc_type, exc, tb):
            return False

    class FailedEngine:
        def begin(self):
            return FailedContext()

    async def run() -> None:
        policy = make_policy()
        ledger = PostgresQuotaLedger(FailedEngine())  # type: ignore[arg-type]
        with pytest.raises(QuotaLedgerUnavailableError) as exc:
            await ledger.reserve(policy, 5, idempotency_key="synthetic-database-error-key")
        assert "private database detail" not in str(exc.value)

    asyncio.run(run())


def test_production_embedding_runtime_stays_disabled_by_default() -> None:
    from app.core.config import Settings
    from app.embeddings.errors import EmbeddingDisabledError
    from app.embeddings.runtime import create_persistent_embedding_runtime

    with pytest.raises(EmbeddingDisabledError):
        create_persistent_embedding_runtime(Settings(app_env="test"))
