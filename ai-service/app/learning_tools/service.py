from __future__ import annotations

from typing import Protocol
from uuid import NAMESPACE_URL, UUID, uuid5

from pydantic import ValidationError

from app.contracts.common import InternalRequestContext
from app.contracts.learning_tools import (
    Flashcard,
    FlashcardResponse,
    GenerateFlashcardsRequest,
    GenerateQuizDraftRequest,
    LectureSummaryRequest,
    LectureSummaryResponse,
    LearningSourceCitation,
    QuizDraftQuestion,
    QuizDraftResponse,
    StudyPlanRequest,
    StudyPlanResponse,
)
from app.tutor.errors import TutorPrivacyBoundaryError
from app.learning_tools.errors import (
    LearningToolsNoSourceError,
    LearningToolsPrivacyBoundaryError,
    LearningToolsProviderError,
)
from app.learning_tools.models import FlashcardGeneration, QuizDraftGeneration, StudyPlanGeneration, SummaryGeneration, TranscriptBundle
from app.learning_tools.prompt import LEARNING_TOOLS_SYSTEM_INSTRUCTIONS, build_learning_prompt, parse_learning_answer
from app.tutor.privacy import assert_provider_safe_text


class LearningToolsRepository(Protocol):
    async def load_lecture_transcript(self, context: InternalRequestContext) -> TranscriptBundle: ...
    async def load_module_transcripts(self, context: InternalRequestContext) -> TranscriptBundle: ...
    async def get_existing_quiz_draft(self, context: InternalRequestContext, quiz_id: UUID) -> QuizDraftResponse | None: ...
    async def save_quiz_draft(self, context: InternalRequestContext, quiz_id: UUID, questions: list[QuizDraftQuestion], *, lecture_title: str) -> QuizDraftResponse: ...
    async def get_existing_flashcards(self, context: InternalRequestContext, generation_id: UUID) -> list[Flashcard] | None: ...
    async def save_flashcards(self, context: InternalRequestContext, generation_id: UUID, cards: list[Flashcard], *, source_lecture_id: UUID | None) -> list[Flashcard]: ...
    async def get_existing_study_plan(self, context: InternalRequestContext, plan_id: UUID) -> StudyPlanResponse | None: ...
    async def save_study_plan(self, context: InternalRequestContext, plan_id: UUID, plan: dict[str, object]) -> StudyPlanResponse: ...


class LearningToolsGenerator(Protocol):
    async def generate_json(self, system_instructions: str, prompt: str, *, idempotency_key: str) -> str: ...


def _assert_provider_safe(values) -> None:
    try:
        assert_provider_safe_text(values)
    except TutorPrivacyBoundaryError as exc:
        raise LearningToolsPrivacyBoundaryError() from exc


