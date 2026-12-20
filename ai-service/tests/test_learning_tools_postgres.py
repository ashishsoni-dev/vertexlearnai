from __future__ import annotations

import asyncio
import os
from datetime import datetime, timezone
from uuid import uuid4

import pytest
from sqlalchemy import insert, select, text
from sqlalchemy.engine import make_url

from app.contracts.common import InternalRequestContext
from app.contracts.learning_tools import Flashcard, QuizDraftQuestion
from app.db.engine import create_ai_database_engine
from app.db.schema import (
    courses,
    document_chunks,
    enrollments,
    flashcards,
    lectures,
    modules,
    quiz_options,
    quiz_questions,
    quizzes,
    study_plans,
    tenants,
    users,
)
from app.learning_tools.repository import PostgresLearningToolsRepository
from app.retrieval.errors import CourseAccessDeniedError


def test_learning_tools_persist_instructor_drafts_student_flashcards_and_study_plans():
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
            "Safety stop: learning-tools integration tests only allow postgresql+asyncpg on "
            "127.0.0.1:5433/vertexlearn_phase3_test"
        )

    async def run() -> None:
        engine = create_ai_database_engine(database_url)
        repository = PostgresLearningToolsRepository(engine)
        tenant_id, instructor_id, student_id, course_id, module_id, lecture_id = [uuid4() for _ in range(6)]
        nonce = uuid4().hex
        now = datetime.now(timezone.utc)
        quiz_id = uuid4()
        generation_id = uuid4()
        plan_id = uuid4()
        student_context = InternalRequestContext(
            tenant_id=tenant_id,
            user_id=student_id,
            role="student",
            course_id=course_id,
            module_id=module_id,
            lecture_id=lecture_id,
            request_id=f"p3-learning-student-{nonce}",
        )
        instructor_context = InternalRequestContext(
            tenant_id=tenant_id,
            user_id=instructor_id,
            role="instructor",
            course_id=course_id,
            module_id=module_id,
            lecture_id=lecture_id,
            request_id=f"p3-learning-instructor-{nonce}",
        )
        try:
            async with engine.begin() as connection:
                await connection.execute(insert(tenants).values(
                    id=tenant_id, name="P3 Learning Tools Test Tenant", slug=f"p3learn-{nonce}"
                ))
                await connection.execute(insert(users), [
                    {
                        "id": instructor_id,
                        "tenant_id": tenant_id,
                        "full_name": "Synthetic Instructor",
                        "email": f"instructor-{nonce}@example.invalid",
                        "password_hash": "synthetic-only-not-a-credential",
                    },
                    {
                        "id": student_id,
                        "tenant_id": tenant_id,
                        "full_name": "Synthetic Student",
                        "email": f"student-{nonce}@example.invalid",
                        "password_hash": "synthetic-only-not-a-credential",
                    },
                ])
                await connection.execute(insert(courses).values(
                    id=course_id,
                    tenant_id=tenant_id,
                    instructor_id=instructor_id,
                    title="Synthetic P3 Learning Tools Course",
                    status="approved",
                ))
                await connection.execute(insert(modules).values(
                    id=module_id,
                    tenant_id=tenant_id,
                    course_id=course_id,
                    title="Synthetic Module",
                    order_index=0,
                ))
                await connection.execute(insert(lectures).values(
                    id=lecture_id,
                    tenant_id=tenant_id,
                    module_id=module_id,
                    title="Synthetic Lecture",
                    order_index=0,
                ))
                await connection.execute(insert(enrollments).values(
                    tenant_id=tenant_id,
                    user_id=student_id,
                    course_id=course_id,
                ))
                await connection.execute(insert(document_chunks), [
                    {
                        "id": uuid4(),
                        "tenant_id": tenant_id,
                        "course_id": course_id,
                        "module_id": module_id,
                        "lecture_id": lecture_id,
                        "source_type": "lecture_transcript",
                        "source_hash": "d" * 64,
                        "chunk_index": 0,
                        "content": "Scheduling selects a process to use the CPU. A time slice limits CPU ownership.",
                        "source_metadata": {"classification": "synthetic", "source_title": "Synthetic lecture"},
                        "embedding": None,
                        "embedding_model": None,
                        "embedded_at": None,
                        "created_at": now,
                        "updated_at": now,
                    },
                    {
                        "id": uuid4(),
                        "tenant_id": tenant_id,
                        "course_id": course_id,
                        "module_id": module_id,
                        "lecture_id": lecture_id,
                        "source_type": "lecture_transcript",
                        "source_hash": "d" * 64,
                        "chunk_index": 1,
                        "content": "Preemption allows a scheduler to interrupt a running process.",
                        "source_metadata": {"classification": "synthetic", "source_title": "Synthetic lecture"},
                        "embedding": None,
                        "embedding_model": None,
                        "embedded_at": None,
                        "created_at": now,
                        "updated_at": now,
                    },
                ])

            bundle = await repository.load_lecture_transcript(student_context)
            assert len(bundle.chunks) == 2
            assert bundle.lecture_title == "Synthetic Lecture"
            assert "Scheduling selects" in bundle.transcript_text

            questions = [
                QuizDraftQuestion(
                    question=f"Synthetic question {index + 1}?",
                    options=["Option A", "Option B", "Option C"],
                    correct_option_indices=[1],
                )
                for index in range(5)
            ]
            saved_quiz = await repository.save_quiz_draft(
                instructor_context,
                quiz_id,
                questions,
                lecture_title="Synthetic Lecture",
            )
            assert saved_quiz.quiz_id == quiz_id
            assert saved_quiz.status == "review_required"
            assert saved_quiz.is_published is False
            assert len(saved_quiz.questions) == 5
            repeated_quiz = await repository.save_quiz_draft(
                instructor_context,
                quiz_id,
                [QuizDraftQuestion(question="Changed retry must not replace the stored draft", options=["A", "B"], correct_option_indices=[0]) for _ in range(5)],
                lecture_title="Synthetic Lecture",
            )
            assert repeated_quiz.questions == saved_quiz.questions

            cards = [
                Flashcard(question="What is a time slice?", answer="A bounded CPU time interval."),
                Flashcard(question="What is preemption?", answer="Interrupting a running process."),
            ]
            saved_cards = await repository.save_flashcards(
                student_context, generation_id, cards, source_lecture_id=lecture_id
            )
            assert saved_cards == cards
            loaded_cards = await repository.get_existing_flashcards(student_context, generation_id)
            assert loaded_cards == cards

            saved_plan = await repository.save_study_plan(
                student_context,
                plan_id,
                {"focus_areas": ["Scheduling"], "actions": ["Review the transcript"]},
            )
            assert saved_plan.plan_id == plan_id
            loaded_plan = await repository.get_existing_study_plan(student_context, plan_id)
            assert loaded_plan is not None
            assert loaded_plan.plan["focus_areas"] == ["Scheduling"]
            repeated_plan = await repository.save_study_plan(
                student_context, plan_id, {"focus_areas": ["Do not overwrite existing plan"]}
            )
            assert repeated_plan.plan["focus_areas"] == ["Scheduling"]

            # A different tenant cannot read the student's module content.
            wrong_tenant_context = student_context.model_copy(update={"tenant_id": uuid4()})
            with pytest.raises(CourseAccessDeniedError):
                await repository.load_lecture_transcript(wrong_tenant_context)

            async with engine.connect() as connection:
                quiz_row = (
                    await connection.execute(
                        select(quizzes.c.is_published, quizzes.c.is_ai_generated, quizzes.c.generated_from_lecture_id)
                        .where(quizzes.c.id == quiz_id, quizzes.c.tenant_id == tenant_id)
                    )
                ).one()
                assert quiz_row.is_published is False
                assert quiz_row.is_ai_generated is True
                assert quiz_row.generated_from_lecture_id == lecture_id
                question_count = (
                    await connection.execute(
                        text("SELECT count(*) FROM quiz_questions WHERE tenant_id = :tenant AND quiz_id = :quiz"),
                        {"tenant": tenant_id, "quiz": quiz_id},
                    )
                ).scalar_one()
                option_count = (
                    await connection.execute(
                        text(
                            "SELECT count(*) FROM quiz_options qo "
                            "JOIN quiz_questions qq ON qq.id = qo.question_id AND qq.tenant_id = qo.tenant_id "
                            "WHERE qq.tenant_id = :tenant AND qq.quiz_id = :quiz"
                        ),
                        {"tenant": tenant_id, "quiz": quiz_id},
                    )
                ).scalar_one()
                assert question_count == 5
                assert option_count == 15
        finally:
            async with engine.begin() as connection:
                await connection.execute(text("DELETE FROM quiz_options WHERE tenant_id = :tenant AND question_id IN (SELECT id FROM quiz_questions WHERE tenant_id = :tenant AND quiz_id = :quiz)"), {"tenant": tenant_id, "quiz": quiz_id})
                await connection.execute(text("DELETE FROM quiz_questions WHERE tenant_id = :tenant AND quiz_id = :quiz"), {"tenant": tenant_id, "quiz": quiz_id})
                await connection.execute(text("DELETE FROM quizzes WHERE tenant_id = :tenant AND id = :quiz"), {"tenant": tenant_id, "quiz": quiz_id})
                await connection.execute(text("DELETE FROM flashcards WHERE tenant_id = :tenant AND module_id = :module"), {"tenant": tenant_id, "module": module_id})
                await connection.execute(text("DELETE FROM study_plans WHERE tenant_id = :tenant AND user_id = :user"), {"tenant": tenant_id, "user": student_id})
                await connection.execute(text("DELETE FROM document_chunks WHERE tenant_id = :tenant AND course_id = :course"), {"tenant": tenant_id, "course": course_id})
                await connection.execute(text("DELETE FROM enrollments WHERE tenant_id = :tenant AND user_id = :user"), {"tenant": tenant_id, "user": student_id})
                await connection.execute(text("DELETE FROM lectures WHERE tenant_id = :tenant AND id = :lecture"), {"tenant": tenant_id, "lecture": lecture_id})
                await connection.execute(text("DELETE FROM modules WHERE tenant_id = :tenant AND id = :module"), {"tenant": tenant_id, "module": module_id})
                await connection.execute(text("DELETE FROM courses WHERE tenant_id = :tenant AND id = :course"), {"tenant": tenant_id, "course": course_id})
                await connection.execute(text("DELETE FROM users WHERE tenant_id = :tenant AND id IN (:instructor, :student)"), {"tenant": tenant_id, "instructor": instructor_id, "student": student_id})
                await connection.execute(text("DELETE FROM tenants WHERE id = :tenant"), {"tenant": tenant_id})
            await engine.dispose()

    asyncio.run(run())
