from fastapi import APIRouter, HTTPException, Request, status


router = APIRouter(tags=["health"])


@router.get("/health", summary="Liveness check")
async def health() -> dict[str, str]:
    """Confirm that the process can answer HTTP requests."""
    return {"status": "ok"}


@router.get("/ready", summary="Readiness check")
async def ready(request: Request) -> dict[str, str]:
    """Report readiness only when internal authentication is configured."""
    if not request.app.state.settings.service_auth_ready:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI service is not ready.",
        )

    return {"status": "ready"}
