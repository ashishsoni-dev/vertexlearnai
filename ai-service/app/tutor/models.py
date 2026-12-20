from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.contracts.common import ExplanationMode
from app.contracts.chat import CitationSource


class TutorHistoryMessage(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class TutorGeneration(BaseModel):
    """Structured provider result; citations must identify retrieved chunk IDs."""

    model_config = ConfigDict(extra="forbid", frozen=True)
    answer: str = Field(min_length=1, max_length=8000)
    cited_chunk_ids: list[UUID] = Field(default_factory=list, max_length=10)
    no_context: bool = False
    prompt_token_count: int | None = Field(default=None, ge=0)

    @field_validator("answer")
    @classmethod
    def trim_answer(cls, value: str) -> str:
        result = value.strip()
        if not result:
            raise ValueError("answer must not be blank")
        return result


class TutorAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    reply: str = Field(min_length=1, max_length=8000)
    sources: list[CitationSource] = Field(max_length=10)
    mode: ExplanationMode
    no_context: bool = False


class TutorPromptInput(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    question: str = Field(min_length=1, max_length=4000)
    mode: ExplanationMode
    history: list[TutorHistoryMessage] = Field(default_factory=list, max_length=12)
    retrieved_sources: list[dict] = Field(min_length=1, max_length=10)


class TutorSessionState(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    session_id: UUID
    mode: ExplanationMode
    history: list[TutorHistoryMessage] = Field(default_factory=list, max_length=12)
