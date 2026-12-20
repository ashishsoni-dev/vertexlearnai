import hmac

from fastapi import Header, HTTPException, Request, status

from app.core.config import Settings


async def require_internal_service(
    request: Request,
    service_token: str | None = Header(default=None, alias="X-Internal-Service-Token"),
) -> None:
    """Authenticate a trusted server-to-server caller using a shared secret."""
    settings: Settings = request.app.state.settings

    if not settings.service_auth_ready or settings.internal_service_token is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Internal service authentication is not configured.",
        )

    if service_token is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Valid internal service credentials are required.",
        )

    expected = settings.internal_service_token.get_secret_value()
    if not hmac.compare_digest(service_token, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Valid internal service credentials are required.",
        )
