from __future__ import annotations

import math
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import and_, desc, exists, func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from app.adaptation.errors import AdaptationError
from app.adaptation.models import (
    AnswerEvidence,
    EmbeddingRecommendationsResponse,
    MasteryCalculation,
    ModuleMasteryResponse,
    SimilarModuleRecommendation,
    calculate_module_mastery,
    recommend_difficulty,
)
from app.contracts.common import InternalRequestContext
from app.db.schema import (
    courses,
    document_chunks,
    enrollments,
    modules,
    quiz_answers,
    quiz_attempts,
    quiz_questions,
    quizzes,
)
from app.embeddings.models import EmbeddingVector
from app.retrieval.authorization import assert_course_read_access
from app.retrieval.errors import CourseAccessDeniedError


EMBEDDING_MODEL_ID = "gemini-embedding-2"
_VECTOR_DIMENSIONS = 1536
_MAX_SOURCE_VECTORS = 256


class PostgresAdaptationRepository:
    """Read-only GAP-06 and embedding recommendation queries over Drizzle tables."""

    def __init__(self, engine: AsyncEngine) -> None:
        self._engine = engine

    @staticmethod
    def _require_student(context: InternalRequestContext) -> None:
        if context.role != "student":
            raise CourseAccessDeniedError("Course access is not authorized for this AI operation.")

    @staticmethod
    def _evidence_from_row(row: Any) -> AnswerEvidence:
        return AnswerEvidence(
            answer_id=row["answer_id"],
            question_type=str(row["question_type"]),
            attempt_status=str(row["attempt_status"]),
            submitted_at=row["submitted_at"],
            reviewed_at=row["reviewed_at"],
            is_correct=row["is_correct"],
        )

    @staticmethod
    def _evidence_statement(context: InternalRequestContext):
        return (
            select(
                modules.c.id.label("module_id"),
                quiz_answers.c.id.label("answer_id"),
                quiz_questions.c.question_type,
                quiz_attempts.c.status.label("attempt_status"),
                quiz_attempts.c.submitted_at,
                quiz_answers.c.reviewed_at,
                quiz_answers.c.is_correct,
            )
            .select_from(
                quiz_answers
                .join(
                    quiz_attempts,
                    and_(
                        quiz_attempts.c.tenant_id == quiz_answers.c.tenant_id,
                        quiz_attempts.c.id == quiz_answers.c.attempt_id,
                        quiz_attempts.c.quiz_id == quiz_answers.c.quiz_id,
                    ),
                )
                .join(
                    quiz_questions,
                    and_(
                        quiz_questions.c.tenant_id == quiz_answers.c.tenant_id,
                        quiz_questions.c.quiz_id == quiz_answers.c.quiz_id,
                        quiz_questions.c.id == quiz_answers.c.question_id,
                    ),
                )
                .join(
                    quizzes,
                    and_(
                        quizzes.c.tenant_id == quiz_answers.c.tenant_id,
                        quizzes.c.id == quiz_answers.c.quiz_id,
                    ),
                )
                .join(
                    modules,
                    and_(
                        modules.c.tenant_id == quizzes.c.tenant_id,
                        modules.c.id == quizzes.c.module_id,
                    ),
                )
            )
            .where(
                quiz_answers.c.tenant_id == context.tenant_id,
                quiz_attempts.c.tenant_id == context.tenant_id,
                quiz_attempts.c.user_id == context.user_id,
                quizzes.c.tenant_id == context.tenant_id,
                modules.c.tenant_id == context.tenant_id,
                modules.c.course_id == context.course_id,
            )
        )

    async def get_module_mastery(self, context: InternalRequestContext) -> ModuleMasteryResponse:
        self._require_student(context)
        if context.module_id is None:
            raise CourseAccessDeniedError("A module in the authorized course is required.")

        try:
            async with self._engine.begin() as connection:
                await assert_course_read_access(connection, context)
                module_result = await connection.execute(
                    select(modules.c.id, modules.c.title).where(
                        modules.c.tenant_id == context.tenant_id,
                        modules.c.course_id == context.course_id,
                        modules.c.id == context.module_id,
                    ).limit(1)
                )
                module = module_result.mappings().one_or_none()
                if module is None:
                    raise CourseAccessDeniedError("Course access is not authorized for this AI operation.")

                rows = await connection.execute(
                    self._evidence_statement(context).where(modules.c.id == context.module_id)
                )
                evidence = [self._evidence_from_row(row) for row in rows.mappings().all()]
                result = calculate_module_mastery(evidence)
                difficulty = recommend_difficulty(result.mastery_percent)
                return ModuleMasteryResponse(
                    course_id=context.course_id,
                    module_id=context.module_id,
                    module_title=module["title"],
                    assessment_status=result.assessment_status,
                    eligible_answer_count=result.eligible_answer_count,
                    correct_answer_count=result.correct_answer_count,
                    mastery_percent=result.mastery_percent,
                    recommended_explanation_mode=difficulty.explanation_mode,
                    recommended_quiz_difficulty=difficulty.quiz_difficulty,
                )
        except CourseAccessDeniedError:
            raise
        except SQLAlchemyError as exc:
            raise AdaptationError() from exc

    async def get_embedding_recommendations(
        self,
        context: InternalRequestContext,
        *,
        top_k: int = 3,
    ) -> EmbeddingRecommendationsResponse:
        self._require_student(context)
        if not 1 <= top_k <= 5:
            raise ValueError("top_k must be between 1 and 5")

        try:
            async with self._engine.begin() as connection:
                await assert_course_read_access(connection, context)
                module_rows = await connection.execute(
                    select(modules.c.id, modules.c.title, modules.c.order_index).where(
                        modules.c.tenant_id == context.tenant_id,
                        modules.c.course_id == context.course_id,
                    )
                )
                source_modules = module_rows.mappings().all()
                if not source_modules:
                    return EmbeddingRecommendationsResponse(
                        status="not_assessed", source_course_id=context.course_id
                    )

                evidence_rows = await connection.execute(self._evidence_statement(context))
                evidence_by_module: dict[UUID, list[AnswerEvidence]] = {
                    item["id"]: [] for item in source_modules
                }
                for row in evidence_rows.mappings().all():
                    evidence_by_module[row["module_id"]].append(self._evidence_from_row(row))

                assessed: list[tuple[float, int, str, UUID, str]] = []
                for module in source_modules:
                    calculation = calculate_module_mastery(evidence_by_module[module["id"]])
                    if calculation.mastery_percent is None:
                        continue
                    assessed.append((
                        calculation.mastery_percent,
                        module["order_index"],
                        module["title"],
                        module["id"],
                        module["title"],
                    ))

                if not assessed:
                    return EmbeddingRecommendationsResponse(
                        status="not_assessed", source_course_id=context.course_id
                    )

                # Lowest assessed mastery is the source topic; ties are stable.
                assessed.sort(key=lambda item: (item[0], item[1], item[2], str(item[3])))
                source_mastery, _, _, source_module_id, source_module_title = assessed[0]
                vector_rows = await connection.execute(
                    select(document_chunks.c.embedding).where(
                        document_chunks.c.tenant_id == context.tenant_id,
                        document_chunks.c.course_id == context.course_id,
                        document_chunks.c.module_id == source_module_id,
                        document_chunks.c.embedding_model == EMBEDDING_MODEL_ID,
                        document_chunks.c.embedding.is_not(None),
                    ).order_by(document_chunks.c.lecture_id, document_chunks.c.chunk_index)
                    .limit(_MAX_SOURCE_VECTORS)
                )
                vectors = [self._to_vector(row[0]) for row in vector_rows.fetchall()]
                if not vectors:
                    return EmbeddingRecommendationsResponse(
                        status="source_embeddings_missing",
                        source_course_id=context.course_id,
                        source_module_id=source_module_id,
                        source_module_title=source_module_title,
                        source_mastery_percent=source_mastery,
                    )

                centroid = self._normalized_centroid(vectors)
                distance = document_chunks.c.embedding.cosine_distance(centroid)
                already_enrolled = exists(
                    select(enrollments.c.id).where(
                        enrollments.c.tenant_id == context.tenant_id,
                        enrollments.c.user_id == context.user_id,
                        enrollments.c.course_id == courses.c.id,
                    )
                )
                candidate_statement = (
                    select(
                        courses.c.id.label("course_id"),
                        courses.c.title.label("course_title"),
                        modules.c.id.label("module_id"),
                        modules.c.title.label("module_title"),
                        func.max(1.0 - distance).label("similarity"),
                    )
                    .select_from(
                        document_chunks
                        .join(
                            modules,
                            and_(
                                modules.c.tenant_id == document_chunks.c.tenant_id,
                                modules.c.course_id == document_chunks.c.course_id,
                                modules.c.id == document_chunks.c.module_id,
                            ),
                        )
                        .join(
                            courses,
                            and_(
                                courses.c.tenant_id == modules.c.tenant_id,
                                courses.c.id == modules.c.course_id,
                            ),
                        )
                    )
                    .where(
                        document_chunks.c.tenant_id == context.tenant_id,
                        document_chunks.c.embedding_model == EMBEDDING_MODEL_ID,
                        document_chunks.c.embedding.is_not(None),
                        courses.c.tenant_id == context.tenant_id,
                        courses.c.status == "approved",
                        courses.c.price == Decimal("0.00"),
                        courses.c.id != context.course_id,
                        ~already_enrolled,
                    )
                    .group_by(courses.c.id, courses.c.title, modules.c.id, modules.c.title)
                    .order_by(
                        desc("similarity"),
                        courses.c.title.asc(),
                        modules.c.title.asc(),
                        courses.c.id.asc(),
                        modules.c.id.asc(),
                    )
                    .limit(top_k)
                )
                candidate_rows = await connection.execute(candidate_statement)
                recommendations = [
                    SimilarModuleRecommendation.model_validate(dict(row))
                    for row in candidate_rows.mappings().all()
                ]
                return EmbeddingRecommendationsResponse(
                    status="recommended" if recommendations else "no_candidates",
                    source_course_id=context.course_id,
                    source_module_id=source_module_id,
                    source_module_title=source_module_title,
                    source_mastery_percent=source_mastery,
                    recommendations=recommendations,
                )
        except CourseAccessDeniedError:
            raise
        except SQLAlchemyError as exc:
            raise AdaptationError() from exc

    @staticmethod
    def _to_vector(value: Any) -> list[float]:
        vector = [float(item) for item in value]
        if len(vector) != _VECTOR_DIMENSIONS or not all(math.isfinite(item) for item in vector):
            raise AdaptationError("ADAPTATION_VECTOR_INVALID")
        return vector

    @staticmethod
    def _normalized_centroid(vectors: list[list[float]]) -> list[float]:
        if not vectors:
            raise AdaptationError("ADAPTATION_VECTOR_INVALID")
        mean = [math.fsum(vector[index] for vector in vectors) / len(vectors) for index in range(_VECTOR_DIMENSIONS)]
        norm = math.sqrt(sum(value * value for value in mean))
        if norm == 0 or not math.isfinite(norm):
            raise AdaptationError("ADAPTATION_VECTOR_INVALID")
        return [value / norm for value in mean]
