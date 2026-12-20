from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


ExplanationMode = Literal["beginner", "intermediate", "advanced"]
InternalActorRole = Literal["student", "instructor", "admin"]


class InternalRequestContext(BaseModel):
    """Authorization context asserted by the trusted Express backend.

    The browser must never construct this object. Express creates it only after
    authentication, tenant membership, enrollment, or course-ownership checks.
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    tenant_id: UUID
    user_id: UUID
    role: InternalActorRole
    course_id: UUID
    module_id: UUID | None = None
    lecture_id: UUID | None = None
    request_id: str | None = Field(default=None, min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
