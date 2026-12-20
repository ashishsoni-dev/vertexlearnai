from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

from sqlalchemy import desc, func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.exc import SQLAlchemyError

from app.contracts.common import ExplanationMode, InternalRequestContext
from app.db.schema import ai_chat_messages, ai_chat_sessions
from app.retrieval.authorization import assert_course_read_access
from app.retrieval.errors import CourseAccessDeniedError, RetrievalUnavailableError
from app.tutor.errors import ChatSessionNotFoundError
from app.tutor.models import TutorHistoryMessage, TutorSessionState


class PostgresTutorSessionRepository:
    """Persist chat sessions/messages under tenant, actor and course scope."""

    def __init__(self, engine: AsyncEngine) -> None:
        self._engine = engine

    async def create_session(
        self,
        context: InternalRequestContext,
        mode: ExplanationMode,
    ) -> UUID:
        try:
            async with self._engine.begin() as connection:
                await assert_course_read_access(connection, context)
                session_id = uuid4()
                await connection.execute(insert(ai_chat_sessions).values(
                    id=session_id,
                    tenant_id=context.tenant_id,
                    user_id=context.user_id,
                    course_id=context.course_id,
                    mode=mode,
                ))
                return session_id
        except (CourseAccessDeniedError, RetrievalUnavailableError):
            raise
        except SQLAlchemyError as exc:
            raise RetrievalUnavailableError() from exc

    async def load_session(
        self,
        context: InternalRequestContext,
        session_id: UUID,
    ) -> TutorSessionState:
        try:
            async with self._engine.begin() as connection:
                await assert_course_read_access(connection, context)
                result = await connection.execute(
                    select(ai_chat_sessions).where(
                        ai_chat_sessions.c.id == session_id,
                        ai_chat_sessions.c.tenant_id == context.tenant_id,
                        ai_chat_sessions.c.user_id == context.user_id,
                        ai_chat_sessions.c.course_id == context.course_id,
                    ).limit(1)
                )
                session = result.mappings().one_or_none()
                if session is None:
                    raise ChatSessionNotFoundError()
                message_result = await connection.execute(
                    select(ai_chat_messages.c.sender, ai_chat_messages.c.content)
                    .where(
                        ai_chat_messages.c.tenant_id == context.tenant_id,
                        ai_chat_messages.c.session_id == session_id,
                    )
                    .order_by(desc(ai_chat_messages.c.created_at), desc(ai_chat_messages.c.id))
                    .limit(12)
                )
                history = [
                    TutorHistoryMessage(
                        role="assistant" if row.sender == "ai" else "user",
                        content=row.content,
                    )
                    for row in reversed(message_result.fetchall())
                ]
                return TutorSessionState(session_id=session_id, mode=session["mode"], history=history)
        except (CourseAccessDeniedError, ChatSessionNotFoundError, RetrievalUnavailableError):
            raise
        except SQLAlchemyError as exc:
            raise RetrievalUnavailableError() from exc

    async def append_turn(
        self,
        context: InternalRequestContext,
        session_id: UUID,
        question: str,
        answer: str,
        citations: list[dict],
    ) -> None:
        try:
            async with self._engine.begin() as connection:
                await assert_course_read_access(connection, context)
                session_result = await connection.execute(
                    select(ai_chat_sessions.c.id).where(
                        ai_chat_sessions.c.id == session_id,
                        ai_chat_sessions.c.tenant_id == context.tenant_id,
                        ai_chat_sessions.c.user_id == context.user_id,
                        ai_chat_sessions.c.course_id == context.course_id,
                    ).with_for_update().limit(1)
                )
                if session_result.first() is None:
                    raise ChatSessionNotFoundError()
                source_lecture_ids = list(dict.fromkeys(UUID(str(item["lecture_id"])) for item in citations))
                moment = datetime.now(timezone.utc)
                await connection.execute(insert(ai_chat_messages), [
                    {
                        "id": uuid4(), "tenant_id": context.tenant_id,
                        "session_id": session_id, "sender": "user", "content": question,
                        "source_lecture_ids": [], "citations": [], "created_at": moment,
                    },
                    {
                        "id": uuid4(), "tenant_id": context.tenant_id,
                        "session_id": session_id, "sender": "ai", "content": answer,
                        "source_lecture_ids": source_lecture_ids, "citations": citations,
                        "created_at": moment + timedelta(microseconds=1),
                    },
                ])
                await connection.execute(
                    update(ai_chat_sessions)
                    .where(ai_chat_sessions.c.id == session_id)
                    .values(updated_at=func.now())
                )
        except (CourseAccessDeniedError, ChatSessionNotFoundError, RetrievalUnavailableError):
            raise
        except SQLAlchemyError as exc:
            raise RetrievalUnavailableError() from exc

    async def set_mode(
        self,
        context: InternalRequestContext,
        session_id: UUID,
        mode: ExplanationMode,
    ) -> None:
        try:
            async with self._engine.begin() as connection:
                await assert_course_read_access(connection, context)
                result = await connection.execute(
                    update(ai_chat_sessions)
                    .where(
                        ai_chat_sessions.c.id == session_id,
                        ai_chat_sessions.c.tenant_id == context.tenant_id,
                        ai_chat_sessions.c.user_id == context.user_id,
                        ai_chat_sessions.c.course_id == context.course_id,
                    )
                    .values(mode=mode, updated_at=func.now())
                )
                if result.rowcount != 1:
                    raise ChatSessionNotFoundError()
        except (CourseAccessDeniedError, ChatSessionNotFoundError, RetrievalUnavailableError):
            raise
        except SQLAlchemyError as exc:
            raise RetrievalUnavailableError() from exc
