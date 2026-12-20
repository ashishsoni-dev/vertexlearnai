from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_internal_endpoint_rejects_missing_token(client: TestClient) -> None:
    response = client.get("/_internal/v1/ping")

    assert response.status_code == 401


def test_internal_endpoint_rejects_invalid_token(client: TestClient) -> None:
    response = client.get(
        "/_internal/v1/ping",
        headers={"X-Internal-Service-Token": "incorrect-token"},
    )

    assert response.status_code == 401
    assert "incorrect-token" not in response.text


def test_internal_endpoint_accepts_configured_token(client: TestClient, service_token: str) -> None:
    response = client.get(
        "/_internal/v1/ping",
        headers={"X-Internal-Service-Token": service_token},
    )

    assert response.status_code == 200
    assert response.json() == {"status": "authenticated"}


def test_internal_endpoint_fails_closed_when_token_is_not_configured() -> None:
    # P4 test setup intentionally provides an ambient internal-service token.
    # Override it explicitly so this test proves the unconfigured fail-closed path.
    unconfigured_settings = Settings(
        app_env="test",
        _env_file=None,
        internal_service_token=None,
    )
    client = TestClient(create_app(unconfigured_settings))

    response = client.get("/_internal/v1/ping")

    assert response.status_code == 503


def test_placeholder_or_short_tokens_do_not_mark_service_ready() -> None:
    short = Settings(app_env="test", internal_service_token="too-short")
    placeholder = Settings(
        app_env="test",
        internal_service_token="REPLACE_WITH_A_RANDOM_SECRET_OF_AT_LEAST_32_CHARACTERS",
    )

    assert short.service_auth_ready is False
    assert placeholder.service_auth_ready is False
