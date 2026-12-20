from __future__ import annotations

import asyncio
import os
from uuid import uuid4

import pytest
from sqlalchemy import insert, text
from sqlalchemy.engine import make_url

from app.contracts.common import InternalRequestContext
from app.db.engine import create_ai_database_engine
from app.db.schema import courses, enrollments, tenants, users
from app.tutor.errors import ChatSessionNotFoundError
from app.retrieval.errors import CourseAccessDeniedError
from app.tutor.repository import PostgresTutorSessionRepository


def test_postgres_tutor_sessions_are_tenant_actor_course_scoped_and_persistent() -> None:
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
            "Safety stop: Tutor session tests only allow postgresql+asyncpg on "
            "127.0.0.1:5433/vertexlearn_phase3_test"
        )

    async def run() -> None:
        engine = create_ai_database_engine(database_url)
        repo = PostgresTutorSessionRepository(engine)
        tenant_id, user_id, instructor_id, course_id = [uuid4() for _ in range(4)]
        enrollment_id = uuid4()
        nonce = uuid4().hex
        context = InternalRequestContext(
            tenant_id=tenant_id,
            user_id=user_id,
            role="student",
            course_id=course_id,
            request_id=f"tutor-session-{nonce}",
        )
        try:
            async with engine.begin() as connection:
                await connection.execute(insert(tenants).values(
                    id=tenant_id, name="P3 Tutor Test Tenant", slug=f"p3tutor-{nonce}"
                ))
                await connection.execute(insert(users), [
                    {"id": user_id, "tenant_id": tenant_id, "full_name": "Synthetic Tutor Student", "email": f"student-{nonce}@example.invalid", "password_hash": "synthetic-only"},
                    {"id": instructor_id, "tenant_id": tenant_id, "full_name": "Synthetic Tutor Instructor", "email": f"instructor-{nonce}@example.invalid", "password_hash": "synthetic-only"},
                ])
                await connection.execute(insert(courses).values(
                    id=course_id, tenant_id=tenant_id, instructor_id=instructor_id,
                    title="Synthetic Tutor Course", status="approved",
                ))
                await connection.execute(insert(enrollments).values(
                    id=enrollment_id, tenant_id=tenant_id, user_id=user_id, course_id=course_id,
                ))

            session_id = await repo.create_session(context, "beginner")
            empty_session = await repo.load_session(context, session_id)
            assert empty_session.mode == "beginner"
            assert empty_session.history == []

            citation_lecture_id = uuid4()
            citation_chunk_id = uuid4()
            citations = [{
                "chunk_id": str(citation_chunk_id),
                "lecture_id": str(citation_lecture_id),
                "lecture_title": "Synthetic Lecture",
                "timestamp_seconds": 15,
                "page_number": None,
            }]
            await repo.append_turn(
                context,
                session_id,
                "What is the lesson about?",
                "The synthetic lesson explains the topic.",
                citations,
            )

            loaded = await repo.load_session(context, session_id)
            assert [item.role for item in loaded.history] == ["user", "assistant"]
            assert loaded.history[1].content == "The synthetic lesson explains the topic."

            await repo.set_mode(context, session_id, "advanced")
            assert (await repo.load_session(context, session_id)).mode == "advanced"

            wrong_context = context.model_copy(update={"tenant_id": uuid4()})
            with pytest.raises(CourseAccessDeniedError):
                await repo.load_session(wrong_context, session_id)

            with pytest.raises(ChatSessionNotFoundError):
                await repo.load_session(context.model_copy(update={"user_id": instructor_id, "role": "instructor"}), session_id)
        finally:
            async with engine.begin() as connection:
                await connection.execute(
                    text("DELETE FROM ai_chat_messages WHERE tenant_id = :tenant"), {"tenant": tenant_id}
                )
                await connection.execute(
                    text("DELETE FROM ai_chat_sessions WHERE tenant_id = :tenant"), {"tenant": tenant_id}
                )
                await connection.execute(
                    text("DELETE FROM enrollments WHERE id = :id"), {"id": enrollment_id}
                )
                await connection.execute(
                    text("DELETE FROM courses WHERE id = :id"), {"id": course_id}
                )
                await connection.execute(
                    text("DELETE FROM users WHERE id IN (:student, :instructor)"),
                    {"student": user_id, "instructor": instructor_id},
                )
                await connection.execute(text("DELETE FROM tenants WHERE id = :id"), {"id": tenant_id})
            await engine.dispose()

    asyncio.run(run())
