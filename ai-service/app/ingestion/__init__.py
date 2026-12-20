"""Local, policy-gated document extraction and ingestion preparation."""

from app.ingestion.models import PreparedIngestion, SourceProvenance
from app.ingestion.service import prepare_ingestion

__all__ = ["PreparedIngestion", "SourceProvenance", "prepare_ingestion"]
