from __future__ import annotations

from sqlalchemy.dialects.postgresql.asyncpg import dialect as asyncpg_dialect

from app.db.schema import document_chunks


def test_sqlalchemy_vector_type_uses_text_binding_with_asyncpg() -> None:
    """The SQLAlchemy Vector binder emits text; do not install asyncpg's binary codec."""
    vector_type = document_chunks.c.embedding.type
    bind_processor = vector_type.bind_processor(asyncpg_dialect())

    assert bind_processor is not None
    bound_value = bind_processor([0.125] * 1536)
    assert isinstance(bound_value, str)
    assert bound_value.startswith("[")
    assert bound_value.endswith("]")
