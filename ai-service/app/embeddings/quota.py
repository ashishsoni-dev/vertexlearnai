from __future__ import annotations

import asyncio
import math
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Protocol
from zoneinfo import ZoneInfo

from app.embeddings.errors import QuotaExceededError, QuotaPolicyUnavailableError
from app.embeddings.models import QuotaPolicy


@dataclass(frozen=True, slots=True)
class QuotaReservation:
    reservation_id: str
    model_id: str
    minute_key: datetime
    day_key: date
    estimated_input_tokens: int
    warning_metrics: tuple[str, ...]
    idempotency_key: str | None = None


class QuotaLedger(Protocol):
    async def reserve(
        self,
        policy: QuotaPolicy,
        estimated_input_tokens: int,
        *,
        now: datetime | None = None,
        idempotency_key: str | None = None,
    ) -> QuotaReservation: ...

    async def settle(
        self,
        reservation: QuotaReservation,
        actual_input_tokens: int | None,
    ) -> None: ...


@dataclass(slots=True)
class _MinuteUsage:
    requests: int = 0
    tokens: int = 0


class InMemoryQuotaLedger:
    """Atomic single-process ledger for tests only; not a production quota store.

    Production provider calls use the PostgresQuotaLedger adapter in P3-5b.
    """

    test_only = True

    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._minute_usage: dict[tuple[str, datetime], _MinuteUsage] = {}
        self._daily_requests: dict[tuple[str, date], int] = {}
        self._reservations: dict[str, tuple[tuple[str, datetime], tuple[str, date], int, bool]] = {}
        self._idempotency_keys: set[str] = set()

    async def reserve(
        self,
        policy: QuotaPolicy,
        estimated_input_tokens: int,
        *,
        now: datetime | None = None,
        idempotency_key: str | None = None,
    ) -> QuotaReservation:
        moment = now or datetime.now(timezone.utc)
        if moment.tzinfo is None or moment.utcoffset() is None or not policy.is_current(moment):
            raise QuotaPolicyUnavailableError()
        if estimated_input_tokens < 1:
            raise ValueError("estimated_input_tokens must be positive")
        if idempotency_key is not None and (not idempotency_key.strip() or len(idempotency_key) > 240):
            raise ValueError("idempotency_key must contain 1-240 non-whitespace characters")

        minute_key = moment.astimezone(timezone.utc).replace(second=0, microsecond=0)
        day_key = moment.astimezone(ZoneInfo(policy.daily_reset_timezone)).date()
        minute_index = (policy.model_id, minute_key)
        day_index = (policy.model_id, day_key)

        async with self._lock:
            if idempotency_key is not None and idempotency_key in self._idempotency_keys:
                from app.embeddings.errors import QuotaReservationConflictError
                raise QuotaReservationConflictError()
            usage = self._minute_usage.setdefault(minute_index, _MinuteUsage())
            daily_requests = self._daily_requests.get(day_index, 0)
            projected = {
                "rpm": usage.requests + 1,
                "tpm": usage.tokens + estimated_input_tokens,
                "rpd": daily_requests + 1,
            }
            limits = policy.limits.model_dump()
            for metric, projected_value in projected.items():
                hard_stop = math.floor(limits[metric] * policy.hard_stop_ratio)
                if projected_value > hard_stop:
                    raise QuotaExceededError(metric)

            warnings = tuple(
                metric
                for metric, projected_value in projected.items()
                if projected_value >= math.ceil(limits[metric] * policy.warning_ratio)
            )
            usage.requests += 1
            usage.tokens += estimated_input_tokens
            self._daily_requests[day_index] = daily_requests + 1

            reservation = QuotaReservation(
                reservation_id=uuid.uuid4().hex,
                model_id=policy.model_id,
                minute_key=minute_key,
                day_key=day_key,
                estimated_input_tokens=estimated_input_tokens,
                warning_metrics=warnings,
                idempotency_key=idempotency_key,
            )
            self._reservations[reservation.reservation_id] = (
                minute_index, day_index, estimated_input_tokens, False
            )
            if idempotency_key is not None:
                self._idempotency_keys.add(idempotency_key)
            return reservation

    async def settle(
        self,
        reservation: QuotaReservation,
        actual_input_tokens: int | None,
    ) -> None:
        async with self._lock:
            entry = self._reservations.get(reservation.reservation_id)
            if entry is None:
                raise ValueError("unknown quota reservation")
            minute_index, day_index, reserved_tokens, settled = entry
            if settled:
                return
            actual = reserved_tokens if actual_input_tokens is None else actual_input_tokens
            if actual < 0:
                raise ValueError("actual_input_tokens cannot be negative")
            usage = self._minute_usage[minute_index]
            usage.tokens = max(0, usage.tokens + actual - reserved_tokens)
            self._reservations[reservation.reservation_id] = (
                minute_index, day_index, reserved_tokens, True
            )

    async def snapshot(self, policy: QuotaPolicy, *, now: datetime | None = None) -> dict[str, int]:
        moment = now or datetime.now(timezone.utc)
        minute_key = moment.astimezone(timezone.utc).replace(second=0, microsecond=0)
        day_key = moment.astimezone(ZoneInfo(policy.daily_reset_timezone)).date()
        usage = self._minute_usage.get((policy.model_id, minute_key), _MinuteUsage())
        return {
            "rpm": usage.requests,
            "tpm": usage.tokens,
            "rpd": self._daily_requests.get((policy.model_id, day_key), 0),
        }