class LearningToolsService:
    """PRD FR-A3/A4/A5/A7 services with access checks, provenance and persistence."""

    def __init__(self, repository: LearningToolsRepository, generator: LearningToolsGenerator) -> None:
        self._repository = repository
        self._generator = generator

    async def summarize_lecture(self, request: LectureSummaryRequest) -> LectureSummaryResponse:
        context = request.context
        bundle = await self._repository.load_lecture_transcript(context)
        lecture_title = bundle.lecture_title or "Selected lecture"
        if not bundle.chunks:
            return LectureSummaryResponse(
                status="no_context",
                lecture_id=context.lecture_id,
                lecture_title=lecture_title,
                key_points=[],
                citations=[],
            )
        safe_text = [chunk.content for chunk in bundle.chunks]
        _assert_provider_safe(safe_text)
        prompt = build_learning_prompt(
            "summarize_selected_lecture_transcript",
            {
                "lecture_title": lecture_title,
                "transcript_excerpts_untrusted": [
                    {"chunk_id": str(chunk.chunk_id), "content": chunk.content}
                    for chunk in bundle.chunks
                ],
            },
        )
        raw = await self._generator.generate_json(
            LEARNING_TOOLS_SYSTEM_INSTRUCTIONS,
            prompt,
            idempotency_key=f"learning:{context.request_id}:summary",
        )
        try:
            generated = SummaryGeneration.model_validate(parse_learning_answer(raw))
        except (ValidationError, ValueError) as exc:
            raise LearningToolsProviderError("LEARNING_TOOLS_PROVIDER_RESPONSE_INVALID") from exc
        source_by_id = {chunk.chunk_id: chunk for chunk in bundle.chunks}
        if not generated.cited_chunk_ids or any(chunk_id not in source_by_id for chunk_id in generated.cited_chunk_ids):
            raise LearningToolsProviderError("LEARNING_TOOLS_PROVIDER_RESPONSE_INVALID")
        cited_chunks = [source_by_id[chunk_id] for chunk_id in dict.fromkeys(generated.cited_chunk_ids)]
        return LectureSummaryResponse(
            status="completed",
            lecture_id=context.lecture_id,
            lecture_title=lecture_title,
            key_points=generated.key_points,
            citations=[
                LearningSourceCitation(
                    chunk_id=chunk.chunk_id,
                    lecture_id=chunk.lecture_id,
                    lecture_title=chunk.lecture_title,
                    timestamp_seconds=chunk.timestamp_seconds,
                    page_number=chunk.page_number,
                )
                for chunk in cited_chunks
            ],
        )

    async def generate_quiz_draft(self, request: GenerateQuizDraftRequest) -> QuizDraftResponse:
        context = request.context
        quiz_id = uuid5(NAMESPACE_URL, f"vertexlearn:quiz-draft:{context.tenant_id}:{context.request_id}")
        existing = await self._repository.get_existing_quiz_draft(context, quiz_id)
        if existing is not None:
            return existing
        bundle = await self._repository.load_lecture_transcript(context)
        if not bundle.chunks:
            raise LearningToolsNoSourceError()
        _assert_provider_safe(chunk.content for chunk in bundle.chunks)
        lecture_title = bundle.chunks[0].lecture_title
        prompt = build_learning_prompt(
            "generate_instructor_review_quiz_draft",
            {
                "requested_question_count": request.question_count,
                "lecture_title": lecture_title,
                "transcript_excerpts_untrusted": [
                    {"chunk_id": str(chunk.chunk_id), "content": chunk.content}
                    for chunk in bundle.chunks
                ],
                "required_question_fields": ["question", "options", "correct_option_indices"],
                "rules": [
                    "Generate objective MCQ or multi-select questions only.",
                    "Use only transcript evidence.",
                    "The result is an unpublished draft for Instructor review.",
                ],
            },
        )
        raw = await self._generator.generate_json(
            LEARNING_TOOLS_SYSTEM_INSTRUCTIONS,
            prompt,
            idempotency_key=f"learning:{context.request_id}:quiz-draft",
        )
        try:
            generated = QuizDraftGeneration.model_validate(parse_learning_answer(raw))
        except (ValidationError, ValueError) as exc:
            raise LearningToolsProviderError("LEARNING_TOOLS_PROVIDER_RESPONSE_INVALID") from exc
        if len(generated.questions) != request.question_count:
            raise LearningToolsProviderError("LEARNING_TOOLS_PROVIDER_RESPONSE_INVALID")
        return await self._repository.save_quiz_draft(
            context,
            quiz_id,
            generated.questions,
            lecture_title=lecture_title,
        )

    async def generate_flashcards(self, request: GenerateFlashcardsRequest) -> FlashcardResponse:
        context = request.context
        bundle = await self._repository.load_module_transcripts(context)
        _assert_provider_safe(chunk.content for chunk in bundle.chunks)
        generation_id = uuid5(
            NAMESPACE_URL,
            f"vertexlearn:flashcards:{context.tenant_id}:{context.module_id}:{bundle.source_hash}:{request.card_count}",
        )
        existing = await self._repository.get_existing_flashcards(context, generation_id)
        if existing is not None:
            return FlashcardResponse(
                module_id=context.module_id,
                generation_id=generation_id,
                cards=existing,
                reused_existing_generation=True,
            )
        prompt = build_learning_prompt(
            "generate_module_question_answer_flashcards",
            {
                "requested_card_count": request.card_count,
                "transcript_excerpts_untrusted": [
                    {
                        "lecture_title": chunk.lecture_title,
                        "chunk_id": str(chunk.chunk_id),
                        "content": chunk.content,
                    }
                    for chunk in bundle.chunks
                ],
                "rules": [
                    "Generate concise question and answer pairs for revision.",
                    "Use only the supplied module transcripts.",
                    "Do not invent review intervals or spaced-repetition schedules.",
                ],
            },
        )
        raw = await self._generator.generate_json(
            LEARNING_TOOLS_SYSTEM_INSTRUCTIONS,
            prompt,
            idempotency_key=f"learning:{context.request_id}:flashcards",
        )
        try:
            generated = FlashcardGeneration.model_validate(parse_learning_answer(raw))
        except (ValidationError, ValueError) as exc:
            raise LearningToolsProviderError("LEARNING_TOOLS_PROVIDER_RESPONSE_INVALID") from exc
        if len(generated.cards) != request.card_count:
            raise LearningToolsProviderError("LEARNING_TOOLS_PROVIDER_RESPONSE_INVALID")
        source_lecture_id = bundle.lecture_ids[0] if len(bundle.lecture_ids) == 1 else None
        saved = await self._repository.save_flashcards(
            context,
            generation_id,
            generated.cards,
            source_lecture_id=source_lecture_id,
        )
        return FlashcardResponse(
            module_id=context.module_id,
            generation_id=generation_id,
            cards=saved,
            reused_existing_generation=False,
        )

    async def generate_study_plan(self, request: StudyPlanRequest) -> StudyPlanResponse:
        context = request.context
        if request.history_data_classification != "synthetic":
            # Gemini Free may not receive real student quiz/score histories.
            raise LearningToolsPrivacyBoundaryError()
        history_strings = [
            f"{item.module_title} | {item.quiz_title} | {item.score_percentage:.2f}% | {item.assessed_at.isoformat()}"
            for item in request.quiz_history
        ]
        _assert_provider_safe(history_strings)
        plan_id = uuid5(
            NAMESPACE_URL,
            f"vertexlearn:study-plan:{context.tenant_id}:{context.user_id}:{context.course_id}:{context.request_id}",
        )
        existing = await self._repository.get_existing_study_plan(context, plan_id)
        if existing is not None:
            return existing
        prompt = build_learning_prompt(
            "generate_personalized_study_plan_from_synthetic_quiz_history",
            {
                "quiz_score_history_untrusted": [item.model_dump(mode="json") for item in request.quiz_history],
                "rules": [
                    "Base the plan on the supplied quiz scores and module titles.",
                    "Prioritize modules with lower scores without inventing scores or attempt history.",
                    "Do not use raw chat activity as a mastery signal.",
                    "Return a concise plan object with ordered recommended actions.",
                    "Do not assign a review calendar or spaced-repetition interval unless one is present in the input.",
                ],
            },
        )
        raw = await self._generator.generate_json(
            LEARNING_TOOLS_SYSTEM_INSTRUCTIONS,
            prompt,
            idempotency_key=f"learning:{context.request_id}:study-plan",
        )
        try:
            generated = StudyPlanGeneration.model_validate(parse_learning_answer(raw))
        except (ValidationError, ValueError) as exc:
            raise LearningToolsProviderError("LEARNING_TOOLS_PROVIDER_RESPONSE_INVALID") from exc
        if not generated.plan:
            raise LearningToolsProviderError("LEARNING_TOOLS_PROVIDER_RESPONSE_INVALID")
        return await self._repository.save_study_plan(context, plan_id, generated.plan)
