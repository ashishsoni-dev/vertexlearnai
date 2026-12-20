from __future__ import annotations

from typing import Protocol
from uuid import UUID

from app.contracts.common import ExplanationMode, InternalRequestContext
from app.embeddings.models import EmbeddingVector
from app.retrieval.errors import CourseAccessDeniedError
from app.retrieval.models import RetrievedChunk
from app.retrieval.service import PostgresCourseRetriever
from app.tutor.errors import TutorCitationIntegrityError
from app.tutor.models import TutorAnswer, TutorGeneration, TutorHistoryMessage
from app.tutor.privacy import assert_provider_safe_text
from app.tutor.prompt import SYSTEM_INSTRUCTIONS, build_tutor_prompt


NO_CONTEXT_REPLY = (
    "I couldn't find relevant information in the course materials available to you. "
    "Try asking about a specific lesson or topic from this course."
)


class QueryEmbedder(Protocol):
    async def embed_query(self, query: str) -> EmbeddingVector: ...


class TutorAnswerGenerator(Protocol):
    async def generate(
        self,
        system_instructions: str,
        prompt: str,
        *,
        idempotency_key: str,
    ) -> TutorGeneration: ...


class CourseTutorService:
    """Course-grounded tutor orchestration with strict citation validation."""

    def __init__(
        self,
        query_embedder: QueryEmbedder,
        retriever: PostgresCourseRetriever,
        answer_generator: TutorAnswerGenerator,
    ) -> None:
        self._query_embedder = query_embedder
        self._retriever = retriever
        self._answer_generator = answer_generator

    async def answer(
        self,
        context: InternalRequestContext,
        question: str,
        mode: ExplanationMode,
        *,
        history: list[TutorHistoryMessage] | None = None,
        idempotency_key: str,
    ) -> TutorAnswer:
        if context.role == "admin":
            raise CourseAccessDeniedError("Course access is not authorized for this AI operation.")
        normalized_question = question.strip()
        if not normalized_question:
            raise ValueError("question must not be blank")
        conversation = history or []
        assert_provider_safe_text([normalized_question, *(item.content for item in conversation)])

        query_vector = await self._query_embedder.embed_query(normalized_question)
        retrieved = await self._retriever.retrieve(context, query_vector, top_k=5)
        if not retrieved:
            return TutorAnswer(reply=NO_CONTEXT_REPLY, sources=[], mode=mode, no_context=True)
        assert_provider_safe_text(item.content for item in retrieved)

        prompt = build_tutor_prompt(normalized_question, mode, retrieved, conversation)
        generated = await self._answer_generator.generate(
            SYSTEM_INSTRUCTIONS,
            prompt,
            idempotency_key=idempotency_key,
        )
        if generated.no_context:
            return TutorAnswer(reply=NO_CONTEXT_REPLY, sources=[], mode=mode, no_context=True)

        source_by_id = {item.chunk_id: item for item in retrieved}
        cited_ids = list(dict.fromkeys(generated.cited_chunk_ids))
        if not cited_ids or any(chunk_id not in source_by_id for chunk_id in cited_ids):
            raise TutorCitationIntegrityError()

        citations = [
            source_by_id[chunk_id]
            for chunk_id in cited_ids
        ]
        return TutorAnswer(
            reply=generated.answer,
            sources=[
                {
                    "chunk_id": item.chunk_id,
                    "lecture_id": item.lecture_id,
                    "lecture_title": item.lecture_title,
                    "timestamp_seconds": item.timestamp_seconds,
                    "page_number": item.page_number,
                }
                for item in citations
            ],
            mode=mode,
            no_context=False,
        )
