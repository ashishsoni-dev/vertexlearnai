from __future__ import annotations

import asyncio
import os
from datetime import datetime, timezone
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import insert, text
from sqlalchemy.engine import make_url

from app.adaptation.repository import PostgresAdaptationRepository
from app.contracts.common import InternalRequestContext
from app.db.engine import create_ai_database_engine
from app.db.schema import (
    courses,
    document_chunks,
    enrollments,
    lectures,
    modules,
    quiz_answers,
    quiz_attempts,
    quiz_questions,
    quizzes,
    tenants,
    users,
)
from app.retrieval.errors import CourseAccessDeniedError


def test_postgres_mastery_and_embedding_recommendations_are_scoped_and_deterministic() -> None:
    database_url = os.getenv("AI_TEST_DATABASE_URL")
    if not database_url:
        pytest.skip("Set AI_TEST_DATABASE_URL to the isolated localhost:5433 Phase 3 test database")

    parsed = make_url(database_url)
    if (
        parsed.drivername != "postgresql+asyncpg"
        or parsed.host not in {"127.0.0.1", "localhost"}
        or parsed.port != 5433
        or parsed.database != "vertexlearn_phase3_test"
    ):
        raise RuntimeError(
            "Safety stop: P3-9 integration tests only allow postgresql+asyncpg on "
            "127.0.0.1:5433/vertexlearn_phase3_test"
        )

    async def run() -> None:
        engine = create_ai_database_engine(database_url)
        tenant_a, tenant_b = uuid4(), uuid4()
        instructor_a, instructor_b, instructor_c, student_a = [uuid4() for _ in range(4)]
        source_course, candidate_course, enrolled_course, tenant_b_course, paid_course = [uuid4() for _ in range(5)]
        weak_module, strong_module, candidate_module, enrolled_module, tenant_b_module, paid_module = [uuid4() for _ in range(6)]
        weak_lecture, strong_lecture, candidate_lecture, enrolled_lecture, tenant_b_lecture, paid_lecture = [uuid4() for _ in range(6)]
        weak_quiz, strong_quiz = uuid4(), uuid4()
        weak_attempt, strong_attempt, pending_attempt = uuid4(), uuid4(), uuid4()
        weak_question_ids = [uuid4() for _ in range(6)]
        strong_question_ids = [uuid4() for _ in range(3)]
        answer_ids = [uuid4() for _ in range(10)]
        nonce = uuid4().hex
        now = datetime.now(timezone.utc)
        vector = [1.0] + [0.0] * 1535
        orthogonal = [0.0, 1.0] + [0.0] * 1534
        repository = PostgresAdaptationRepository(engine)

        try:
            async with engine.begin() as connection:
                await connection.execute(insert(tenants), [
                    {"id": tenant_a, "name": "P3-9 synthetic tenant A", "slug": f"p39a-{nonce}"},
                    {"id": tenant_b, "name": "P3-9 synthetic tenant B", "slug": f"p39b-{nonce}"},
                ])
                await connection.execute(insert(users), [
                    {"id": instructor_a, "tenant_id": tenant_a, "full_name": "Synthetic Instructor A", "email": f"i-a-{nonce}@example.invalid", "password_hash": "synthetic-not-a-credential", "is_active": True},
                    {"id": instructor_b, "tenant_id": tenant_a, "full_name": "Synthetic Instructor B", "email": f"i-b-{nonce}@example.invalid", "password_hash": "synthetic-not-a-credential", "is_active": True},
                    {"id": instructor_c, "tenant_id": tenant_b, "full_name": "Synthetic Instructor C", "email": f"i-c-{nonce}@example.invalid", "password_hash": "synthetic-not-a-credential", "is_active": True},
                    {"id": student_a, "tenant_id": tenant_a, "full_name": "Synthetic Student A", "email": f"s-a-{nonce}@example.invalid", "password_hash": "synthetic-not-a-credential", "is_active": True},
                ])
                await connection.execute(insert(courses), [
                    {"id": source_course, "tenant_id": tenant_a, "instructor_id": instructor_a, "title": "Synthetic Source Course", "status": "approved", "price": Decimal("0.00")},
                    {"id": candidate_course, "tenant_id": tenant_a, "instructor_id": instructor_b, "title": "Synthetic Similar Course", "status": "approved", "price": Decimal("0.00")},
                    {"id": enrolled_course, "tenant_id": tenant_a, "instructor_id": instructor_b, "title": "Synthetic Enrolled Course", "status": "approved", "price": Decimal("0.00")},
                    {"id": tenant_b_course, "tenant_id": tenant_b, "instructor_id": instructor_c, "title": "Other Tenant Course", "status": "approved", "price": Decimal("0.00")},
                    {"id": paid_course, "tenant_id": tenant_a, "instructor_id": instructor_b, "title": "Paid Similar Course", "status": "approved", "price": Decimal("9.99")},
                ])
                await connection.execute(insert(modules), [
                    {"id": weak_module, "tenant_id": tenant_a, "course_id": source_course, "title": "Weak Module", "order_index": 0},
                    {"id": strong_module, "tenant_id": tenant_a, "course_id": source_course, "title": "Strong Module", "order_index": 1},
                    {"id": candidate_module, "tenant_id": tenant_a, "course_id": candidate_course, "title": "Similar Topic", "order_index": 0},
                    {"id": enrolled_module, "tenant_id": tenant_a, "course_id": enrolled_course, "title": "Already Enrolled Topic", "order_index": 0},
                    {"id": tenant_b_module, "tenant_id": tenant_b, "course_id": tenant_b_course, "title": "Other Tenant Topic", "order_index": 0},
                    {"id": paid_module, "tenant_id": tenant_a, "course_id": paid_course, "title": "Paid Topic", "order_index": 0},
                ])
                await connection.execute(insert(lectures), [
                    {"id": weak_lecture, "tenant_id": tenant_a, "module_id": weak_module, "title": "Weak Lecture", "order_index": 0},
                    {"id": strong_lecture, "tenant_id": tenant_a, "module_id": strong_module, "title": "Strong Lecture", "order_index": 0},
                    {"id": candidate_lecture, "tenant_id": tenant_a, "module_id": candidate_module, "title": "Candidate Lecture", "order_index": 0},
                    {"id": enrolled_lecture, "tenant_id": tenant_a, "module_id": enrolled_module, "title": "Enrolled Lecture", "order_index": 0},
                    {"id": tenant_b_lecture, "tenant_id": tenant_b, "module_id": tenant_b_module, "title": "Other Tenant Lecture", "order_index": 0},
                    {"id": paid_lecture, "tenant_id": tenant_a, "module_id": paid_module, "title": "Paid Lecture", "order_index": 0},
                ])
                await connection.execute(insert(enrollments), [
                    {"tenant_id": tenant_a, "user_id": student_a, "course_id": source_course},
                    {"tenant_id": tenant_a, "user_id": student_a, "course_id": enrolled_course},
                ])
                await connection.execute(insert(quizzes), [
                    {"id": weak_quiz, "tenant_id": tenant_a, "module_id": weak_module, "title": "Weak Quiz", "is_ai_generated": False, "is_published": True, "created_at": now, "updated_at": now},
                    {"id": strong_quiz, "tenant_id": tenant_a, "module_id": strong_module, "title": "Strong Quiz", "is_ai_generated": False, "is_published": True, "created_at": now, "updated_at": now},
                ])
                await connection.execute(insert(quiz_questions), [
                    *[{
                        "id": question_id, "tenant_id": tenant_a, "quiz_id": weak_quiz,
                        "question_text": f"Weak objective {index}", "question_type": "mcq",
                        "order_index": index, "points": Decimal("1.00"),
                    } for index, question_id in enumerate(weak_question_ids[:4])],
                    {
                        "id": weak_question_ids[4], "tenant_id": tenant_a, "quiz_id": weak_quiz,
                        "question_text": "Manually reviewed short answer", "question_type": "short_answer",
                        "order_index": 4, "points": Decimal("1.00"),
                    },
                    {
                        "id": weak_question_ids[5], "tenant_id": tenant_a, "quiz_id": weak_quiz,
                        "question_text": "Pending short answer", "question_type": "short_answer",
                        "order_index": 5, "points": Decimal("1.00"),
                    },
                    *[{
                        "id": question_id, "tenant_id": tenant_a, "quiz_id": strong_quiz,
                        "question_text": f"Strong objective {index}", "question_type": "mcq",
                        "order_index": index, "points": Decimal("1.00"),
                    } for index, question_id in enumerate(strong_question_ids)],
                ])
                await connection.execute(insert(quiz_attempts), [
                    {"id": weak_attempt, "tenant_id": tenant_a, "quiz_id": weak_quiz, "user_id": student_a, "status": "submitted", "submitted_at": now},
                    {"id": strong_attempt, "tenant_id": tenant_a, "quiz_id": strong_quiz, "user_id": student_a, "status": "submitted", "submitted_at": now},
                    {"id": pending_attempt, "tenant_id": tenant_a, "quiz_id": weak_quiz, "user_id": student_a, "status": "in_progress", "submitted_at": None},
                ])
                await connection.execute(insert(quiz_answers), [
                    *[{
                        "id": answer_ids[index], "tenant_id": tenant_a, "attempt_id": weak_attempt,
                        "quiz_id": weak_quiz, "question_id": weak_question_ids[index],
                        "is_correct": index == 0, "reviewed_at": None,
                    } for index in range(4)],
                    {"id": answer_ids[4], "tenant_id": tenant_a, "attempt_id": weak_attempt, "quiz_id": weak_quiz, "question_id": weak_question_ids[4], "is_correct": False, "reviewed_at": now},
                    {"id": answer_ids[5], "tenant_id": tenant_a, "attempt_id": weak_attempt, "quiz_id": weak_quiz, "question_id": weak_question_ids[5], "is_correct": None, "reviewed_at": None},
                    {"id": answer_ids[6], "tenant_id": tenant_a, "attempt_id": pending_attempt, "quiz_id": weak_quiz, "question_id": weak_question_ids[0], "is_correct": False, "reviewed_at": None},
                    *[{
                        "id": answer_ids[7 + index], "tenant_id": tenant_a, "attempt_id": strong_attempt,
                        "quiz_id": strong_quiz, "question_id": question_id,
                        "is_correct": True, "reviewed_at": None,
                    } for index, question_id in enumerate(strong_question_ids)],
                ])
                chunk_rows = []
                for module_id, lecture_id, course_id, tenant_id, embedding, prefix in [
                    (weak_module, weak_lecture, source_course, tenant_a, vector, "a"),
                    (candidate_module, candidate_lecture, candidate_course, tenant_a, vector, "b"),
                    (enrolled_module, enrolled_lecture, enrolled_course, tenant_a, vector, "c"),
                    (tenant_b_module, tenant_b_lecture, tenant_b_course, tenant_b, vector, "d"),
                    (paid_module, paid_lecture, paid_course, tenant_a, vector, "e"),
                    (strong_module, strong_lecture, source_course, tenant_a, orthogonal, "f"),
                ]:
                    chunk_rows.append({
                        "id": uuid4(), "tenant_id": tenant_id, "course_id": course_id,
                        "module_id": module_id, "lecture_id": lecture_id,
                        "source_type": "synthetic_document", "source_hash": prefix * 64,
                        "chunk_index": 0, "content": "Synthetic topic content.",
                        "source_metadata": {"classification": "synthetic"}, "embedding": embedding,
                        "embedding_model": "gemini-embedding-2", "embedded_at": now,
                        "created_at": now, "updated_at": now,
                    })
                await connection.execute(insert(document_chunks), chunk_rows)

            student_context = InternalRequestContext(
                tenant_id=tenant_a, user_id=student_a, role="student", course_id=source_course,
                module_id=weak_module,
            )
            mastery = await repository.get_module_mastery(student_context)
            assert mastery.eligible_answer_count == 5
            assert mastery.correct_answer_count == 1
            assert mastery.mastery_percent == 20.0
            assert mastery.recommended_explanation_mode == "beginner"
            assert mastery.recommended_quiz_difficulty == "beginner"

            recommendations = await repository.get_embedding_recommendations(
                student_context.model_copy(update={"module_id": None}), top_k=5
            )
            assert recommendations.status == "recommended"
            assert recommendations.source_module_id == weak_module
            assert recommendations.source_mastery_percent == 20.0
            assert [item.course_id for item in recommendations.recommendations] == [candidate_course]
            assert recommendations.recommendations[0].module_id == candidate_module
            assert recommendations.recommendations[0].similarity > 0.99

            with pytest.raises(CourseAccessDeniedError):
                await repository.get_module_mastery(
                    student_context.model_copy(update={"course_id": candidate_course, "module_id": candidate_module})
                )
            with pytest.raises(CourseAccessDeniedError):
                await repository.get_embedding_recommendations(
                    student_context.model_copy(update={"role": "instructor"})
                )
        finally:
            async with engine.begin() as connection:
                await connection.execute(text("DELETE FROM document_chunks WHERE (tenant_id = :ta AND course_id IN (:sc, :cc, :ec, :pc)) OR (tenant_id = :tb AND course_id = :tc)"), {"ta": tenant_a, "tb": tenant_b, "sc": source_course, "cc": candidate_course, "ec": enrolled_course, "pc": paid_course, "tc": tenant_b_course})
                await connection.execute(text("DELETE FROM quiz_answers WHERE tenant_id = :tenant AND quiz_id IN (:weak, :strong)"), {"tenant": tenant_a, "weak": weak_quiz, "strong": strong_quiz})
                await connection.execute(text("DELETE FROM quiz_attempts WHERE tenant_id = :tenant AND id IN (:weak, :strong, :pending)"), {"tenant": tenant_a, "weak": weak_attempt, "strong": strong_attempt, "pending": pending_attempt})
                await connection.execute(text("DELETE FROM quiz_questions WHERE tenant_id = :tenant AND quiz_id IN (:weak, :strong)"), {"tenant": tenant_a, "weak": weak_quiz, "strong": strong_quiz})
                await connection.execute(text("DELETE FROM quizzes WHERE tenant_id = :tenant AND id IN (:weak, :strong)"), {"tenant": tenant_a, "weak": weak_quiz, "strong": strong_quiz})
                await connection.execute(text("DELETE FROM lectures WHERE id IN (:a, :b, :c, :d, :e, :f)"), {"a": weak_lecture, "b": strong_lecture, "c": candidate_lecture, "d": enrolled_lecture, "e": tenant_b_lecture, "f": paid_lecture})
                await connection.execute(text("DELETE FROM modules WHERE id IN (:a, :b, :c, :d, :e, :f)"), {"a": weak_module, "b": strong_module, "c": candidate_module, "d": enrolled_module, "e": tenant_b_module, "f": paid_module})
                await connection.execute(text("DELETE FROM enrollments WHERE tenant_id = :tenant AND user_id = :user"), {"tenant": tenant_a, "user": student_a})
                await connection.execute(text("DELETE FROM courses WHERE id IN (:a, :b, :c, :d, :e)"), {"a": source_course, "b": candidate_course, "c": enrolled_course, "d": tenant_b_course, "e": paid_course})
                await connection.execute(text("DELETE FROM users WHERE id IN (:a, :b, :c, :d)"), {"a": instructor_a, "b": instructor_b, "c": instructor_c, "d": student_a})
                await connection.execute(text("DELETE FROM tenants WHERE id IN (:a, :b)"), {"a": tenant_a, "b": tenant_b})
            await engine.dispose()

    asyncio.run(run())
