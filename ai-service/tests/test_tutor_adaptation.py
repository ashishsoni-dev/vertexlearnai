from __future__ import annotations

from uuid import uuid4

from fastapi.testclient import TestClient

from app.adaptation.models import ModuleMasteryResponse
from app.core.config import Settings
from app.main import create_app
from app.tutor.models import TutorAnswer, TutorSessionState


def test_tutor_returns_mastery_suggestion_without_overriding_explicit_session_mode(service_token):
    session_id = uuid4()
    lecture_id = uuid4()

    class FakeSessions:
        async def load_session(self, context, requested_session_id):
            assert requested_session_id == session_id
            return TutorSessionState(session_id=session_id, mode="advanced", history=[])

        async def append_turn(self, *args):
            return None

    class FakeTutorService:
        async def answer(self, context, question, mode, *, history, idempotency_key):
            assert mode == "advanced"
            return TutorAnswer(
                reply="Synthetic grounded explanation.",
                sources=[{
                    "chunk_id": uuid4(),
                    "lecture_id": lecture_id,
                    "lecture_title": "Synthetic Lecture",
                    "timestamp_seconds": 5,
                    "page_number": None,
                }],
                mode=mode,
                no_context=False,
            )

    class FakeTutorRuntime:
        sessions = FakeSessions()
        service = FakeTutorService()

        async def close(self):
            return None

    class FakeAdaptationService:
        async def get_module_mastery(self, context):
            return ModuleMasteryResponse(
                course_id=context.course_id,
                module_id=context.module_id,
                module_title="Synthetic Module",
                assessment_status="assessed",
                eligible_answer_count=5,
                correct_answer_count=1,
                mastery_percent=20.0,
                recommended_explanation_mode="beginner",
                recommended_quiz_difficulty="beginner",
            )

    class FakeAdaptationRuntime:
        service = FakeAdaptationService()

        async def close(self):
            return None

    client = TestClient(create_app(
        Settings(app_env="test", internal_service_token=service_token),
        tutor_runtime=FakeTutorRuntime(),
        adaptation_runtime=FakeAdaptationRuntime(),
    ))
    context = {
        "tenant_id": "10000000-0000-4000-8000-000000000001",
        "user_id": "10000000-0000-4000-8000-000000000002",
        "role": "student",
        "course_id": "10000000-0000-4000-8000-000000000003",
        "module_id": "10000000-0000-4000-8000-000000000004",
        "request_id": "tutor-adaptation-1",
    }
    response = client.post(
        f"/_internal/v1/ai/chat/sessions/{session_id}/messages",
        headers={"X-Internal-Service-Token": service_token},
        json={"context": context, "message": "Explain this module."},
    )
    assert response.status_code == 200
    assert response.json()["mode"] == "advanced"
    assert response.json()["recommended_mode"] == "beginner"
