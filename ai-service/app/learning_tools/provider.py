from __future__ import annotations

import logging
from typing import Protocol

from app.embeddings.errors import QuotaExceededError, QuotaLedgerUnavailableError, QuotaPolicyUnavailableError
from app.embeddings.models import QuotaPolicy
from app.embeddings.postgres_quota import PostgresQuotaLedger
from app.learning_tools.errors import LearningToolsConfigurationError, LearningToolsProviderError
from app.tutor.errors import TutorProviderError
from app.tutor.provider import GeminiTutorProvider


_logger = logging.getLogger("vertexlearn.ai.quota")


class LearningToolsGenerator(Protocol):
    async def generate_json(self, system_instructions: str, prompt: str, *, idempotency_key: str) -> str: ...


class QuotaAwareLearningToolsGenerator:
    """Single-request Gemini generation guarded by the shared Tutor-model quota ledger.

    Learning tools and Tutor share the same Gemini generation model and the same
    RPM/TPM/RPD scope key. This prevents independent feature counters from
    oversubscribing the model's account-level limits.
    """

    def __init__(
        self,
        provider: GeminiTutorProvider,
        ledger: PostgresQuotaLedger,
        policy: QuotaPolicy,
    ) -> None:
        if getattr(ledger, "test_only", False):
            raise LearningToolsConfigurationError()
        self._provider = provider
        self._ledger = ledger
        self._policy = policy

    async def generate_json(self, system_instructions: str, prompt: str, *, idempotency_key: str) -> str:
        estimate = max(
            1,
            (len(system_instructions.encode("utf-8")) + len(prompt.encode("utf-8"))) * 2,
        )
        try:
            reservation = await self._ledger.reserve(
                self._policy,
                estimate,
                idempotency_key=idempotency_key,
            )
            if reservation.warning_metrics:
                _logger.warning(
                    "Gemini Learning Tools quota reached warning threshold",
                    extra={
                        "event": "provider_quota_warning",
                        "provider": self._policy.provider,
                        "model": self._policy.model_id,
                        "metrics": list(reservation.warning_metrics),
                    },
                )
        except (QuotaExceededError, QuotaPolicyUnavailableError, QuotaLedgerUnavailableError):
            raise

        try:
            result = await self._provider.generate(system_instructions, prompt)
        except TutorProviderError as exc:
            await self._ledger.settle(reservation, None)
            code = {
                "TUTOR_PROVIDER_RATE_LIMITED": "LEARNING_TOOLS_PROVIDER_RATE_LIMITED",
                "TUTOR_PROVIDER_UNAVAILABLE": "LEARNING_TOOLS_PROVIDER_UNAVAILABLE",
                "TUTOR_PROVIDER_REJECTED": "LEARNING_TOOLS_PROVIDER_REJECTED",
                "TUTOR_PROVIDER_RESPONSE_INVALID": "LEARNING_TOOLS_PROVIDER_RESPONSE_INVALID",
            }.get(exc.code, "LEARNING_TOOLS_PROVIDER_FAILED")
            raise LearningToolsProviderError(code) from exc
        except Exception:
            await self._ledger.settle(reservation, None)
            raise

        await self._ledger.settle(reservation, result.prompt_token_count)
        if result.no_context:
            raise LearningToolsProviderError("LEARNING_TOOLS_PROVIDER_RESPONSE_INVALID")
        return result.answer
