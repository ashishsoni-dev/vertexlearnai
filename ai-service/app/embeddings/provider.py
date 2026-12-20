from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx
from pydantic import SecretStr

from app.embeddings.errors import (
    EmbeddingConfigurationError,
    EmbeddingDisabledError,
    EmbeddingProviderError,
)
from app.embeddings.models import EmbeddingVector
from app.core.config import Settings, build_gemini_embedding_quota_policy


GEMINI_EMBEDDING_MODEL = "gemini-embedding-2"
GEMINI_EMBEDDING_URL = (
    "https://generativelanguage.googleapis.com/v1beta/models/"
    f"{GEMINI_EMBEDDING_MODEL}:embedContent"
)
EMBEDDING_DIMENSIONS = 1536


@dataclass(frozen=True, slots=True)
class ProviderEmbedding:
    embedding: EmbeddingVector


def format_document_for_embedding(title: str, content: str) -> str:
    """Use Google's recommended asymmetric retrieval document prefix."""
    safe_title = title.strip() or "none"
    return f"title: {safe_title} | text: {content}"


class GeminiEmbeddingProvider:
    """Small REST adapter. No retries; callers own quota reservations and retry policy."""

    def __init__(
        self,
        api_key: SecretStr | str,
        *,
        timeout_seconds: float = 15.0,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        raw_key = api_key.get_secret_value() if isinstance(api_key, SecretStr) else api_key
        if not raw_key or not raw_key.strip():
            raise EmbeddingConfigurationError()
        if timeout_seconds <= 0:
            raise ValueError("timeout_seconds must be positive")
        self._api_key = raw_key
        self._timeout_seconds = timeout_seconds
        self._http_client = http_client

    async def embed_text(self, text: str) -> ProviderEmbedding:
        if not text.strip():
            raise ValueError("embedding text must not be blank")

        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self._api_key,
        }
        payload = {
            "content": {"parts": [{"text": text}]},
            "output_dimensionality": EMBEDDING_DIMENSIONS,
        }

        try:
            if self._http_client is not None:
                response = await self._http_client.post(
                    GEMINI_EMBEDDING_URL,
                    headers=headers,
                    json=payload,
                    timeout=self._timeout_seconds,
                )
            else:
                async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                    response = await client.post(GEMINI_EMBEDDING_URL, headers=headers, json=payload)
        except httpx.TimeoutException as exc:
            raise EmbeddingProviderError("PROVIDER_UNAVAILABLE") from exc
        except httpx.HTTPError as exc:
            raise EmbeddingProviderError("PROVIDER_UNAVAILABLE") from exc

        if response.status_code == 429:
            raise EmbeddingProviderError("PROVIDER_RATE_LIMITED")
        if response.status_code >= 500:
            raise EmbeddingProviderError("PROVIDER_UNAVAILABLE")
        if response.status_code >= 400:
            raise EmbeddingProviderError("PROVIDER_REQUEST_REJECTED")

        try:
            data: dict[str, Any] = response.json()
            values = data["embedding"]["values"]
            usage = data.get("usageMetadata") or data.get("usage_metadata") or {}
            prompt_tokens = usage.get("promptTokenCount", usage.get("prompt_token_count"))
            vector = EmbeddingVector(
                model_id=GEMINI_EMBEDDING_MODEL,
                dimensions=EMBEDDING_DIMENSIONS,
                values=values,
                prompt_token_count=prompt_tokens,
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise EmbeddingProviderError("PROVIDER_RESPONSE_INVALID") from exc
        return ProviderEmbedding(embedding=vector)


def create_gemini_embedding_provider(settings: Settings) -> GeminiEmbeddingProvider:
    """Build the provider only when the explicit disabled-by-default switch is on."""
    if not settings.gemini_enabled:
        raise EmbeddingDisabledError()
    if settings.gemini_api_key is None:
        raise EmbeddingConfigurationError()
    # Even direct provider construction requires the current verified quota
    # snapshot. The durable pipeline additionally requires PostgreSQL storage.
    if build_gemini_embedding_quota_policy(settings) is None:
        raise EmbeddingConfigurationError()
    if (
        settings.gemini_embedding_model != GEMINI_EMBEDDING_MODEL
        or settings.gemini_embedding_dimensions != EMBEDDING_DIMENSIONS
    ):
        raise EmbeddingConfigurationError()
    return GeminiEmbeddingProvider(
        settings.gemini_api_key,
        timeout_seconds=settings.gemini_request_timeout_seconds,
    )
