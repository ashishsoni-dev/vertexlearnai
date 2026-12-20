from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

import pytest

from app.embeddings.errors import QuotaExceededError
from app.embeddings.models import QuotaLimits, QuotaPolicy
from app.learning_tools.provider import QuotaAwareLearningToolsGenerator


class FakeReservation:
    warning_metrics = ()


class FakeLedger:
    test_only = False

    def __init__(self, *, fail=False):
        self.fail = fail
        self.reserved = []
        self.settled = []

    async def reserve(self, policy, estimate, *, idempotency_key):
        if self.fail:
            raise QuotaExceededError("rpd")
        self.reserved.append((estimate, idempotency_key))
        return FakeReservation()

    async def settle(self, reservation, actual):
        self.settled.append(actual)


class FakeProvider:
    async def generate(self, system, prompt):
        class Result:
            answer = '{"key_points":["a","b","c"]}'
            prompt_token_count = 42
            no_context = False
        return Result()


def make_policy():
    now = datetime.now(timezone.utc)
    return QuotaPolicy(
        limits=QuotaLimits(rpm=20, tpm=20_000, rpd=20),
        verified_at=now - timedelta(minutes=1),
        valid_until=now + timedelta(hours=1),
        source_label="synthetic test policy",
        quota_scope_key="learning-tools-test",
    )


def test_learning_provider_reserves_and_settles_shared_model_quota():
    ledger = FakeLedger()
    generator = QuotaAwareLearningToolsGenerator(FakeProvider(), ledger, make_policy())

    result = asyncio.run(generator.generate_json("system", "prompt", idempotency_key="learning:1:summary"))

    assert result == '{"key_points":["a","b","c"]}'
    assert ledger.reserved[0][1] == "learning:1:summary"
    assert ledger.settled == [42]


def test_learning_provider_fails_before_call_when_quota_is_exhausted():
    ledger = FakeLedger(fail=True)
    generator = QuotaAwareLearningToolsGenerator(FakeProvider(), ledger, make_policy())

    with pytest.raises(QuotaExceededError):
        asyncio.run(generator.generate_json("system", "prompt", idempotency_key="learning:2:summary"))
    assert ledger.settled == []
