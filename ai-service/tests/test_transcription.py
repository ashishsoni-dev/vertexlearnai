from __future__ import annotations

import asyncio
import base64
import io
import wave
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError

from app.contracts.common import InternalRequestContext
from app.core.config import Settings, build_gemini_transcription_quota_policy
from app.embeddings.errors import QuotaExceededError
from app.embeddings.models import QuotaLimits, QuotaPolicy
from app.embeddings.quota import InMemoryQuotaLedger
from app.main import create_app
from app.transcription.errors import TranscriptionInputError, TranscriptionProviderError
from app.transcription.models import LectureTranscriptionRequest
from app.transcription.provider import GEMINI_INTERACTIONS_URL, GeminiTranscriptionProvider
from app.transcription.service import QuotaAwareLectureTranscriptionService, inspect_wav


def make_wav(duration_seconds: int = 2) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(16_000)
        wav.writeframes(b"\x00\x00" * 16_000 * duration_seconds)
    return buffer.getvalue()


def make_context(role: str = "instructor") -> InternalRequestContext:
    return InternalRequestContext(
        tenant_id=uuid4(),
        user_id=uuid4(),
        role=role,
        course_id=uuid4(),
        module_id=uuid4(),
        lecture_id=uuid4(),
        request_id="transcription-test-request-001",
    )


def make_request(*, classification: str = "synthetic", role: str = "instructor") -> LectureTranscriptionRequest:
    return LectureTranscriptionRequest(
        context=make_context(role),
        audio_wav_base64=base64.b64encode(make_wav()).decode("ascii"),
        source_classification=classification,
        gemini_free_data_boundary_verified=True,
        source_title="Synthetic lecture audio",
        source_reference="https://example.invalid/synthetic-lecture" if classification != "synthetic" else None,
    )


def make_policy(*, tpm: int = 100_000) -> QuotaPolicy:
    now = datetime.now(timezone.utc)
    return QuotaPolicy(
        model_id="gemini-3.5-transcribe",
        limits=QuotaLimits(rpm=20, tpm=tpm, rpd=100),
        verified_at=now - timedelta(minutes=1),
        valid_until=now + timedelta(hours=1),
        source_label="synthetic transcription quota fixture",
        quota_scope_key="synthetic-transcription-project",
    )


def test_audio_wav_requires_ffmpeg_output_profile_and_hashes_source():
    info = inspect_wav(make_wav(3))
    assert info.duration_seconds == 3
    assert len(info.sha256) == 64


def test_audio_wav_rejects_wrong_sample_rate():
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(44_100)
        wav.writeframes(b"\x00\x00" * 44_100)
    with pytest.raises(TranscriptionInputError):
        inspect_wav(buffer.getvalue())


def test_request_requires_instructor_or_admin_trusted_context():
    with pytest.raises(ValidationError):
        make_request(role="student")


def test_request_rejects_missing_core_lms_privacy_boundary_attestation():
    with pytest.raises(ValidationError):
        LectureTranscriptionRequest(
            context=make_context(),
            audio_wav_base64=base64.b64encode(make_wav()).decode("ascii"),
            source_classification="synthetic",
            source_title="Synthetic audio",
        )


def test_request_rejects_false_core_lms_privacy_attestation():
    with pytest.raises(ValidationError):
        LectureTranscriptionRequest(
            context=make_context(),
            audio_wav_base64=base64.b64encode(make_wav()).decode("ascii"),
            source_classification="synthetic",
            gemini_free_data_boundary_verified=False,
            source_title="Synthetic audio",
        )


def test_public_and_licensed_sources_require_provenance_reference():
    with pytest.raises(ValidationError):
        LectureTranscriptionRequest(
            context=make_context(),
            audio_wav_base64=base64.b64encode(make_wav()).decode("ascii"),
            source_classification="public",
            gemini_free_data_boundary_verified=True,
            source_title="A public lecture",
            source_reference=None,
        )


def test_transcription_settings_are_disabled_by_default_and_require_quota_snapshot():
    settings = Settings(app_env="test", _env_file=None)
    assert settings.gemini_transcription_enabled is False
    assert settings.gemini_transcription_model == "gemini-3.5-transcribe"
    assert build_gemini_transcription_quota_policy(settings) is None

    with pytest.raises(ValidationError):
        Settings(
            app_env="test",
            gemini_transcription_enabled=True,
            gemini_enabled=True,
            gemini_api_key=SecretStr("synthetic-api-key"),
            database_url=SecretStr("postgresql+asyncpg://synthetic:synthetic@127.0.0.1:5433/synthetic"),
            gemini_api_audience_18_plus_confirmed=True,
            gemini_tutor_data_boundary_confirmed=True,
            _env_file=None,
        )


def test_provider_uses_stateless_interactions_inline_audio_and_extracts_transcript():
    observed: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        observed["url"] = str(request.url)
        observed["api_key"] = request.headers.get("x-goog-api-key")
        observed["revision"] = request.headers.get("Api-Revision")
        body = request.read().decode("utf-8")
        observed["body"] = body
        return httpx.Response(
            200,
            json={
                "status": "completed",
                "steps": [{"type": "model_output", "content": [{"type": "text", "text": "This is a synthetic lecture transcript."}]}],
                "usage": {"total_input_tokens": 50},
            },
        )

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = GeminiTranscriptionProvider(SecretStr("synthetic-api-key"), http_client=client)
            result = await provider.transcribe_wav(make_wav())
        assert result.transcript == "This is a synthetic lecture transcript."
        assert result.input_token_count == 50

    asyncio.run(run())
    assert observed["url"] == GEMINI_INTERACTIONS_URL
    assert observed["api_key"] == "synthetic-api-key"
    assert observed["revision"] == "2026-05-20"
    assert '"model":"models/gemini-3.5-transcribe"' in str(observed["body"]).replace(" ", "")
    body = str(observed["body"])
    assert '"store":false' in body.replace(" ", "")
    assert '"type":"audio"' in body.replace(" ", "")
    assert '"mime_type":"audio/wav"' in body.replace(" ", "")
    assert "synthetic-api-key" not in body


