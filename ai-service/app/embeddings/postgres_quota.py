from __future__ import annotations

import hashlib
import json
import math
import uuid
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import and_, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.schema import provider_quota_buckets, provider_quota_reservations
from app.embeddings.errors import (
    QuotaExceededError,
    QuotaLedgerUnavailableError,
    QuotaPolicyUnavailableError,
    QuotaReservationConflictError,
)
from app.embeddings.models import QuotaPolicy
from app.embeddings.quota import QuotaReservation


class PostgresQuotaLedger:
    """Durable multi-process RPM/TPM/RPD reservations backed by PostgreSQL.

    The caller must use a current dashboard-verified policy. All three metric
    buckets are locked in one transaction before the reservation is created.
    Unknown provider outcomes are conservatively charged at the reserved token
    estimate; reserved rows are never automatically expired or released.
    """

    test_only = False

    def __init__(self, engine: AsyncEngine) -> None:
        self._engine = engine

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
        if not idempotency_key or not idempotency_key.strip() or len(idempotency_key) > 240:
            raise ValueError("a stable 1-240 character idempotency_key is required")

        # A new RPD window may only be used after the owner re-verifies the
        # provider dashboard during that Pacific-time quota day. This prevents
        # silent local resets at midnight without provider confirmation.
        local_day = moment.astimezone(ZoneInfo(policy.daily_reset_timezone)).date()
        verified_day = policy.verified_at.astimezone(ZoneInfo(policy.daily_reset_timezone)).date()
        if local_day != verified_day:
            raise QuotaPolicyUnavailableError()

        windows = _quota_windows(policy, moment)
        fingerprint = quota_policy_fingerprint(policy)
        limits = policy.limits.model_dump()
        warning_units = {
            metric: math.ceil(value * policy.warning_ratio)
            for metric, value in limits.items()
        }
        hard_stop_units = {
            metric: math.floor(value * policy.hard_stop_ratio)
            for metric, value in limits.items()
        }
        if any(warning_units[m] >= hard_stop_units[m] for m in limits):
            raise QuotaPolicyUnavailableError()

        bucket_rows: dict[str, dict[str, object]] = {}
        reservation_id = uuid.uuid4()
        try:
            async with self._engine.begin() as connection:
                # All reserve/settle/write paths acquire bucket locks in this
                # exact order to avoid cross-worker deadlocks.
                for metric in _BUCKET_LOCK_ORDER:
                    window_start, window_end = windows[metric]
                    values = {
                        "id": uuid.uuid4(),
                        "provider": policy.provider,
                        "model_id": policy.model_id,
                        "scope_key": policy.quota_scope_key,
                        "metric": metric,
                        "window_start": window_start,
                        "window_end": window_end,
                        "limit_units": limits[metric],
                        "warning_units": warning_units[metric],
                        "hard_stop_units": hard_stop_units[metric],
                        "used_units": 0,
                        "reserved_units": 0,
                        "policy_fingerprint": fingerprint,
                        "policy_verified_at": policy.verified_at,
                        "policy_valid_until": policy.valid_until,
                        "source_label": policy.source_label,
                        "created_at": moment,
                        "updated_at": moment,
                    }
                    stmt = pg_insert(provider_quota_buckets).values(**values).on_conflict_do_nothing(
                        index_elements=[
                            provider_quota_buckets.c.provider,
                            provider_quota_buckets.c.model_id,
                            provider_quota_buckets.c.scope_key,
                            provider_quota_buckets.c.metric,
                            provider_quota_buckets.c.window_start,
                        ]
                    )
                    await connection.execute(stmt)
                    result = await connection.execute(
                        select(provider_quota_buckets)
                        .where(
                            and_(
                                provider_quota_buckets.c.provider == policy.provider,
                                provider_quota_buckets.c.model_id == policy.model_id,
                                provider_quota_buckets.c.scope_key == policy.quota_scope_key,
                                provider_quota_buckets.c.metric == metric,
                                provider_quota_buckets.c.window_start == window_start,
                            )
                        )
                        .with_for_update()
                    )
                    row = result.mappings().one_or_none()
                    if row is None or row["policy_fingerprint"] != fingerprint:
                        # A different quota snapshot inside an active window could
                        # reset counters. Fail closed rather than merge uncertain policy.
                        raise QuotaPolicyUnavailableError()
                    bucket_rows[metric] = dict(row)

                # Do not lock this reservation read: settlement locks reservation
                # then buckets, so a row lock here would invert the global order.
                # The unique index is the final race guard across distinct scopes.
                existing = await connection.execute(
                    select(provider_quota_reservations.c.id).where(
                        provider_quota_reservations.c.idempotency_key == idempotency_key
                    )
                )
                if existing.first() is not None:
                    raise QuotaReservationConflictError()

                projected = {
                    "rpm": int(bucket_rows["rpm"]["used_units"]) + int(bucket_rows["rpm"]["reserved_units"]) + 1,
                    "tpm": int(bucket_rows["tpm"]["used_units"]) + int(bucket_rows["tpm"]["reserved_units"]) + estimated_input_tokens,
                    "rpd": int(bucket_rows["rpd"]["used_units"]) + int(bucket_rows["rpd"]["reserved_units"]) + 1,
                }
                for metric in ("rpm", "tpm", "rpd"):
                    if projected[metric] > hard_stop_units[metric]:
                        raise QuotaExceededError(metric)

                warning_metrics = tuple(
                    metric for metric in ("rpm", "tpm", "rpd")
                    if projected[metric] >= warning_units[metric]
                )
                for metric, units in (("rpm", 1), ("rpd", 1), ("tpm", estimated_input_tokens)):
                    await connection.execute(
                        update(provider_quota_buckets)
                        .where(provider_quota_buckets.c.id == bucket_rows[metric]["id"])
                        .values(
                            reserved_units=provider_quota_buckets.c.reserved_units + units,
                            updated_at=moment,
                        )
                    )

                await connection.execute(
                    pg_insert(provider_quota_reservations).values(
                        id=reservation_id,
                        idempotency_key=idempotency_key,
                        provider=policy.provider,
                        model_id=policy.model_id,
                        scope_key=policy.quota_scope_key,
                        rpm_bucket_id=bucket_rows["rpm"]["id"],
                        tpm_bucket_id=bucket_rows["tpm"]["id"],
                        rpd_bucket_id=bucket_rows["rpd"]["id"],
                        estimated_input_tokens=estimated_input_tokens,
                        actual_input_tokens=None,
                        status="reserved",
                        created_at=moment,
                        settled_at=None,
                    )
                )
        except IntegrityError as exc:
            original_error = exc.orig
            constraint_name = (
                getattr(getattr(original_error, "diag", None), "constraint_name", None)
                or getattr(original_error, "constraint_name", None)
            )
            if constraint_name == "provider_quota_reservation_idempotency_unique":
                raise QuotaReservationConflictError() from None
            raise QuotaLedgerUnavailableError() from exc
        except SQLAlchemyError as exc:
            raise QuotaLedgerUnavailableError() from exc

        local_day = moment.astimezone(ZoneInfo(policy.daily_reset_timezone)).date()
        minute_key = moment.astimezone(timezone.utc).replace(second=0, microsecond=0)
        return QuotaReservation(
            reservation_id=str(reservation_id),
            model_id=policy.model_id,
            minute_key=minute_key,
            day_key=local_day,
            estimated_input_tokens=estimated_input_tokens,
            warning_metrics=warning_metrics,
            idempotency_key=idempotency_key,
        )

    async def settle(
        self,
        reservation: QuotaReservation,
        actual_input_tokens: int | None,
    ) -> None:
        """Settle a reservation once. None means unknown outcome; charge estimate."""
        if actual_input_tokens is not None and actual_input_tokens < 0:
            raise ValueError("actual_input_tokens cannot be negative")
        try:
            reservation_id = uuid.UUID(reservation.reservation_id)
            moment = datetime.now(timezone.utc)
            async with self._engine.begin() as connection:
                result = await connection.execute(
                    select(provider_quota_reservations)
                    .where(provider_quota_reservations.c.id == reservation_id)
                    .with_for_update()
                )
                row = result.mappings().one_or_none()
                if row is None:
                    raise QuotaLedgerUnavailableError()
                if row["status"] != "reserved":
                    return
                bucket_ids = {
                    "rpm": row["rpm_bucket_id"],
                    "rpd": row["rpd_bucket_id"],
                    "tpm": row["tpm_bucket_id"],
                }
                buckets = await _lock_quota_buckets(connection, bucket_ids)
                if set(buckets) != {"rpm", "tpm", "rpd"}:
                    raise QuotaPolicyUnavailableError()
                for metric, bucket in buckets.items():
                    if (
                        bucket["id"] != bucket_ids[metric]
                        or bucket["provider"] != row["provider"]
                        or bucket["model_id"] != row["model_id"]
                        or bucket["scope_key"] != row["scope_key"]
                    ):
                        raise QuotaPolicyUnavailableError()

                actual_tokens = (
                    int(row["estimated_input_tokens"])
                    if actual_input_tokens is None else actual_input_tokens
                )
                for metric, reserved_units, used_units in (
                    ("rpm", 1, 1),
                    ("rpd", 1, 1),
                    ("tpm", int(row["estimated_input_tokens"]), actual_tokens),
                ):
                    bucket = buckets[metric]
                    if int(bucket["reserved_units"]) < reserved_units:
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
                        actual_input_tokens=actual_input_tokens,
                        status="unknown" if actual_input_tokens is None else "settled",
                        settled_at=moment,
                    )
                )
        except (ValueError, QuotaPolicyUnavailableError):
            raise
        except SQLAlchemyError as exc:
            raise QuotaLedgerUnavailableError() from exc


