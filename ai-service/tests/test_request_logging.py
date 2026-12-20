import json
import logging

from fastapi.testclient import TestClient


def test_request_id_is_echoed_and_safe_metadata_is_logged(client: TestClient, caplog) -> None:
    caplog.set_level(logging.INFO, logger="vertexlearn.ai.http")
    supplied_id = "phase3-test-001"

    response = client.get("/health", headers={"X-Request-ID": supplied_id})

    assert response.status_code == 200
    assert response.headers["X-Request-ID"] == supplied_id

    record = next(record for record in caplog.records if record.name == "vertexlearn.ai.http")
    assert record.event == "http_request"
    assert record.request_id == supplied_id
    assert record.route == "/health"
    assert record.status_code == 200
    assert not hasattr(record, "prompt")
    assert not hasattr(record, "service_token")


def test_invalid_request_id_is_replaced(client: TestClient) -> None:
    response = client.get("/health", headers={"X-Request-ID": "bad\nrequest-id"})

    assert response.status_code == 200
    request_id = response.headers["X-Request-ID"]
    assert 1 <= len(request_id) <= 64
    assert all(character.isalnum() or character in "._-" for character in request_id)


def test_json_formatter_uses_safe_allowlist() -> None:
    from app.core.logging import JsonLogFormatter

    record = logging.LogRecord(
        name="test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="request complete",
        args=(),
        exc_info=None,
    )
    record.event = "http_request"
    record.request_id = "safe-id"
    record.secret = "must-not-be-logged"

    formatted = JsonLogFormatter().format(record)
    payload = json.loads(formatted)

    assert payload["event"] == "http_request"
    assert payload["request_id"] == "safe-id"
    assert "secret" not in payload
    assert "must-not-be-logged" not in formatted


def test_unhandled_errors_return_generic_response_without_error_details(app) -> None:
    from fastapi import APIRouter

    router = APIRouter()

    @router.get("/_test/unsafe-error")
    async def unsafe_error():
        raise RuntimeError("sensitive prompt and token must never be returned")

    app.include_router(router)
    client = TestClient(app)
    response = client.get("/_test/unsafe-error")

    assert response.status_code == 500
    assert response.json()["detail"] == "Internal server error"
    assert "sensitive prompt" not in response.text
    assert response.headers.get("X-Request-ID") == response.json()["request_id"]
