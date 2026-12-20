from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from app.embeddings.errors import (
    EmbeddingConfigurationError,
    EmbeddingDisabledError,
    EmbeddingProviderError,
    QuotaExceededError,
    QuotaPolicyUnavailableError,
    QuotaReservationConflictError,
)
from app.embeddings.models import EmbeddingVector, QuotaLimits, QuotaPolicy
from app.embeddings.provider import (
    GEMINI_EMBEDDING_URL,
    GeminiEmbeddingProvider,
    create_gemini_embedding_provider,
    format_document_for_embedding,
)
from app.embeddings.quota import InMemoryQuotaLedger
from app.embeddings.service import EmbeddingService
from app.core.config import Settings
from app.ingestion.models import PreparedChunk, PreparedIngestion


def make_policy(
    *,
    limits: QuotaLimits | None = None,
    now: datetime | None = None,
    valid_minutes: int = 60,
) -> QuotaPolicy:
    moment = now or datetime.now(timezone.utc)
    return QuotaPolicy(
        model_id="gemini-embedding-2",
        limits=limits or QuotaLimits(rpm=100, tpm=30_000, rpd=1_000),
        verified_at=moment - timedelta(minutes=1),
        valid_until=moment + timedelta(minutes=valid_minutes),
        source_label="synthetic test policy",
    )


def make_prepared(*, chunk_count: int = 1) -> PreparedIngestion:
    chunks = tuple(
        PreparedChunk(
            chunk_index=index,
            content=f"Synthetic chunk {index} explains a safe educational concept.",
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
        characters_extracted=sum(len(chunk.content) for chunk in chunks),
        chunks=chunks,
    )


def make_values(value: float = 0.25) -> list[float]:
    return [value] * 1536


def test_settings_keep_gemini_disabled_by_default() -> None:
    settings = Settings(app_env="test")
    assert settings.gemini_enabled is False
    assert settings.gemini_embedding_model == "gemini-embedding-2"
    assert settings.gemini_embedding_dimensions == 1536


def test_provider_factory_respects_disabled_by_default_switch() -> None:
    with pytest.raises(EmbeddingDisabledError):
        create_gemini_embedding_provider(Settings(app_env="test"))


def test_gemini_enabled_requires_api_key() -> None:
    with pytest.raises(ValidationError):
        Settings(app_env="test", gemini_enabled=True)


def test_embedding_vector_rejects_wrong_dimensions_and_non_finite_values() -> None:
    with pytest.raises(ValidationError):
        EmbeddingVector(values=[0.1] * 1535)
    bad = make_values()
    bad[12] = float("nan")
    with pytest.raises(ValidationError):
        EmbeddingVector(values=bad)


def test_provider_factory_builds_only_after_explicit_enablement() -> None:
    now = datetime.now(timezone.utc)
    settings = Settings(
        app_env="test",
        gemini_enabled=True,
        gemini_api_key=SecretStr("synthetic-api-key"),
        database_url=SecretStr("postgresql+asyncpg://synthetic:synthetic@127.0.0.1:5433/synthetic"),
        gemini_quota_scope_key="synthetic-project-scope",
        gemini_embedding_rpm=100,
        gemini_embedding_tpm=30_000,
        gemini_embedding_rpd=1_000,
        gemini_quota_verified_at=now - timedelta(minutes=1),
        gemini_quota_valid_until=now + timedelta(hours=1),
        gemini_quota_source_label="synthetic dashboard policy fixture",
    )
    provider = create_gemini_embedding_provider(settings)
    assert isinstance(provider, GeminiEmbeddingProvider)


def test_document_embedding_prefix_matches_google_retrieval_format() -> None:
    assert format_document_for_embedding("Operating Systems", "A process is a running program.") == (
        "title: Operating Systems | text: A process is a running program."
    )
    assert format_document_for_embedding("  ", "text") == "title: none | text: text"


def test_provider_sends_1536_dimension_request_without_logging_key() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["api_key"] = request.headers.get("x-goog-api-key")
        seen["body"] = request.read().decode("utf-8")
        return httpx.Response(
            200,
            json={
                "embedding": {"values": make_values()},
                "usageMetadata": {"promptTokenCount": 17},
            },
        )

    async def run() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = GeminiEmbeddingProvider(SecretStr("synthetic-api-key"), http_client=client)
            result = await provider.embed_text("title: Synthetic | text: harmless fixture")
        assert len(result.embedding.values) == 1536
        assert result.embedding.prompt_token_count == 17

    asyncio.run(run())
    assert seen["url"] == GEMINI_EMBEDDING_URL
    assert seen["api_key"] == "synthetic-api-key"
    assert '"output_dimensionality":1536' in str(seen["body"]).replace(" ", "")
    assert "harmless fixture" in str(seen["body"])


def test_provider_maps_rate_limit_without_exposing_response_body() -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(429, text="private provider response body")

    async def run() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = GeminiEmbeddingProvider("synthetic-api-key", http_client=client)
            with pytest.raises(EmbeddingProviderError) as exc:
                await provider.embed_text("synthetic text")
        assert exc.value.code == "PROVIDER_RATE_LIMITED"
        assert "private provider response body" not in str(exc.value)

    asyncio.run(run())


def test_provider_rejects_invalid_vector_response() -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"embedding": {"values": [0.1, 0.2]}})

    async def run() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = GeminiEmbeddingProvider("synthetic-api-key", http_client=client)
            with pytest.raises(EmbeddingProviderError) as exc:
                await provider.embed_text("synthetic text")
        assert exc.value.code == "PROVIDER_RESPONSE_INVALID"

    asyncio.run(run())


