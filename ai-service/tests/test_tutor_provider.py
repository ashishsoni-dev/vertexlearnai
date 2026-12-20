from __future__ import annotations

import json
import asyncio

import httpx
import pytest
from pydantic import SecretStr

from app.tutor.errors import TutorProviderError
from app.tutor.provider import GeminiTutorProvider


def test_gemini_provider_uses_separate_system_instruction_and_structured_output():
    captured = {}

    async def handler(request: httpx.Request):
        captured["url"] = str(request.url)
        captured["headers"] = dict(request.headers)
        captured["payload"] = json.loads(request.content)
        return httpx.Response(200, json={
            "candidates": [{"content": {"parts": [{"text": json.dumps({
                "answer": "The excerpt says X.", "cited_chunk_ids": ["f3c56d6c-4819-4a2b-ae83-0fb53bf9c0e2"], "no_context": False
            })}]}}],
            "usageMetadata": {"promptTokenCount": 123},
        })

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    provider = GeminiTutorProvider(SecretStr("synthetic-test-key"), "gemini-3.8-flash", http_client=client)
    try:
        result = asyncio.run(provider.generate("SYSTEM RULES", "UNTRUSTED DATA PAYLOAD"))
    finally:
        asyncio.run(client.aclose())

    assert result.answer == "The excerpt says X."
    assert result.prompt_token_count == 123
    assert result.no_context is False
    assert captured["payload"]["systemInstruction"]["parts"][0]["text"] == "SYSTEM RULES"
    assert captured["payload"]["contents"][0]["parts"][0]["text"] == "UNTRUSTED DATA PAYLOAD"
    assert captured["payload"]["generationConfig"]["responseMimeType"] == "application/json"
    assert "x-goog-api-key" in captured["headers"]
    assert "synthetic-test-key" not in captured["url"]


@pytest.mark.parametrize("status_code,expected", [(429, "TUTOR_PROVIDER_RATE_LIMITED"), (503, "TUTOR_PROVIDER_UNAVAILABLE"), (400, "TUTOR_PROVIDER_REJECTED")])
def test_gemini_provider_maps_http_errors_without_exposing_body(status_code, expected):
    async def handler(_request):
        return httpx.Response(status_code, text="secret provider body must not be surfaced")

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    provider = GeminiTutorProvider("synthetic-test-key", "gemini-3.8-flash", http_client=client)
    try:
        with pytest.raises(TutorProviderError) as raised:
            asyncio.run(provider.generate("system", "prompt"))
    finally:
        asyncio.run(client.aclose())
    assert raised.value.code == expected
    assert "secret provider body" not in str(raised.value)


def test_tutor_provider_cannot_be_enabled_without_verified_audience_and_data_boundary():
    from pydantic import ValidationError
    from app.core.config import Settings

    with pytest.raises(ValidationError):
        Settings(app_env="test", gemini_tutor_enabled=True)


def test_tutor_quota_policy_uses_its_own_model_snapshot():
    from datetime import datetime, timedelta, timezone
    from app.core.config import Settings, build_gemini_tutor_quota_policy

    now = datetime.now(timezone.utc)
    settings = Settings(
        app_env="test",
        gemini_enabled=False,
        gemini_tutor_quota_scope_key="synthetic-project-scope",
        gemini_tutor_rpm=5,
        gemini_tutor_tpm=250_000,
        gemini_tutor_rpd=20,
        gemini_tutor_quota_verified_at=now - timedelta(minutes=1),
        gemini_tutor_quota_valid_until=now + timedelta(hours=1),
        gemini_tutor_quota_source_label="synthetic dashboard snapshot test",
    )
    policy = build_gemini_tutor_quota_policy(settings, now=now)
    assert policy is not None
    assert policy.model_id == "gemini-3.8-flash"
    assert policy.limits.rpm == 5
    assert policy.limits.tpm == 250_000
    assert policy.limits.rpd == 20
