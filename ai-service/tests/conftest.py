import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture
def service_token() -> str:
    return "test-only-internal-token-32-characters-minimum"


@pytest.fixture
def app(service_token: str):
    settings = Settings(
        app_env="test",
        internal_service_token=service_token,
        log_level="ERROR",
    )
    return create_app(settings)


@pytest.fixture
def client(app) -> TestClient:
    return TestClient(app)