def test_quota_policy_requires_timezone_aware_and_current_verification() -> None:
    now = datetime.now(timezone.utc)
    stale = QuotaPolicy(
        limits=QuotaLimits(rpm=100, tpm=30_000, rpd=1_000),
        verified_at=now - timedelta(hours=2),
        valid_until=now - timedelta(hours=1),
        source_label="expired synthetic policy",
    )
    ledger = InMemoryQuotaLedger()

    async def run() -> None:
        with pytest.raises(QuotaPolicyUnavailableError):
            await ledger.reserve(stale, 100, now=now)

    asyncio.run(run())
    with pytest.raises(ValidationError):
        QuotaPolicy(
            limits=QuotaLimits(rpm=1, tpm=1, rpd=1),
            verified_at=datetime.now(),
            valid_until=datetime.now() + timedelta(hours=1),
            source_label="bad timezone fixture",
        )


def test_quota_warning_occurs_at_fifty_percent() -> None:
    now = datetime.now(timezone.utc)
    policy = make_policy(limits=QuotaLimits(rpm=10, tpm=100, rpd=10), now=now)
    ledger = InMemoryQuotaLedger()

    async def run() -> None:
        reservations = [await ledger.reserve(policy, 1, now=now) for _ in range(5)]
        assert reservations[-1].warning_metrics == ("rpm", "rpd")

    asyncio.run(run())


def test_quota_hard_stop_blocks_projected_usage_over_sixty_percent() -> None:
    now = datetime.now(timezone.utc)
    policy = make_policy(limits=QuotaLimits(rpm=10, tpm=100, rpd=10), now=now)
    ledger = InMemoryQuotaLedger()

    async def run() -> None:
        for _ in range(6):
            await ledger.reserve(policy, 1, now=now)
        with pytest.raises(QuotaExceededError) as exc:
            await ledger.reserve(policy, 1, now=now)
        assert exc.value.metric in {"rpm", "rpd"}

    asyncio.run(run())


def test_tpm_hard_stop_is_independent_of_request_limits() -> None:
    now = datetime.now(timezone.utc)
    policy = make_policy(limits=QuotaLimits(rpm=100, tpm=100, rpd=1_000), now=now)
    ledger = InMemoryQuotaLedger()

    async def run() -> None:
        await ledger.reserve(policy, 60, now=now)
        with pytest.raises(QuotaExceededError) as exc:
            await ledger.reserve(policy, 1, now=now)
        assert exc.value.metric == "tpm"

    asyncio.run(run())


def test_quota_reservations_are_atomic_under_concurrency() -> None:
    now = datetime.now(timezone.utc)
    policy = make_policy(limits=QuotaLimits(rpm=10, tpm=10_000, rpd=10), now=now)
    ledger = InMemoryQuotaLedger()

    async def reserve_one():
        try:
            return await ledger.reserve(policy, 1, now=now)
        except QuotaExceededError:
            return None

    async def run() -> None:
        results = await asyncio.gather(*(reserve_one() for _ in range(12)))
        assert sum(result is not None for result in results) == 6
        snapshot = await ledger.snapshot(policy, now=now)
        assert snapshot["rpm"] == 6 and snapshot["rpd"] == 6

    asyncio.run(run())


