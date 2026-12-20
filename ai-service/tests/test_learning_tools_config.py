import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_learning_tools_provider_defaults_to_disabled():
    settings = Settings(app_env="test", _env_file=None)
    assert settings.gemini_learning_tools_enabled is False


def test_learning_tools_cannot_enable_without_shared_provider_and_quota_gates():
    with pytest.raises(ValidationError):
        Settings(app_env="test", gemini_learning_tools_enabled=True, _env_file=None)
