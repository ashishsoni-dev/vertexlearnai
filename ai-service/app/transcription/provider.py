from __future__ import annotations

import base64
from dataclasses import dataclass

import httpx
from pydantic import SecretStr

from app.transcription.errors import TranscriptionProviderError


GEMINI_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"


@dataclass(frozen=True, slots=True)
class GeminiTranscriptionResult:
    transcript: str
    input_token_count: int | None


class GeminiTranscriptionProvider:
    """Stateless Gemini Interactions API adapter for verbatim audio transcription."""

    def __init__(
        self,
        api_key: SecretStr | str,
        model_id: str = "gemini-3.5-transcribe",
        *,
        timeout_seconds: int = 60,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._api_key = api_key.get_secret_value() if isinstance(api_key, SecretStr) else api_key
        self._model_id = model_id
        self._timeout_seconds = timeout_seconds
        self._http_client = http_client

    async def transcribe_wav(self, audio_wav: bytes) -> GeminiTranscriptionResult:
        payload = {
            "model": f"models/{self._model_id}",
            "store": False,
            "input": [
                {
                    "type": "audio",
                    "data": base64.b64encode(audio_wav).decode("ascii"),
                    "mime_type": "audio/wav",
                }
            ],
            "generation_config": {
                "transcription_config": {
                    "mode": {"type": "verbatim"},
                    "language_codes": [],
                }
            },
        }
        headers = {
            "x-goog-api-key": self._api_key,
            "Content-Type": "application/json",
            "Api-Revision": "2026-05-20",
        }

        try:
            if self._http_client is not None:
                response = await self._http_client.post(
                    GEMINI_INTERACTIONS_URL,
                    headers=headers,
                    json=payload,
                    timeout=self._timeout_seconds,
                )
            else:
                async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                    response = await client.post(
                        GEMINI_INTERACTIONS_URL,
                        headers=headers,
                        json=payload,
                    )
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            raise TranscriptionProviderError("TRANSCRIPTION_PROVIDER_UNAVAILABLE") from exc

        if response.status_code == 429:
            raise TranscriptionProviderError("TRANSCRIPTION_PROVIDER_RATE_LIMITED")
        if response.status_code in {401, 403, 400}:
            raise TranscriptionProviderError("TRANSCRIPTION_PROVIDER_REJECTED")
        if response.status_code >= 500:
            raise TranscriptionProviderError("TRANSCRIPTION_PROVIDER_UNAVAILABLE")
        if response.status_code < 200 or response.status_code >= 300:
            raise TranscriptionProviderError("TRANSCRIPTION_PROVIDER_REJECTED")

        try:
            data = response.json()
        except ValueError as exc:
            raise TranscriptionProviderError("TRANSCRIPTION_PROVIDER_RESPONSE_INVALID") from exc

        if not isinstance(data, dict) or data.get("status") != "completed":
            raise TranscriptionProviderError("TRANSCRIPTION_PROVIDER_RESPONSE_INVALID")

        transcript = _extract_transcript(data)
        if not transcript:
            # Gemini can return HTTP 200 + completed while returning no text.
            # Treat it as failure; never save or report an empty transcript as success.
            raise TranscriptionProviderError("TRANSCRIPTION_PROVIDER_RESPONSE_INVALID")

        usage = data.get("usage")
        input_tokens = usage.get("total_input_tokens") if isinstance(usage, dict) else None
        if not isinstance(input_tokens, int) or input_tokens < 0:
            input_tokens = None

        if len(transcript) > 500_000:
            raise TranscriptionProviderError("TRANSCRIPTION_PROVIDER_RESPONSE_INVALID")

        return GeminiTranscriptionResult(
            transcript=transcript,
            input_token_count=input_tokens,
        )


def _extract_transcript(data: dict[str, object]) -> str:
    direct = data.get("output_text")
    if isinstance(direct, str) and direct.strip():
        return direct.strip()

    # Current raw REST responses expose text in outputs[] or steps[].content[].
    for container_key in ("outputs", "steps"):
        container = data.get(container_key)
        if not isinstance(container, list):
            continue
        pieces: list[str] = []
        for item in container:
            if not isinstance(item, dict):
                continue
            content = item.get("content")
            if isinstance(content, list):
                for block in content:
                    if isinstance(block, dict) and isinstance(block.get("text"), str):
                        pieces.append(block["text"])
            if container_key == "outputs" and item.get("type") == "text" and isinstance(item.get("text"), str):
                pieces.append(item["text"])
        combined = "\n".join(piece.strip() for piece in pieces if piece.strip())
        if combined.strip():
            return combined.strip()
    return ""
