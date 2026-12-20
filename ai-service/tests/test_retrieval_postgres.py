from __future__ import annotations

import asyncio
import os
from uuid import uuid4

import pytest
from sqlalchemy import insert, text
from sqlalchemy.engine import make_url

from app.contracts.common import InternalRequestContext
from app.db.engine import create_ai_database_engine
from app.db.schema import courses, document_chunks, enrollments, lectures, modules, tenants, users
from app.embeddings.models import EmbeddingVector
from app.retrieval.errors import CourseAccessDeniedError
from app.retrieval.repository import search_course_chunks
from app.retrieval.service import PostgresCourseRetriever


def test_postgres_retrieval_is_course_and_tenant_scoped_with_role_checks() -> None:
    # P4 uses a separate, explicitly named test-only variable so the older P3
    # database-gated tests cannot accidentally connect to the P4 database.
    p4_database_url = os.getenv("P4_AI_TEST_DATABASE_URL")
    if p4_database_url:
        if (
            os.getenv("P4_TEST_MODE", "").lower() != "true"
            or os.getenv("P4_TEST_DATABASE_NAME") != "vertexlearn_phase4_test"
        ):
            raise RuntimeError("Safety stop: P4 retrieval tests require the verified P4 test mode")
        database_url = p4_database_url
        expected_host = "127.0.0.1"
        expected_port = 5434
        expected_database = "vertexlearn_phase4_test"
        expected_user = "vertexlearn_phase4_test"
    else:
        database_url = os.getenv("AI_TEST_DATABASE_URL")
        if not database_url:
            pytest.skip(
                "Set P4_AI_TEST_DATABASE_URL via the P4 test environment, or "
                "AI_TEST_DATABASE_URL for the isolated Phase 3 test database"
            )
        expected_host = "127.0.0.1"
        expected_port = 5433
        expected_database = "vertexlearn_phase3_test"
        expected_user = None

    parsed = make_url(database_url)
    if (
        parsed.drivername != "postgresql+asyncpg"
        or parsed.host != expected_host
        or parsed.port != expected_port
        or parsed.database != expected_database
        or (expected_user is not None and parsed.username != expected_user)
        or (p4_database_url and parsed.password != "vertexlearn_p4_test_only")
    ):
        raise RuntimeError(
            "Safety stop: retrieval integration tests only allow the explicitly "
            "configured isolated Phase 3 or Phase 4 localhost test database"
        )

    async def run() -> None:
        engine = create_ai_database_engine(database_url)
        tenant_a, tenant_b = uuid4(), uuid4()
        instructor_a, instructor_b, instructor_c = uuid4(), uuid4(), uuid4()
        student_a = uuid4()
        course_a, course_b, course_c = uuid4(), uuid4(), uuid4()
        module_a, module_b, module_c = uuid4(), uuid4(), uuid4()
        lecture_a, lecture_b, lecture_c = uuid4(), uuid4(), uuid4()
        nonce = uuid4().hex
        now_sql = text("SELECT now()")
        query_vector = [1.0] + [0.0] * 1535
        orthogonal_b = [0.0, 1.0] + [0.0] * 1534
        orthogonal_c = [0.0, 0.0, 1.0] + [0.0] * 1533
        try:
            async with engine.begin() as connection:
                moment = (await connection.execute(now_sql)).scalar_one()
                await connection.execute(insert(tenants), [
                    {"id": tenant_a, "name": "P3 retrieval tenant A", "slug": f"p3ra-{nonce}"},
                    {"id": tenant_b, "name": "P3 retrieval tenant B", "slug": f"p3rb-{nonce}"},
                ])
                await connection.execute(insert(users), [
                    {"id": instructor_a, "tenant_id": tenant_a, "full_name": "Synthetic Instructor A", "email": f"instructor-a-{nonce}@example.invalid", "password_hash": "synthetic-not-a-credential"},
                    {"id": instructor_b, "tenant_id": tenant_a, "full_name": "Synthetic Instructor B", "email": f"instructor-b-{nonce}@example.invalid", "password_hash": "synthetic-not-a-credential"},
                    {"id": instructor_c, "tenant_id": tenant_b, "full_name": "Synthetic Instructor C", "email": f"instructor-c-{nonce}@example.invalid", "password_hash": "synthetic-not-a-credential"},
                    {"id": student_a, "tenant_id": tenant_a, "full_name": "Synthetic Student A", "email": f"student-a-{nonce}@example.invalid", "password_hash": "synthetic-not-a-credential"},
                ])
                await connection.execute(insert(courses), [
                    {"id": course_a, "tenant_id": tenant_a, "instructor_id": instructor_a, "title": "Synthetic Course A", "status": "approved"},
                    {"id": course_b, "tenant_id": tenant_a, "instructor_id": instructor_b, "title": "Synthetic Course B", "status": "approved"},
                    {"id": course_c, "tenant_id": tenant_b, "instructor_id": instructor_c, "title": "Synthetic Course C", "status": "approved"},
                ])
                await connection.execute(insert(modules), [
                    {"id": module_a, "tenant_id": tenant_a, "course_id": course_a, "title": "Module A", "order_index": 0},
                    {"id": module_b, "tenant_id": tenant_a, "course_id": course_b, "title": "Module B", "order_index": 0},
                    {"id": module_c, "tenant_id": tenant_b, "course_id": course_c, "title": "Module C", "order_index": 0},
                ])
                await connection.execute(insert(lectures), [
                    {"id": lecture_a, "tenant_id": tenant_a, "module_id": module_a, "title": "Synthetic Lecture A", "order_index": 0},
                    {"id": lecture_b, "tenant_id": tenant_a, "module_id": module_b, "title": "Synthetic Lecture B", "order_index": 0},
                    {"id": lecture_c, "tenant_id": tenant_b, "module_id": module_c, "title": "Synthetic Lecture C", "order_index": 0},
                ])
                await connection.execute(insert(enrollments), {
                    "tenant_id": tenant_a,
                    "user_id": student_a,
                    "course_id": course_a,
                })
                await connection.execute(insert(document_chunks), [
                    {
                        "id": uuid4(), "tenant_id": tenant_a, "course_id": course_a,
                        "module_id": module_a, "lecture_id": lecture_a, "source_type": "synthetic_document",
                        "source_hash": "a" * 64, "chunk_index": 0, "content": "Synthetic passage for course A.",
                        "source_metadata": {"classification": "synthetic"}, "embedding": query_vector,
                        "embedding_model": "gemini-embedding-2", "embedded_at": moment,
                        "created_at": moment, "updated_at": moment,
                    },
                    {
                        "id": uuid4(), "tenant_id": tenant_a, "course_id": course_b,
                        "module_id": module_b, "lecture_id": lecture_b, "source_type": "synthetic_document",
                        "source_hash": "b" * 64, "chunk_index": 0, "content": "Synthetic passage for course B.",
                        "source_metadata": {"classification": "synthetic"}, "embedding": orthogonal_b,
                        "embedding_model": "gemini-embedding-2", "embedded_at": moment,
                        "created_at": moment, "updated_at": moment,
                    },
                    {
                        "id": uuid4(), "tenant_id": tenant_b, "course_id": course_c,
                        "module_id": module_c, "lecture_id": lecture_c, "source_type": "synthetic_document",
                        "source_hash": "c" * 64, "chunk_index": 0, "content": "Synthetic passage for tenant B.",
                        "source_metadata": {"classification": "synthetic"}, "embedding": orthogonal_c,
                        "embedding_model": "gemini-embedding-2", "embedded_at": moment,
                        "created_at": moment, "updated_at": moment,
                    },
                ])

            retriever = PostgresCourseRetriever(engine)
            student_context = InternalRequestContext(
                tenant_id=tenant_a, user_id=student_a, role="student", course_id=course_a,
            )
            results = await retriever.retrieve(student_context, EmbeddingVector(values=query_vector))
            assert len(results) == 1
            assert results[0].lecture_id == lecture_a
            assert results[0].lecture_title == "Synthetic Lecture A"
            assert results[0].content == "Synthetic passage for course A."
            assert results[0].similarity > 0.99

            instructor_context = InternalRequestContext(
                tenant_id=tenant_a, user_id=instructor_a, role="instructor", course_id=course_a,
            )
            instructor_results = await retriever.retrieve(instructor_context, EmbeddingVector(values=query_vector))
            assert [item.lecture_id for item in instructor_results] == [lecture_a]

            # An enrolled student cannot jump into another course in the same tenant.
            with pytest.raises(CourseAccessDeniedError):
                await retriever.retrieve(
                    student_context.model_copy(update={"course_id": course_b}),
                    EmbeddingVector(values=query_vector),
                )

            # A non-owning instructor cannot retrieve another instructor's course.
            with pytest.raises(CourseAccessDeniedError):
                await retriever.retrieve(
                    instructor_context.model_copy(update={"user_id": instructor_b}),
                    EmbeddingVector(values=query_vector),
                )

            # Admin is explicitly excluded from the AI Tutor retrieval path.
            with pytest.raises(CourseAccessDeniedError):
                await retriever.retrieve(
                    student_context.model_copy(update={"role": "admin"}),
                    EmbeddingVector(values=query_vector),
                )

            # A caller from another tenant cannot assert ownership of course A.
            wrong_tenant_context = InternalRequestContext(
                tenant_id=tenant_b, user_id=instructor_c, role="instructor", course_id=course_a,
            )
            with pytest.raises(CourseAccessDeniedError):
                await retriever.retrieve(wrong_tenant_context, EmbeddingVector(values=query_vector))

            # A mismatched tenant/course pair returns no rows even when the repository
            # is exercised directly, proving both mandatory SQL filters are active.
            async with engine.connect() as connection:
                mismatch_context = student_context.model_copy(update={"tenant_id": tenant_b})
                mismatch_rows = await search_course_chunks(
                    connection, mismatch_context, EmbeddingVector(values=query_vector)
                )
                assert mismatch_rows == []

            # Optional module/lecture scope further narrows a valid course query.
            narrowed = student_context.model_copy(update={"module_id": module_b})
            assert await retriever.retrieve(narrowed, EmbeddingVector(values=query_vector)) == []
        finally:
            async with engine.begin() as connection:
                await connection.execute(text("DELETE FROM document_chunks WHERE tenant_id IN (:a, :b)"), {"a": tenant_a, "b": tenant_b})
                await connection.execute(text("DELETE FROM lectures WHERE id IN (:a, :b, :c)"), {"a": lecture_a, "b": lecture_b, "c": lecture_c})
                await connection.execute(text("DELETE FROM modules WHERE id IN (:a, :b, :c)"), {"a": module_a, "b": module_b, "c": module_c})
                await connection.execute(text("DELETE FROM enrollments WHERE tenant_id IN (:a, :b)"), {"a": tenant_a, "b": tenant_b})
                await connection.execute(text("DELETE FROM courses WHERE id IN (:a, :b, :c)"), {"a": course_a, "b": course_b, "c": course_c})
                await connection.execute(text("DELETE FROM users WHERE id IN (:a, :b, :c, :d)"), {"a": instructor_a, "b": instructor_b, "c": instructor_c, "d": student_a})
                await connection.execute(text("DELETE FROM tenants WHERE id IN (:a, :b)"), {"a": tenant_a, "b": tenant_b})
            await engine.dispose()

    asyncio.run(run())
