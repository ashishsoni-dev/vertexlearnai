from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_liveness_is_available_without_service_token() -> None:
    client = TestClient(create_app(Settings(app_env="test", _env_file=None)))

    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_readiness_fails_closed_when_service_token_is_missing() -> None:
    # P4 test setup injects AI_INTERNAL_SERVICE_TOKEN for service-to-service
    # tests. Explicitly override it to test the unconfigured readiness path.
    settings = Settings(
        app_env="test",
        _env_file=None,
        internal_service_token=None,
    )
    client = TestClient(create_app(settings))

    response = client.get("/ready")

    assert response.status_code == 503
    assert response.json()["detail"] == "AI service is not ready."


def test_readiness_passes_with_valid_service_token(client: TestClient) -> None:
    response = client.get("/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ready"}


def test_production_disables_interactive_api_docs() -> None:
    settings = Settings(
        app_env="production",
        internal_service_token="production-test-token-which-is-long-enough-123",
    )
    client = TestClient(create_app(settings))

    assert client.get("/openapi.json").status_code == 404
    assert client.get("/docs").status_code == 404
