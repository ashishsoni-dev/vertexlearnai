from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from uuid import NAMESPACE_URL, UUID, uuid5

from sqlalchemy import and_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from app.contracts.common import InternalRequestContext
from app.contracts.learning_tools import Flashcard, QuizDraftQuestion, QuizDraftResponse, StudyPlanResponse
from app.db.schema import (
    document_chunks,
    flashcards,
    lectures,
    modules,
    quiz_options,
    quiz_questions,
    quizzes,
    study_plans,
)
from app.learning_tools.errors import LearningToolsNoSourceError, LearningToolsPersistenceError, LearningToolsPrivacyBoundaryError
from app.learning_tools.models import TranscriptBundle, TranscriptChunk
from app.retrieval.authorization import assert_course_read_access
from app.retrieval.errors import CourseAccessDeniedError


_ALLOWED_CLASSIFICATIONS = {"synthetic", "public", "licensed"}


class PostgresLearningToolsRepository:
    """Tenant/course-scoped learning-resource data access; it never owns DDL."""

    def __init__(self, engine: AsyncEngine) -> None:
        self._engine = engine

    @staticmethod
    async def _assert_module_course_scope(connection, context: InternalRequestContext) -> None:
        """Ensure module_id is a child of the same trusted tenant/course pair."""
        if context.module_id is None:
            raise CourseAccessDeniedError()
        result = await connection.execute(
            select(modules.c.id).where(
                modules.c.tenant_id == context.tenant_id,
                modules.c.course_id == context.course_id,
                modules.c.id == context.module_id,
            ).limit(1)
        )
        if result.first() is None:
            raise CourseAccessDeniedError()

    async def load_lecture_transcript(self, context: InternalRequestContext) -> TranscriptBundle:
        if context.module_id is None or context.lecture_id is None:
            raise CourseAccessDeniedError()
        try:
            async with self._engine.connect() as connection:
                await assert_course_read_access(connection, context)
                await self._assert_module_course_scope(connection, context)
                lecture_row = (
                    await connection.execute(
                        select(lectures.c.id, lectures.c.title, lectures.c.module_id).where(
                            lectures.c.tenant_id == context.tenant_id,
                            lectures.c.id == context.lecture_id,
                            lectures.c.module_id == context.module_id,
                        ).limit(1)
                    )
                ).mappings().one_or_none()
                if lecture_row is None:
                    raise CourseAccessDeniedError()
                rows = await self._load_chunk_rows(
                    connection, context, module_id=context.module_id, lecture_id=context.lecture_id
                )
            if not rows:
                return TranscriptBundle(
                    module_id=context.module_id,
                    chunks=(),
                    source_hash="",
                    lecture_ids=(context.lecture_id,),
                    lecture_title=lecture_row["title"],
                )
            return self._build_bundle(context.module_id, rows, lecture_title=lecture_row["title"])
        except (CourseAccessDeniedError, LearningToolsNoSourceError, LearningToolsPrivacyBoundaryError):
            raise
        except SQLAlchemyError as exc:
            raise LearningToolsPersistenceError() from exc

    async def load_module_transcripts(self, context: InternalRequestContext) -> TranscriptBundle:
        if context.module_id is None:
            raise CourseAccessDeniedError()
        try:
            async with self._engine.connect() as connection:
                await assert_course_read_access(connection, context)
                module_row = (
                    await connection.execute(
                        select(modules.c.id).where(
                            modules.c.tenant_id == context.tenant_id,
                            modules.c.course_id == context.course_id,
                            modules.c.id == context.module_id,
                        ).limit(1)
                    )
                ).first()
                if module_row is None:
                    raise CourseAccessDeniedError()
                rows = await self._load_chunk_rows(connection, context, module_id=context.module_id)
            return self._build_bundle(context.module_id, rows)
        except (CourseAccessDeniedError, LearningToolsNoSourceError, LearningToolsPrivacyBoundaryError):
            raise
        except SQLAlchemyError as exc:
            raise LearningToolsPersistenceError() from exc

    async def _load_chunk_rows(self, connection, context, *, module_id: UUID, lecture_id: UUID | None = None):
        statement = (
            select(
                document_chunks.c.id.label("chunk_id"),
                document_chunks.c.lecture_id,
                lectures.c.title.label("lecture_title"),
                document_chunks.c.content,
                document_chunks.c.source_timestamp_seconds.label("timestamp_seconds"),
                document_chunks.c.source_page_number.label("page_number"),
                document_chunks.c.source_hash,
                document_chunks.c.source_metadata,
                document_chunks.c.chunk_index,
                document_chunks.c.created_at,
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
                document_chunks.c.module_id == module_id,
                document_chunks.c.source_type == "lecture_transcript",
            )
        )
        if lecture_id is not None:
            statement = statement.where(document_chunks.c.lecture_id == lecture_id)
        result = await connection.execute(
            statement.order_by(lectures.c.order_index.asc(), document_chunks.c.created_at.desc(), document_chunks.c.chunk_index.asc())
        )
        return result.mappings().all()

    @staticmethod
    def _build_bundle(module_id: UUID, rows, *, lecture_title: str | None = None) -> TranscriptBundle:
        if not rows:
            raise LearningToolsNoSourceError()
        # Keep only the most recently ingested source version for each lecture.
        latest_by_lecture: dict[UUID, tuple[datetime, str]] = {}
        for row in rows:
            key = row["lecture_id"]
            created_at = row["created_at"]
            existing = latest_by_lecture.get(key)
            if existing is None or created_at > existing[0]:
                latest_by_lecture[key] = (created_at, row["source_hash"])

        selected = [
            row for row in rows
            if latest_by_lecture[row["lecture_id"]][1] == row["source_hash"]
        ]
        chunks: list[TranscriptChunk] = []
        for row in selected:
            metadata = row["source_metadata"] or {}
            classification = metadata.get("classification")
            if classification not in _ALLOWED_CLASSIFICATIONS or metadata.get("confidential") is True or metadata.get("is_confidential") is True:
                raise LearningToolsPrivacyBoundaryError()
            chunks.append(
                TranscriptChunk(
                    chunk_id=row["chunk_id"],
                    lecture_id=row["lecture_id"],
                    lecture_title=row["lecture_title"],
                    content=row["content"],
                    timestamp_seconds=row["timestamp_seconds"],
                    page_number=row["page_number"],
                    source_hash=row["source_hash"],
                    classification=classification,
                )
            )
        if not chunks:
            raise LearningToolsNoSourceError()
        combined_hash = hashlib.sha256(
            "|".join(sorted({item.source_hash for item in chunks})).encode("utf-8")
        ).hexdigest()
        return TranscriptBundle(
            module_id=module_id,
            chunks=tuple(chunks),
            source_hash=combined_hash,
            lecture_ids=tuple(dict.fromkeys(item.lecture_id for item in chunks)),
            lecture_title=lecture_title or chunks[0].lecture_title,
        )

    async def get_existing_quiz_draft(
        self, context: InternalRequestContext, quiz_id: UUID
    ) -> QuizDraftResponse | None:
        if context.role != "instructor" or context.module_id is None:
            raise CourseAccessDeniedError()
        try:
            async with self._engine.connect() as connection:
                await assert_course_read_access(connection, context)
                await self._assert_module_course_scope(connection, context)
                quiz_row = (
                    await connection.execute(
                        select(quizzes.c.id, quizzes.c.is_published).where(
                            quizzes.c.tenant_id == context.tenant_id,
                            quizzes.c.module_id == context.module_id,
                            quizzes.c.id == quiz_id,
                            quizzes.c.is_ai_generated.is_(True),
                            quizzes.c.is_published.is_(False),
                            quizzes.c.generated_from_lecture_id == context.lecture_id,
                        ).limit(1)
                    )
                ).mappings().one_or_none()
                if quiz_row is None:
                    return None
                questions = await self._load_quiz_questions(connection, context.tenant_id, quiz_id)
                return QuizDraftResponse(quiz_id=quiz_id, questions=questions)
        except CourseAccessDeniedError:
            raise
        except SQLAlchemyError as exc:
            raise LearningToolsPersistenceError() from exc

    async def save_quiz_draft(
        self,
        context: InternalRequestContext,
        quiz_id: UUID,
        questions: list[QuizDraftQuestion],
        *,
        lecture_title: str,
    ) -> QuizDraftResponse:
        if context.role != "instructor" or context.module_id is None or context.lecture_id is None:
            raise CourseAccessDeniedError()
        now = datetime.now(timezone.utc)
        try:
            async with self._engine.begin() as connection:
                await assert_course_read_access(connection, context)
                await self._assert_module_course_scope(connection, context)
                source_exists = (
                    await connection.execute(
                        select(lectures.c.id).where(
                            lectures.c.tenant_id == context.tenant_id,
                            lectures.c.module_id == context.module_id,
                            lectures.c.id == context.lecture_id,
                        ).limit(1)
                    )
                ).first()
                if source_exists is None:
                    raise CourseAccessDeniedError()

                await connection.execute(
                    pg_insert(quizzes).values(
                        id=quiz_id,
                        tenant_id=context.tenant_id,
                        module_id=context.module_id,
                        title=f"AI draft — {lecture_title}"[:200],
                        description="AI-generated draft. Instructor review is required before publication.",
                        is_ai_generated=True,
                        generated_from_lecture_id=context.lecture_id,
                        is_published=False,
                        created_at=now,
                        updated_at=now,
                    ).on_conflict_do_nothing(index_elements=[quizzes.c.tenant_id, quizzes.c.id])
                )
                for question_index, question in enumerate(questions):
                    question_id = uuid5(quiz_id, f"question:{question_index}")
                    question_type = "multi_select" if len(question.correct_option_indices) > 1 else "mcq"
                    await connection.execute(
                        pg_insert(quiz_questions).values(
                            id=question_id,
                            tenant_id=context.tenant_id,
                            quiz_id=quiz_id,
                            question_text=question.question,
                            question_type=question_type,
                            order_index=question_index,
                            points=1,
                        ).on_conflict_do_nothing(
                            index_elements=[quiz_questions.c.tenant_id, quiz_questions.c.quiz_id, quiz_questions.c.order_index]
                        )
                    )
                    for option_index, option_text in enumerate(question.options):
                        option_id = uuid5(question_id, f"option:{option_index}")
                        await connection.execute(
                            pg_insert(quiz_options).values(
                                id=option_id,
                                tenant_id=context.tenant_id,
                                question_id=question_id,
                                option_text=option_text,
                                is_correct=option_index in question.correct_option_indices,
                                order_index=option_index,
                            ).on_conflict_do_nothing(
                                index_elements=[quiz_options.c.tenant_id, quiz_options.c.question_id, quiz_options.c.order_index]
                            )
                        )
            existing = await self.get_existing_quiz_draft(context, quiz_id)
            if existing is None:
                raise LearningToolsPersistenceError()
            return existing
        except (CourseAccessDeniedError, LearningToolsPersistenceError):
            raise
        except SQLAlchemyError as exc:
            raise LearningToolsPersistenceError() from exc

    async def get_existing_flashcards(
        self, context: InternalRequestContext, generation_id: UUID
    ) -> list[Flashcard] | None:
        if context.module_id is None:
            raise CourseAccessDeniedError()
        try:
            async with self._engine.connect() as connection:
                await assert_course_read_access(connection, context)
                await self._assert_module_course_scope(connection, context)
                result = await connection.execute(
                    select(flashcards.c.question, flashcards.c.answer)
                    .where(
                        flashcards.c.tenant_id == context.tenant_id,
                        flashcards.c.module_id == context.module_id,
                        flashcards.c.generation_id == generation_id,
                    )
                    .order_by(flashcards.c.order_index.asc())
                )
                rows = result.all()
                if not rows:
                    return None
                return [Flashcard(question=row.question, answer=row.answer) for row in rows]
        except CourseAccessDeniedError:
            raise
        except SQLAlchemyError as exc:
            raise LearningToolsPersistenceError() from exc

    async def save_flashcards(
        self,
        context: InternalRequestContext,
        generation_id: UUID,
        cards: list[Flashcard],
        *,
        source_lecture_id: UUID | None,
    ) -> list[Flashcard]:
        if context.module_id is None:
            raise CourseAccessDeniedError()
        try:
            async with self._engine.begin() as connection:
                await assert_course_read_access(connection, context)
                await self._assert_module_course_scope(connection, context)
                for index, card in enumerate(cards):
                    card_id = uuid5(generation_id, f"card:{index}")
                    await connection.execute(
                        pg_insert(flashcards).values(
                            id=card_id,
                            tenant_id=context.tenant_id,
                            module_id=context.module_id,
                            generation_id=generation_id,
                            source_lecture_id=source_lecture_id,
                            question=card.question,
                            answer=card.answer,
                            order_index=index,
                            created_at=datetime.now(timezone.utc),
                        ).on_conflict_do_nothing(
                            index_elements=[flashcards.c.tenant_id, flashcards.c.module_id, flashcards.c.generation_id, flashcards.c.order_index]
                        )
                    )
            existing = await self.get_existing_flashcards(context, generation_id)
            return existing or []
        except (CourseAccessDeniedError, LearningToolsPersistenceError):
            raise
        except SQLAlchemyError as exc:
            raise LearningToolsPersistenceError() from exc

    async def get_existing_study_plan(
        self, context: InternalRequestContext, plan_id: UUID
    ) -> StudyPlanResponse | None:
        if context.role != "student":
            raise CourseAccessDeniedError()
        try:
            async with self._engine.connect() as connection:
                await assert_course_read_access(connection, context)
                row = (
                    await connection.execute(
                        select(study_plans.c.plan_json).where(
                            study_plans.c.id == plan_id,
                            study_plans.c.tenant_id == context.tenant_id,
                            study_plans.c.user_id == context.user_id,
                            study_plans.c.course_id == context.course_id,
                        ).limit(1)
                    )
                ).first()
                if row is None:
                    return None
                return StudyPlanResponse(plan_id=plan_id, course_id=context.course_id, plan=row[0])
        except CourseAccessDeniedError:
            raise
        except SQLAlchemyError as exc:
            raise LearningToolsPersistenceError() from exc

    async def save_study_plan(
        self, context: InternalRequestContext, plan_id: UUID, plan: dict[str, object]
    ) -> StudyPlanResponse:
        if context.role != "student":
            raise CourseAccessDeniedError()
        try:
            async with self._engine.begin() as connection:
                await assert_course_read_access(connection, context)
                await connection.execute(
                    pg_insert(study_plans).values(
                        id=plan_id,
                        tenant_id=context.tenant_id,
                        user_id=context.user_id,
                        course_id=context.course_id,
                        plan_json=plan,
                        generated_at=datetime.now(timezone.utc),
                    ).on_conflict_do_nothing(index_elements=[study_plans.c.id])
                )
            existing = await self.get_existing_study_plan(context, plan_id)
            if existing is None:
                raise LearningToolsPersistenceError()
            return existing
        except (CourseAccessDeniedError, LearningToolsPersistenceError):
            raise
        except SQLAlchemyError as exc:
            raise LearningToolsPersistenceError() from exc

    @staticmethod
    async def _load_quiz_questions(connection, tenant_id: UUID, quiz_id: UUID) -> list[QuizDraftQuestion]:
        question_rows = (
            await connection.execute(
                select(
                    quiz_questions.c.id,
                    quiz_questions.c.question_text,
                ).where(
                    quiz_questions.c.tenant_id == tenant_id,
                    quiz_questions.c.quiz_id == quiz_id,
                ).order_by(quiz_questions.c.order_index.asc())
            )
        ).all()
        result: list[QuizDraftQuestion] = []
        for row in question_rows:
            option_rows = (
                await connection.execute(
                    select(quiz_options.c.option_text, quiz_options.c.is_correct)
                    .where(
                        quiz_options.c.tenant_id == tenant_id,
                        quiz_options.c.question_id == row.id,
                    )
                    .order_by(quiz_options.c.order_index.asc())
                )
            ).all()
            result.append(
                QuizDraftQuestion(
                    question=row.question_text,
                    options=[option.option_text for option in option_rows],
                    correct_option_indices=[i for i, option in enumerate(option_rows) if option.is_correct],
                )
            )
        return result