def test_provider_rejects_oversized_transcript_without_truncating():
    async def run():
        async def handler(_: httpx.Request):
            return httpx.Response(
                200,
                json={
                    "status": "completed",
                    "output_text": "x" * 500_001,
                    "usage": {"total_input_tokens": 10},
                },
            )
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = GeminiTranscriptionProvider("synthetic-api-key", http_client=client)
            with pytest.raises(TranscriptionProviderError) as exc:
                await provider.transcribe_wav(make_wav())
        assert exc.value.code == "TRANSCRIPTION_PROVIDER_RESPONSE_INVALID"
    asyncio.run(run())


def test_provider_rejects_completed_empty_response():
    async def run():
        async def handler(_: httpx.Request):
            return httpx.Response(200, json={"status": "completed", "outputs": [], "usage": {"total_input_tokens": 10}})
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = GeminiTranscriptionProvider("synthetic-api-key", http_client=client)
            with pytest.raises(TranscriptionProviderError) as exc:
                await provider.transcribe_wav(make_wav())
        assert exc.value.code == "TRANSCRIPTION_PROVIDER_RESPONSE_INVALID"
    asyncio.run(run())


def test_provider_maps_rate_limit_without_exposing_provider_body():
    async def run():
        async def handler(_: httpx.Request):
            return httpx.Response(429, text="secret provider response")
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = GeminiTranscriptionProvider("synthetic-api-key", http_client=client)
            with pytest.raises(TranscriptionProviderError) as exc:
                await provider.transcribe_wav(make_wav())
        assert exc.value.code == "TRANSCRIPTION_PROVIDER_RATE_LIMITED"
        assert "secret provider response" not in str(exc.value)
    asyncio.run(run())


def test_quota_aware_service_reserves_before_call_and_settles_actual_tokens():
    calls: list[bytes] = []

    class FakeProvider:
        async def transcribe_wav(self, audio: bytes):
            calls.append(audio)
            return type("Result", (), {"transcript": "Synthetic transcript.", "input_token_count": 48})()

    ledger = InMemoryQuotaLedger()
    service = QuotaAwareLectureTranscriptionService(FakeProvider(), ledger, make_policy())
    body = make_request()

    async def run():
        response = await service.transcribe(body)
        assert response.transcript == "Synthetic transcript."
        assert response.provider_input_tokens == 48
        snapshot = await ledger.snapshot(make_policy())
        assert snapshot["rpm"] == 1
        assert snapshot["rpd"] == 1
        assert snapshot["tpm"] == 48

    asyncio.run(run())
    assert len(calls) == 1


def test_quota_hard_stop_prevents_provider_call():
    calls: list[bytes] = []

    class FakeProvider:
        async def transcribe_wav(self, audio: bytes):
            calls.append(audio)
            return type("Result", (), {"transcript": "Should not run", "input_token_count": 1})()

    service = QuotaAwareLectureTranscriptionService(
        FakeProvider(),
        InMemoryQuotaLedger(),
        make_policy(tpm=10),
    )
    with pytest.raises(QuotaExceededError):
        asyncio.run(service.transcribe(make_request()))
    assert calls == []


def test_internal_transcription_route_requires_service_auth_and_returns_503_when_disabled():
    app = create_app(Settings(app_env="test", internal_service_token="test-only-internal-token-32-characters-minimum", log_level="ERROR"))
    client = TestClient(app)
    payload = make_request().model_dump(mode="json")
    assert client.post("/_internal/v1/ai/ingestion/lectures/transcriptions", json=payload).status_code == 401
    response = client.post(
        "/_internal/v1/ai/ingestion/lectures/transcriptions",
        headers={"X-Internal-Service-Token": "test-only-internal-token-32-characters-minimum"},
        json=payload,
    )
    assert response.status_code == 503


def test_internal_transcription_route_calls_injected_runtime_only_after_service_auth():
    class FakeService:
        async def transcribe(self, body):
            return {
                "tenant_id": body.context.tenant_id,
                "course_id": body.context.course_id,
                "module_id": body.context.module_id,
                "lecture_id": body.context.lecture_id,
                "source_title": body.source_title,
                "source_classification": body.source_classification,
                "source_reference": body.source_reference,
                "source_sha256": "a" * 64,
                "audio_duration_seconds": 2,
                "transcript": "Synthetic transcript.",
                "model_id": "gemini-3.5-transcribe",
                "provider_input_tokens": 50,
            }

    class FakeRuntime:
        service = FakeService()

        async def close(self):
            return None

    runtime = FakeRuntime()
    settings = Settings(app_env="test", internal_service_token="test-only-internal-token-32-characters-minimum", log_level="ERROR")
    app = create_app(settings, transcription_runtime=runtime)
    client = TestClient(app)
    response = client.post(
        "/_internal/v1/ai/ingestion/lectures/transcriptions",
        headers={"X-Internal-Service-Token": "test-only-internal-token-32-characters-minimum"},
        json=make_request().model_dump(mode="json"),
    )
    assert response.status_code == 200
    assert response.json()["transcript"] == "Synthetic transcript."