def test_daily_quota_window_resets_at_midnight_pacific() -> None:
    # 2026-12-02 07:59 UTC is 2026-12-01 23:59 in Los Angeles.
    before_reset = datetime(2026, 12, 2, 7, 59, tzinfo=timezone.utc)
    after_reset = datetime(2026, 12, 2, 8, 1, tzinfo=timezone.utc)
    policy = QuotaPolicy(
        limits=QuotaLimits(rpm=100, tpm=30_000, rpd=10),
        verified_at=before_reset - timedelta(hours=1),
        valid_until=after_reset + timedelta(hours=1),
        source_label="synthetic reset-window fixture",
    )
    ledger = InMemoryQuotaLedger()

    async def run() -> None:
        await ledger.reserve(policy, 10, now=before_reset)
        assert (await ledger.snapshot(policy, now=before_reset))["rpd"] == 1
        assert (await ledger.snapshot(policy, now=after_reset))["rpd"] == 0
        await ledger.reserve(policy, 10, now=after_reset)
        assert (await ledger.snapshot(policy, now=after_reset))["rpd"] == 1

    asyncio.run(run())


def test_settlement_reconciles_reserved_tokens_to_provider_usage() -> None:
    now = datetime.now(timezone.utc)
    policy = make_policy(now=now)
    ledger = InMemoryQuotaLedger()

    async def run() -> None:
        reservation = await ledger.reserve(policy, 100, now=now)
        await ledger.settle(reservation, 23)
        await ledger.settle(reservation, 23)  # idempotent second settlement
        snapshot = await ledger.snapshot(policy, now=now)
        assert snapshot["tpm"] == 23
        assert snapshot["rpm"] == 1 and snapshot["rpd"] == 1

    asyncio.run(run())


class FakeProvider:
    def __init__(self) -> None:
        self.inputs: list[str] = []

    async def embed_text(self, text: str):
        self.inputs.append(text)
        class Result:
            embedding = EmbeddingVector(values=make_values(), prompt_token_count=11)
        return Result()


def test_embedding_service_rejects_test_ledger_without_explicit_test_override() -> None:
    now = datetime.now(timezone.utc)
    with pytest.raises(EmbeddingConfigurationError):
        EmbeddingService(FakeProvider(), InMemoryQuotaLedger(), make_policy(now=now))


def test_embedding_service_rejects_missing_quota_policy() -> None:
    with pytest.raises(QuotaPolicyUnavailableError):
        EmbeddingService(FakeProvider(), object(), None)


def test_embedding_service_embeds_only_prepared_permitted_chunks_and_preserves_metadata() -> None:
    now = datetime.now(timezone.utc)
    policy = make_policy(now=now)
    ledger = InMemoryQuotaLedger()
    provider = FakeProvider()

    async def run() -> None:
        service = EmbeddingService(provider, ledger, policy, allow_test_ledger=True)
        prepared = make_prepared(chunk_count=2)
        result = await service.embed_prepared_ingestion(prepared)
        assert result.job_id == prepared.job_id
        assert result.source_hash == prepared.source_hash
        assert len(result.chunks) == 2
        assert all(len(item.embedding.values) == 1536 for item in result.chunks)
        assert result.chunks[1].source_page_number == 2
        snapshot = await ledger.snapshot(policy, now=now)
        assert snapshot["rpm"] == 2 and snapshot["rpd"] == 2
        assert snapshot["tpm"] == 22

    asyncio.run(run())
    assert provider.inputs[0].startswith("title: Synthetic fixture | text:")


def test_in_memory_quota_ledger_rejects_duplicate_idempotency_key() -> None:
    now = datetime.now(timezone.utc)
    policy = make_policy(now=now)
    ledger = InMemoryQuotaLedger()

    async def run() -> None:
        await ledger.reserve(policy, 10, now=now, idempotency_key="synthetic-job:0")
        with pytest.raises(QuotaReservationConflictError):
            await ledger.reserve(policy, 10, now=now, idempotency_key="synthetic-job:0")
        snapshot = await ledger.snapshot(policy, now=now)
        assert snapshot["rpm"] == 1 and snapshot["rpd"] == 1

    asyncio.run(run())
