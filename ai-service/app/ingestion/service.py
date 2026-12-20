from __future__ import annotations

import hashlib
import json

from app.ingestion.chunking import chunk_segments
from app.ingestion.extractors import extract_source_bytes
from app.ingestion.models import PreparedIngestion, SourceProvenance


def sha256_hex(source_bytes: bytes) -> str:
    return hashlib.sha256(source_bytes).hexdigest()


def build_ingestion_job_id(provenance: SourceProvenance, source_hash: str) -> str:
    """Stable BullMQ-safe job ID for repeated identical scoped source requests."""
    identity = {
        "tenant_id": str(provenance.tenant_id),
        "course_id": str(provenance.course_id),
        "lecture_id": str(provenance.lecture_id),
        "source_hash": source_hash,
    }
    encoded = json.dumps(identity, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return f"aiingest_{hashlib.sha256(encoded).hexdigest()[:48]}"


def prepare_ingestion(
    source_bytes: bytes,
    file_name: str,
    provenance: SourceProvenance,
    *,
    max_chunk_chars: int = 1_200,
    overlap_chars: int = 150,
) -> PreparedIngestion:
    """Extract and prepare source chunks in memory; no DB, file-store, or provider writes."""
    source_hash = sha256_hex(source_bytes)
    mime_type, segments = extract_source_bytes(source_bytes, file_name, provenance)
    chunks = chunk_segments(segments, max_chars=max_chunk_chars, overlap_chars=overlap_chars)
    return PreparedIngestion(
        job_id=build_ingestion_job_id(provenance, source_hash), source_hash=source_hash,
        tenant_id=provenance.tenant_id, course_id=provenance.course_id,
        module_id=provenance.module_id, lecture_id=provenance.lecture_id,
        source_type=provenance.source_type, classification=provenance.classification, source_title=provenance.source_title,
        mime_type=mime_type, source_reference=provenance.source_reference,
        segments_extracted=len(segments), characters_extracted=sum(len(item.text) for item in segments),
        chunks=chunks,
    )
