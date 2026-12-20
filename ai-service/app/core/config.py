from datetime import datetime, timezone
from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Validated environment configuration for the private AI service."""

    model_config = SettingsConfigDict(
        env_prefix="AI_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,
    )

    app_env: Literal["development", "test", "production"] = "development"
    host: str = "127.0.0.1"
    port: int = Field(default=8100, ge=1, le=65535)
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    internal_service_token: SecretStr | None = None
    gemini_enabled: bool = False
    gemini_api_key: SecretStr | None = None
    gemini_embedding_model: Literal["gemini-embedding-2"] = "gemini-embedding-2"
    gemini_embedding_dimensions: Literal[1536] = 1536
    gemini_tutor_enabled: bool = False
    gemini_learning_tools_enabled: bool = False
    gemini_transcription_enabled: bool = False
    gemini_transcription_model: Literal["gemini-3.5-transcribe"] = "gemini-3.5-transcribe"
    gemini_transcription_timeout_seconds: int = Field(default=120, ge=1, le=300)
    gemini_tutor_model: Literal["gemini-3.8-flash"] = "gemini-3.8-flash"
    gemini_api_audience_18_plus_confirmed: bool = False
    gemini_tutor_data_boundary_confirmed: bool = False
    gemini_tutor_quota_scope_key: str | None = Field(default=None, min_length=1, max_length=128)
    gemini_tutor_rpm: int | None = Field(default=None, gt=0)
    gemini_tutor_tpm: int | None = Field(default=None, gt=0)
    gemini_tutor_rpd: int | None = Field(default=None, gt=0)
    gemini_tutor_quota_verified_at: datetime | None = None
    gemini_tutor_quota_valid_until: datetime | None = None
    gemini_tutor_quota_source_label: str | None = Field(default=None, min_length=1, max_length=160)
    gemini_transcription_quota_scope_key: str | None = Field(default=None, min_length=1, max_length=128)
    gemini_transcription_rpm: int | None = Field(default=None, gt=0)
    gemini_transcription_tpm: int | None = Field(default=None, gt=0)
    gemini_transcription_rpd: int | None = Field(default=None, gt=0)
    gemini_transcription_quota_verified_at: datetime | None = None
    gemini_transcription_quota_valid_until: datetime | None = None
    gemini_transcription_quota_source_label: str | None = Field(default=None, min_length=1, max_length=160)
    gemini_request_timeout_seconds: int = Field(default=15, ge=1, le=60)
    database_url: SecretStr | None = None
    gemini_quota_scope_key: str | None = Field(default=None, min_length=1, max_length=128)
    gemini_embedding_rpm: int | None = Field(default=None, gt=0)
    gemini_embedding_tpm: int | None = Field(default=None, gt=0)
    gemini_embedding_rpd: int | None = Field(default=None, gt=0)
    gemini_quota_verified_at: datetime | None = None
    gemini_quota_valid_until: datetime | None = None
    gemini_quota_source_label: str | None = Field(default=None, min_length=1, max_length=160)

    @model_validator(mode="after")
    def validate_gemini_configuration(self) -> "Settings":
        if self.gemini_enabled:
            if self.gemini_api_key is None or not self.gemini_api_key.get_secret_value().strip():
                raise ValueError("AI_GEMINI_API_KEY is required when AI_GEMINI_ENABLED=true")
            if self.database_url is None or not self.database_url.get_secret_value().strip():
                raise ValueError("AI_DATABASE_URL is required when AI_GEMINI_ENABLED=true")
            quota_values = (
                self.gemini_quota_scope_key,
                self.gemini_embedding_rpm,
                self.gemini_embedding_tpm,
                self.gemini_embedding_rpd,
                self.gemini_quota_verified_at,
                self.gemini_quota_valid_until,
                self.gemini_quota_source_label,
            )
            if any(value is None for value in quota_values):
                raise ValueError("A complete dashboard-verified AI Gemini quota snapshot is required")
            if (
                self.gemini_quota_verified_at.tzinfo is None
                or self.gemini_quota_verified_at.utcoffset() is None
                or self.gemini_quota_valid_until.tzinfo is None
                or self.gemini_quota_valid_until.utcoffset() is None
                or self.gemini_quota_valid_until <= self.gemini_quota_verified_at
            ):
                raise ValueError("Gemini quota verification timestamps must be timezone-aware and ordered")
            if not self.gemini_quota_source_label.strip():
                raise ValueError("AI_GEMINI_QUOTA_SOURCE_LABEL must not be blank")
        if self.gemini_learning_tools_enabled:
            if not self.gemini_enabled or self.gemini_api_key is None:
                raise ValueError("AI_GEMINI_ENABLED and AI_GEMINI_API_KEY are required when AI_GEMINI_LEARNING_TOOLS_ENABLED=true")
            if not self.gemini_api_audience_18_plus_confirmed:
                raise ValueError("AI_GEMINI_API_AUDIENCE_18_PLUS_CONFIRMED must be explicitly verified")
            if not self.gemini_tutor_data_boundary_confirmed:
                raise ValueError("AI_GEMINI_TUTOR_DATA_BOUNDARY_CONFIRMED must be explicitly verified")
            if self.database_url is None or not self.database_url.get_secret_value().strip():
                raise ValueError("AI_DATABASE_URL is required when AI_GEMINI_LEARNING_TOOLS_ENABLED=true")
            if any(value is None for value in (
                self.gemini_tutor_quota_scope_key,
                self.gemini_tutor_rpm,
                self.gemini_tutor_tpm,
                self.gemini_tutor_rpd,
                self.gemini_tutor_quota_verified_at,
                self.gemini_tutor_quota_valid_until,
                self.gemini_tutor_quota_source_label,
            )):
                raise ValueError("A dashboard-verified shared Gemini generation quota snapshot is required")
            if (
                self.gemini_tutor_quota_verified_at.tzinfo is None
                or self.gemini_tutor_quota_verified_at.utcoffset() is None
                or self.gemini_tutor_quota_valid_until.tzinfo is None
                or self.gemini_tutor_quota_valid_until.utcoffset() is None
                or self.gemini_tutor_quota_valid_until <= self.gemini_tutor_quota_verified_at
            ):
                raise ValueError("Shared Gemini generation quota timestamps must be timezone-aware and ordered")
            if not self.gemini_tutor_quota_source_label.strip():
                raise ValueError("AI_GEMINI_TUTOR_QUOTA_SOURCE_LABEL must not be blank")
        if self.gemini_transcription_enabled:
            if not self.gemini_enabled or self.gemini_api_key is None or self.database_url is None:
                raise ValueError("AI_GEMINI_ENABLED, AI_GEMINI_API_KEY and AI_DATABASE_URL are required when AI_GEMINI_TRANSCRIPTION_ENABLED=true")
            if not self.gemini_api_audience_18_plus_confirmed or not self.gemini_tutor_data_boundary_confirmed:
                raise ValueError("The Gemini age and Free Tier data-boundary confirmations are required for transcription")
            transcription_quota_values = (
                self.gemini_transcription_quota_scope_key,
                self.gemini_transcription_rpm,
                self.gemini_transcription_tpm,
                self.gemini_transcription_rpd,
                self.gemini_transcription_quota_verified_at,
                self.gemini_transcription_quota_valid_until,
                self.gemini_transcription_quota_source_label,
            )
            if any(value is None for value in transcription_quota_values):
                raise ValueError("A complete dashboard-verified Gemini transcription quota snapshot is required")
            if (
                self.gemini_transcription_quota_verified_at.tzinfo is None
                or self.gemini_transcription_quota_verified_at.utcoffset() is None
                or self.gemini_transcription_quota_valid_until.tzinfo is None
                or self.gemini_transcription_quota_valid_until.utcoffset() is None
                or self.gemini_transcription_quota_valid_until <= self.gemini_transcription_quota_verified_at
            ):
                raise ValueError("Gemini transcription quota timestamps must be timezone-aware and ordered")
            if not self.gemini_transcription_quota_source_label.strip():
                raise ValueError("AI_GEMINI_TRANSCRIPTION_QUOTA_SOURCE_LABEL must not be blank")
        if self.gemini_tutor_enabled:
            if not self.gemini_enabled:
                raise ValueError("AI_GEMINI_ENABLED must also be true for Tutor query embeddings")
            if not self.gemini_api_audience_18_plus_confirmed:
                raise ValueError("AI_GEMINI_API_AUDIENCE_18_PLUS_CONFIRMED must be explicitly verified")
            if not self.gemini_tutor_data_boundary_confirmed:
                raise ValueError("AI_GEMINI_TUTOR_DATA_BOUNDARY_CONFIRMED must be explicitly verified")
            tutor_quota_values = (
                self.gemini_tutor_quota_scope_key,
                self.gemini_tutor_rpm,
                self.gemini_tutor_tpm,
                self.gemini_tutor_rpd,
                self.gemini_tutor_quota_verified_at,
                self.gemini_tutor_quota_valid_until,
                self.gemini_tutor_quota_source_label,
            )
            if any(value is None for value in tutor_quota_values):
                raise ValueError("A dashboard-verified Tutor model quota snapshot is required")
            if (
                self.gemini_tutor_quota_verified_at.tzinfo is None
                or self.gemini_tutor_quota_verified_at.utcoffset() is None
                or self.gemini_tutor_quota_valid_until.tzinfo is None
                or self.gemini_tutor_quota_valid_until.utcoffset() is None
                or self.gemini_tutor_quota_valid_until <= self.gemini_tutor_quota_verified_at
            ):
                raise ValueError("Tutor quota timestamps must be timezone-aware and ordered")
            if not self.gemini_tutor_quota_source_label.strip():
                raise ValueError("AI_GEMINI_TUTOR_QUOTA_SOURCE_LABEL must not be blank")
        return self

    @property
    def service_auth_ready(self) -> bool:
        """Return whether a non-placeholder internal secret is configured."""
        if self.internal_service_token is None:
            return False

        token = self.internal_service_token.get_secret_value()
        normalized = token.strip().lower()
        placeholders = ("replace_", "change-me", "placeholder", "your-secret")
        return (
            len(token) >= 32
            and token == token.strip()
            and not any(marker in normalized for marker in placeholders)
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Load settings once per process; tests can construct Settings directly."""
    return Settings()


