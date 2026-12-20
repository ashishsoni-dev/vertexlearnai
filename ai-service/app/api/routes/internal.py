from fastapi import APIRouter, Depends

from app.core.security import require_internal_service


router = APIRouter(prefix="/_internal/v1", tags=["internal"])


@router.get("/ping", dependencies=[Depends(require_internal_service)])
async def internal_ping() -> dict[str, str]:
    """Verify the private Express-to-FastAPI authentication boundary."""
    return {"status": "authenticated"}
