from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.contracts.common import ExplanationMode, InternalRequestContext


class StartChatSessionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    context: InternalRequestContext
    mode: ExplanationMode = "intermediate"

    @model_validator(mode="after")
    def reject_admin_chat(self):
        if self.context.role == "admin":
            raise ValueError("Admin is not authorized to use the AI Tutor chat.")
        return self


class SendChatMessageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    context: InternalRequestContext
    message: str = Field(min_length=1, max_length=4000)

    @field_validator("message")
    @classmethod
    def trim_message(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("message must contain non-whitespace text")
        return normalized

    @model_validator(mode="after")
    def reject_admin_chat(self):
        if self.context.role == "admin":
            raise ValueError("Admin is not authorized to use the AI Tutor chat.")
        return self


class SetChatModeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    context: InternalRequestContext
    mode: ExplanationMode

    @model_validator(mode="after")
    def reject_admin_chat(self):
        if self.context.role == "admin":
            raise ValueError("Admin is not authorized to use the AI Tutor chat.")
        return self


class StartChatSessionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_id: UUID
    mode: ExplanationMode


class ModeUpdateResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: ExplanationMode


class CitationSource(BaseModel):
    model_config = ConfigDict(extra="forbid")

    chunk_id: UUID
    lecture_id: UUID
    lecture_title: str = Field(min_length=1, max_length=200)
    timestamp_seconds: int | None = Field(default=None, ge=0)
    page_number: int | None = Field(default=None, ge=1)


class ChatMessageResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reply: str = Field(min_length=1)
    sources: list[CitationSource]
    mode: ExplanationMode
    no_context: bool = False
    recommended_mode: ExplanationMode | None = None


class LectureSummaryResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    summary: str = Field(min_length=1)
    key_points: list[str] = Field(min_length=1, max_length=20)
