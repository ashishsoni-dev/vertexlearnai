from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.contracts.common import InternalRequestContext


class ModuleMasteryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    context: InternalRequestContext

    @model_validator(mode="after")
    def require_student_module_context(self) -> "ModuleMasteryRequest":
        if self.context.role != "student":
            raise ValueError("Module mastery is available only for the authenticated student.")
        if self.context.module_id is None:
            raise ValueError("A trusted module_id is required.")
        return self


class EmbeddingRecommendationsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    context: InternalRequestContext
    top_k: int = Field(default=3, ge=1, le=5)

    @model_validator(mode="after")
    def require_student_context(self) -> "EmbeddingRecommendationsRequest":
        if self.context.role != "student":
            raise ValueError("Embedding recommendations are available only for the authenticated student.")
        return self
