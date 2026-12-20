from app.db import schema
from app.embeddings import vector_repository


def test_vector_repository_has_quota_bucket_mapping_for_atomic_settlement() -> None:
    assert schema.provider_quota_buckets.name == "provider_quota_buckets"
    assert vector_repository.provider_quota_buckets is schema.provider_quota_buckets
