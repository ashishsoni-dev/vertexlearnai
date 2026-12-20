from app.core.config import Settings, build_gemini_embedding_quota_policy
from app.embeddings.errors import QuotaPolicyUnavailableError
from app.embeddings.models import QuotaPolicy


def require_current_quota_policy(settings: Settings) -> QuotaPolicy:
    policy = build_gemini_embedding_quota_policy(settings)
    if policy is None:
        raise QuotaPolicyUnavailableError()
    return policy