async def _lock_quota_buckets(connection, bucket_ids: dict[str, object]) -> dict[str, dict[str, object]]:
    """Lock reservation buckets in one global order for all transaction paths."""
    rows: dict[str, dict[str, object]] = {}
    for metric in _BUCKET_LOCK_ORDER:
        bucket_id = bucket_ids.get(metric)
        if bucket_id is None:
            continue
        result = await connection.execute(
            select(provider_quota_buckets)
            .where(provider_quota_buckets.c.id == bucket_id)
            .with_for_update()
        )
        row = result.mappings().one_or_none()
        if row is not None:
            rows[metric] = dict(row)
    return rows


_BUCKET_LOCK_ORDER = ("rpm", "rpd", "tpm")


def quota_policy_fingerprint(policy: QuotaPolicy) -> str:
    payload = {
        "provider": policy.provider,
        "model_id": policy.model_id,
        "scope_key": policy.quota_scope_key,
        "limits": policy.limits.model_dump(),
        "verified_at": policy.verified_at.astimezone(timezone.utc).isoformat(),
        "valid_until": policy.valid_until.astimezone(timezone.utc).isoformat(),
        "source_label": policy.source_label,
        "warning_ratio": policy.warning_ratio,
        "hard_stop_ratio": policy.hard_stop_ratio,
        "daily_reset_timezone": policy.daily_reset_timezone,
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _quota_windows(
    policy: QuotaPolicy, moment: datetime
) -> dict[str, tuple[datetime, datetime]]:
    utc_moment = moment.astimezone(timezone.utc)
    minute_start = utc_moment.replace(second=0, microsecond=0)
    minute_end = minute_start + timedelta(minutes=1)

    zone = ZoneInfo(policy.daily_reset_timezone)
    local_moment = moment.astimezone(zone)
    local_day = local_moment.date()
    local_start = datetime.combine(local_day, time.min, tzinfo=zone)
    local_end = datetime.combine(local_day + timedelta(days=1), time.min, tzinfo=zone)
    day_start = local_start.astimezone(timezone.utc)
    day_end = local_end.astimezone(timezone.utc)
    return {
        "rpm": (minute_start, minute_end),
        "tpm": (minute_start, minute_end),
        "rpd": (day_start, day_end),
    }
