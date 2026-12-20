from __future__ import annotations

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncConnection

from app.contracts.common import InternalRequestContext
from app.db.schema import courses, enrollments
from app.retrieval.errors import CourseAccessDeniedError


async def assert_course_read_access(
    connection: AsyncConnection,
    context: InternalRequestContext,
) -> None:
    """Re-check the server-asserted actor against current tenant/course records.

    Express remains the public authentication boundary. This second check is
    defense in depth before any vector query: students must be enrolled in an
    approved course; instructors must own the course; Admin is not allowed to
    use the AI Tutor retrieval path.
    """
    if context.role == "admin":
        raise CourseAccessDeniedError("Course access is not authorized for this AI operation.")

    course_result = await connection.execute(
        select(
            courses.c.id,
            courses.c.instructor_id,
            courses.c.status,
        ).where(
            courses.c.tenant_id == context.tenant_id,
            courses.c.id == context.course_id,
        ).limit(1)
    )
    course = course_result.mappings().one_or_none()
    if course is None:
        raise CourseAccessDeniedError("Course access is not authorized for this AI operation.")

    if context.role == "instructor":
        if course["instructor_id"] != context.user_id:
            raise CourseAccessDeniedError("Course access is not authorized for this AI operation.")
        return

    if context.role == "student" and course["status"] == "approved":
        enrollment_result = await connection.execute(
            select(enrollments.c.id).where(
                and_(
                    enrollments.c.tenant_id == context.tenant_id,
                    enrollments.c.user_id == context.user_id,
                    enrollments.c.course_id == context.course_id,
                )
            ).limit(1)
        )
        if enrollment_result.first() is not None:
            return

    raise CourseAccessDeniedError("Course access is not authorized for this AI operation.")
