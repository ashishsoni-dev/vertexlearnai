from __future__ import annotations

from sqlalchemy import and_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncConnection

from app.contracts.common import InternalRequestContext
from app.db.schema import document_chunks, lectures
from app.embeddings.models import EmbeddingVector
from app.retrieval.errors import RetrievalUnavailableError
from app.retrieval.models import RetrievedChunk


GEMINI_EMBEDDING_MODEL = "gemini-embedding-2"


def build_similarity_statement(
    context: InternalRequestContext,
    query_embedding: EmbeddingVector,
    *,
    top_k: int = 5,
):
    """Build a vector search with mandatory tenant and course predicates."""
    if top_k < 1 or top_k > 10:
        raise ValueError("top_k must be between 1 and 10")
    if query_embedding.model_id != GEMINI_EMBEDDING_MODEL:
        raise ValueError("Unsupported embedding model for retrieval")
    if not any(value != 0.0 for value in query_embedding.values):
        raise ValueError("Query embedding must be a non-zero vector")

    distance = document_chunks.c.embedding.cosine_distance(query_embedding.values)
    statement = (
        select(
            document_chunks.c.id.label("chunk_id"),
            document_chunks.c.lecture_id,
            lectures.c.title.label("lecture_title"),
            document_chunks.c.content,
            document_chunks.c.source_timestamp_seconds.label("timestamp_seconds"),
            document_chunks.c.source_page_number.label("page_number"),
            (1.0 - distance).label("similarity"),
        )
        .select_from(
            document_chunks.join(
                lectures,
                and_(
                    lectures.c.tenant_id == document_chunks.c.tenant_id,
                    lectures.c.module_id == document_chunks.c.module_id,
                    lectures.c.id == document_chunks.c.lecture_id,
                ),
            )
        )
        .where(
            document_chunks.c.tenant_id == context.tenant_id,
            document_chunks.c.course_id == context.course_id,
            document_chunks.c.embedding.is_not(None),
            document_chunks.c.embedding_model == query_embedding.model_id,
        )
    )
    if context.module_id is not None:
        statement = statement.where(document_chunks.c.module_id == context.module_id)
    if context.lecture_id is not None:
        statement = statement.where(document_chunks.c.lecture_id == context.lecture_id)

    return statement.order_by(
        distance.asc(),
        document_chunks.c.lecture_id.asc(),
        document_chunks.c.chunk_index.asc(),
    ).limit(top_k)


async def search_course_chunks(
    connection: AsyncConnection,
    context: InternalRequestContext,
    query_embedding: EmbeddingVector,
    *,
    top_k: int = 5,
) -> list[RetrievedChunk]:
    """Execute tenant/course-filtered cosine similarity search."""
    statement = build_similarity_statement(context, query_embedding, top_k=top_k)
    try:
        result = await connection.execute(statement)
        return [RetrievedChunk.model_validate(row) for row in result.mappings().all()]
    except SQLAlchemyError as exc:
        raise RetrievalUnavailableError() from exc
