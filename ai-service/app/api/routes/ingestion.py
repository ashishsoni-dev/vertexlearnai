from __future__ import annotations

import base64
import binascii

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.security import require_internal_service
from app.ingestion.api_models import PrepareIngestionRequest, PreparedIngestionSummary
from app.ingestion.errors import IngestionError
from app.ingestion.service import prepare_ingestion


router = APIRouter(
    prefix="/_internal/v1/ai/ingestion",
    tags=["ai-ingestion"],
    dependencies=[Depends(require_internal_service)],
)


@router.post("/prepare", response_model=PreparedIngestionSummary)
async def prepare_synthetic_ingestion(body: PrepareIngestionRequest) -> PreparedIngestionSummary:
    """Extract and chunk one synthetic transcript in memory; never persists content."""
    try:
        source_bytes = base64.b64decode(body.source_bytes_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The synthetic ingestion fixture encoding is invalid.",
        ) from None

    if not source_bytes or len(source_bytes) > 1_048_576:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="The synthetic ingestion fixture exceeds the preparation limit.",
        )

    try:
        prepared = prepare_ingestion(
            source_bytes,
            body.file_name,
            body.provenance,
        )
    except IngestionError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=exc.safe_message,
        ) from None
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The synthetic ingestion fixture could not be prepared.",
        ) from None

    return PreparedIngestionSummary(
        job_id=prepared.job_id,
        source_hash=prepared.source_hash,
        source_type=prepared.source_type,
        classification=prepared.classification,
        mime_type=prepared.mime_type,
        segments_extracted=prepared.segments_extracted,
        characters_extracted=prepared.characters_extracted,
        chunks_prepared=len(prepared.chunks),
    )
