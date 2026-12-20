from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any

import httpx
from pydantic import SecretStr, ValidationError

from app.embeddings.errors import QuotaExceededError, QuotaLedgerUnavailableError, QuotaPolicyUnavailableError
from app.embeddings.models import QuotaPolicy
from app.embeddings.postgres_quota import PostgresQuotaLedger
from app.tutor.errors import TutorConfigurationError, TutorProviderError
from app.tutor.models import TutorGeneration

_quota_logger = logging.getLogger("vertexlearn.ai.quota")


@dataclass(frozen=True, slots=True)
class GeminiTutorResult:
    answer: str
    cited_chunk_ids: list[str]
    no_context: bool
    prompt_token_count: int | None


class GeminiTutorProvider:
    """Gemini generateContent adapter. It performs one request and never retries."""

    def __init__(
        self,
        api_key: SecretStr | str,
        model_id: str,
        *,
        timeout_seconds: float = 20.0,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        raw_key = api_key.get_secret_value() if isinstance(api_key, SecretStr) else api_key
        if not raw_key or not raw_key.strip() or not model_id.strip():
            raise TutorConfigurationError()
        if timeout_seconds <= 0:
            raise ValueError("timeout_seconds must be positive")
        self._api_key = raw_key
        self._model_id = model_id
        self._timeout_seconds = timeout_seconds
        self._http_client = http_client

    async def generate(self, system_instructions: str, prompt: str) -> GeminiTutorResult:
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self._model_id}:generateContent"
        )
        payload = {
            "systemInstruction": {"parts": [{"text": system_instructions}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0.2,
                "maxOutputTokens": 2048,
                "responseMimeType": "application/json",
                "responseSchema": {
                    "type": "OBJECT",
                    "properties": {
                        "answer": {"type": "STRING"},
                        "cited_chunk_ids": {"type": "ARRAY", "items": {"type": "STRING"}},
                        "no_context": {"type": "BOOLEAN"},
                    },
                    "required": ["answer", "cited_chunk_ids", "no_context"],
                },
            },
        }
        headers = {"Content-Type": "application/json", "x-goog-api-key": self._api_key}
        try:
            if self._http_client is not None:
                response = await self._http_client.post(
                    url, headers=headers, json=payload, timeout=self._timeout_seconds
                )
            else:
                async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                    response = await client.post(url, headers=headers, json=payload)
        except (httpx.TimeoutException, httpx.HTTPError) as exc:
            raise TutorProviderError("TUTOR_PROVIDER_UNAVAILABLE") from exc

        if response.status_code == 429:
            raise TutorProviderError("TUTOR_PROVIDER_RATE_LIMITED")
        if response.status_code >= 500:
            raise TutorProviderError("TUTOR_PROVIDER_UNAVAILABLE")
        if response.status_code >= 400:
            raise TutorProviderError("TUTOR_PROVIDER_REJECTED")

        try:
            body: dict[str, Any] = response.json()
            parts = body["candidates"][0]["content"]["parts"]
            text_value = "".join(part["text"] for part in parts if isinstance(part.get("text"), str))
            structured = json.loads(text_value)
            token_count = (body.get("usageMetadata") or {}).get("promptTokenCount")
            validated = TutorGeneration(
                answer=structured["answer"],
                cited_chunk_ids=structured["cited_chunk_ids"],
                no_context=structured["no_context"],
                prompt_token_count=token_count,
            )
            return GeminiTutorResult(
                answer=validated.answer,
                cited_chunk_ids=[str(item) for item in validated.cited_chunk_ids],
                no_context=validated.no_context,
                prompt_token_count=validated.prompt_token_count,
            )
        except (KeyError, IndexError, TypeError, ValueError, ValidationError) as exc:
            raise TutorProviderError("TUTOR_PROVIDER_RESPONSE_INVALID") from exc


class QuotaAwareTutorGenerator:
    """Reserve RPM/TPM/RPD atomically before each generation request."""

    def __init__(
        self,
        provider: GeminiTutorProvider,
        ledger: PostgresQuotaLedger,
        policy: QuotaPolicy,
    ) -> None:
        if getattr(ledger, "test_only", False):
            raise TutorConfigurationError()
        self._provider = provider
        self._ledger = ledger
        self._policy = policy

    async def generate(
        self,
        system_instructions: str,
        prompt: str,
        *,
        idempotency_key: str,
    ) -> TutorGeneration:
        estimate = max(1, (len(system_instructions.encode("utf-8")) + len(prompt.encode("utf-8"))) * 2)
        try:
            reservation = await self._ledger.reserve(
                self._policy,
                estimate,
                idempotency_key=idempotency_key,
            )
            if reservation.warning_metrics:
                _quota_logger.warning(
                    "Gemini Tutor quota reached warning threshold",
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
        except Exception:
            await self._ledger.settle(reservation, None)
            raise
        await self._ledger.settle(reservation, result.prompt_token_count)
        try:
            return TutorGeneration(
                answer=result.answer,
                cited_chunk_ids=result.cited_chunk_ids,
                no_context=result.no_context,
                prompt_token_count=result.prompt_token_count,
            )
        except ValidationError as exc:
            raise TutorProviderError("TUTOR_PROVIDER_RESPONSE_INVALID") from exc
