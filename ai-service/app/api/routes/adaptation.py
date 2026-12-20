from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.adaptation.errors import AdaptationError
from app.contracts.adaptation import EmbeddingRecommendationsRequest, ModuleMasteryRequest
from app.adaptation.models import EmbeddingRecommendationsResponse, ModuleMasteryResponse
from app.core.security import require_internal_service
from app.retrieval.errors import CourseAccessDeniedError


router = APIRouter(
    prefix="/_internal/v1/ai/adaptation",
    tags=["ai-adaptation"],
    dependencies=[Depends(require_internal_service)],
)


def _runtime(request: Request):
    runtime = getattr(request.app.state, "adaptation_runtime", None)
    if runtime is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Learning adaptation is not configured safely.",
        )
    return runtime


@router.post("/module-mastery", response_model=ModuleMasteryResponse)
async def get_module_mastery(body: ModuleMasteryRequest, request: Request):
    try:
        return await _runtime(request).service.get_module_mastery(body.context)
    except CourseAccessDeniedError:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Course access is not authorized.") from None
    except AdaptationError:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Learning adaptation is temporarily unavailable.") from None


@router.post("/embedding-recommendations", response_model=EmbeddingRecommendationsResponse)
async def get_embedding_recommendations(body: EmbeddingRecommendationsRequest, request: Request):
    try:
        return await _runtime(request).service.get_embedding_recommendations(body.context, top_k=body.top_k)
    except CourseAccessDeniedError:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Course access is not authorized.") from None
    except AdaptationError:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Embedding recommendations are temporarily unavailable.") from None
