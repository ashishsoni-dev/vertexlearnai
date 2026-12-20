from __future__ import annotations

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from app.contracts.common import InternalRequestContext
from app.embeddings.models import EmbeddingVector
from app.retrieval.authorization import assert_course_read_access
from app.retrieval.errors import CourseAccessDeniedError, RetrievalUnavailableError
from app.retrieval.models import RetrievedChunk
from app.retrieval.repository import search_course_chunks


class PostgresCourseRetriever:
    """Authorize the actor, then search vectors inside the same read transaction."""

    def __init__(self, engine: AsyncEngine) -> None:
        self._engine = engine

    async def retrieve(
        self,
        context: InternalRequestContext,
        query_embedding: EmbeddingVector,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        try:
            async with self._engine.begin() as connection:
                await assert_course_read_access(connection, context)
                return await search_course_chunks(
                    connection,
                    context,
                    query_embedding,
                    top_k=top_k,
                )
        except CourseAccessDeniedError:
            raise
        except RetrievalUnavailableError:
            raise
        except SQLAlchemyError as exc:
            raise RetrievalUnavailableError() from exc