def build_gemini_embedding_quota_policy(settings: Settings, *, now: datetime | None = None):
    """Return a current verified policy, or None so callers fail closed."""
    from app.embeddings.models import QuotaLimits, QuotaPolicy

    required = (
        settings.gemini_quota_scope_key,
        settings.gemini_embedding_rpm,
        settings.gemini_embedding_tpm,
        settings.gemini_embedding_rpd,
        settings.gemini_quota_verified_at,
        settings.gemini_quota_valid_until,
        settings.gemini_quota_source_label,
    )
    if any(value is None for value in required):
        return None
    policy = QuotaPolicy(
        limits=QuotaLimits(
            rpm=settings.gemini_embedding_rpm,
            tpm=settings.gemini_embedding_tpm,
            rpd=settings.gemini_embedding_rpd,
        ),
        verified_at=settings.gemini_quota_verified_at,
        valid_until=settings.gemini_quota_valid_until,
        source_label=settings.gemini_quota_source_label,
        quota_scope_key=settings.gemini_quota_scope_key,
    )
    moment = now or datetime.now(timezone.utc)
    return policy if policy.is_current(moment) else None



def build_gemini_tutor_quota_policy(settings: Settings, *, now: datetime | None = None):
    """Return the current, separately verified Gemini Tutor model quota policy."""
    from app.embeddings.models import QuotaLimits, QuotaPolicy

    required = (
        settings.gemini_tutor_quota_scope_key,
        settings.gemini_tutor_rpm,
        settings.gemini_tutor_tpm,
        settings.gemini_tutor_rpd,
        settings.gemini_tutor_quota_verified_at,
        settings.gemini_tutor_quota_valid_until,
        settings.gemini_tutor_quota_source_label,
    )
    if any(value is None for value in required):
        return None
    policy = QuotaPolicy(
        provider="gemini",
        model_id=settings.gemini_tutor_model,
        limits=QuotaLimits(
            rpm=settings.gemini_tutor_rpm,
            tpm=settings.gemini_tutor_tpm,
            rpd=settings.gemini_tutor_rpd,
        ),
        verified_at=settings.gemini_tutor_quota_verified_at,
        valid_until=settings.gemini_tutor_quota_valid_until,
        source_label=settings.gemini_tutor_quota_source_label,
        quota_scope_key=settings.gemini_tutor_quota_scope_key,
    )
    moment = now or datetime.now(timezone.utc)
    return policy if policy.is_current(moment) else None


def build_gemini_transcription_quota_policy(settings: Settings, *, now: datetime | None = None):
    """Return the current, independently verified transcription-model quota policy."""
    from app.embeddings.models import QuotaLimits, QuotaPolicy

    required = (
        settings.gemini_transcription_quota_scope_key,
        settings.gemini_transcription_rpm,
        settings.gemini_transcription_tpm,
        settings.gemini_transcription_rpd,
        settings.gemini_transcription_quota_verified_at,
        settings.gemini_transcription_quota_valid_until,
        settings.gemini_transcription_quota_source_label,
    )
    if any(value is None for value in required):
        return None
    policy = QuotaPolicy(
        model_id=settings.gemini_transcription_model,
        limits=QuotaLimits(
            rpm=settings.gemini_transcription_rpm,
            tpm=settings.gemini_transcription_tpm,
            rpd=settings.gemini_transcription_rpd,
        ),
        verified_at=settings.gemini_transcription_quota_verified_at,
        valid_until=settings.gemini_transcription_quota_valid_until,
        source_label=settings.gemini_transcription_quota_source_label,
        quota_scope_key=settings.gemini_transcription_quota_scope_key,
    )
    moment = now or datetime.now(timezone.utc)
    return policy if policy.is_current(moment) else None
