from __future__ import annotations

import asyncio
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy.dialects import postgresql

from app.contracts.common import InternalRequestContext
from app.embeddings.models import EmbeddingVector
from app.retrieval.authorization import assert_course_read_access
from app.retrieval.errors import CourseAccessDeniedError
from app.retrieval.models import RetrievalRequest
from app.retrieval.repository import build_similarity_statement


def make_context(*, role: str = "student", module_id=None, lecture_id=None):
    return InternalRequestContext(
        tenant_id=uuid4(),
        user_id=uuid4(),
        role=role,
        course_id=uuid4(),
        module_id=module_id,
        lecture_id=lecture_id,
    )


def make_embedding(values=None):
    vector = values or ([1.0] + [0.0] * 1535)
    return EmbeddingVector(values=vector)


def test_retrieval_request_rejects_invalid_top_k_and_invalid_vector_length() -> None:
    with pytest.raises(ValidationError):
        RetrievalRequest(query_embedding=make_embedding(), top_k=11)
    with pytest.raises(ValidationError):
        EmbeddingVector(values=[0.1] * 1535)


def test_similarity_statement_always_filters_tenant_and_course() -> None:
    context = make_context()
    statement = build_similarity_statement(context, make_embedding(), top_k=5)
    compiled = statement.compile(dialect=postgresql.dialect())
    parameters = list(compiled.params.values())

    assert str(context.tenant_id) in {str(value) for value in parameters}
    assert str(context.course_id) in {str(value) for value in parameters}
    sql = str(compiled)
    assert 'document_chunks.tenant_id' in sql
    assert 'document_chunks.course_id' in sql
    assert 'cosine_distance' not in sql
    assert '<=>' in sql


def test_optional_module_and_lecture_context_narrow_retrieval() -> None:
    module_id = uuid4()
    lecture_id = uuid4()
    context = make_context(module_id=module_id, lecture_id=lecture_id)
    statement = build_similarity_statement(context, make_embedding())
    compiled = statement.compile(dialect=postgresql.dialect())
    parameters = [str(value) for value in compiled.params.values()]

    assert str(context.tenant_id) in parameters
    assert str(context.course_id) in parameters
    assert str(module_id) in parameters
    assert str(lecture_id) in parameters


def test_similarity_statement_rejects_zero_vector_and_out_of_range_top_k() -> None:
    context = make_context()
    with pytest.raises(ValueError, match="non-zero"):
        build_similarity_statement(context, make_embedding([0.0] * 1536))
    with pytest.raises(ValueError, match="top_k"):
        build_similarity_statement(context, make_embedding(), top_k=0)


class _FakeResult:
    def __init__(self, row=None, first_row=None):
        self._row = row
        self._first_row = first_row

    def mappings(self):
        return self

    def one_or_none(self):
        return self._row

    def first(self):
        return self._first_row


class _FakeConnection:
    def __init__(self, results):
        self._results = list(results)
        self.calls = 0

    async def execute(self, _statement):
        self.calls += 1
        return self._results.pop(0)


@pytest.mark.parametrize(
    "role,course_row,enrollment_row,allowed",
    [
        ("student", {"id": uuid4(), "instructor_id": uuid4(), "status": "approved"}, (uuid4(),), True),
        ("student", {"id": uuid4(), "instructor_id": uuid4(), "status": "approved"}, None, False),
        ("student", {"id": uuid4(), "instructor_id": uuid4(), "status": "pending"}, (uuid4(),), False),
        ("instructor", {"id": uuid4(), "instructor_id": None, "status": "approved"}, None, True),
        ("instructor", {"id": uuid4(), "instructor_id": None, "status": "approved"}, None, False),
        ("admin", {"id": uuid4(), "instructor_id": uuid4(), "status": "approved"}, None, False),
    ],
)
def test_course_access_rules(role, course_row, enrollment_row, allowed) -> None:
    context = make_context(role=role)
    if role == "instructor" and course_row is not None:
        course_row["instructor_id"] = context.user_id if allowed else uuid4()
    results = [_FakeResult(row=course_row)]
    if role == "student":
        results.append(_FakeResult(first_row=enrollment_row))
    connection = _FakeConnection(results)

    async def run():
        if allowed:
            await assert_course_read_access(connection, context)
        else:
            with pytest.raises(CourseAccessDeniedError):
                await assert_course_read_access(connection, context)

    asyncio.run(run())
    if role == "admin":
        assert connection.calls == 0, "Admin must be denied before database access"
