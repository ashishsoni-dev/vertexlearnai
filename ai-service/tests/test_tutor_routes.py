from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_tutor_routes_require_internal_authentication(service_token):
    client = TestClient(create_app(Settings(app_env="test", internal_service_token=service_token)))
    response = client.post(
        "/_internal/v1/ai/chat/sessions",
        json={
            "context": {
                "tenant_id": "10000000-0000-4000-8000-000000000001",
                "user_id": "10000000-0000-4000-8000-000000000002",
                "role": "student",
                "course_id": "10000000-0000-4000-8000-000000000003",
            },
            "mode": "beginner",
        },
    )
    assert response.status_code == 401


def test_tutor_routes_fail_closed_when_runtime_is_not_configured(service_token):
    client = TestClient(create_app(Settings(app_env="test", internal_service_token=service_token)))
    response = client.post(
        "/_internal/v1/ai/chat/sessions",
        headers={"X-Internal-Service-Token": service_token},
        json={
            "context": {
                "tenant_id": "10000000-0000-4000-8000-000000000001",
                "user_id": "10000000-0000-4000-8000-000000000002",
                "role": "student",
                "course_id": "10000000-0000-4000-8000-000000000003",
            },
            "mode": "beginner",
        },
    )
    assert response.status_code == 503
    assert response.json()["detail"] == "AI Tutor is not configured safely."


def test_tutor_session_message_route_returns_grounded_citations_and_persists_turn(service_token):
    from uuid import uuid4

    from app.tutor.models import TutorAnswer, TutorHistoryMessage, TutorSessionState

    session_id = uuid4()
    chunk_id = uuid4()
    lecture_id = uuid4()

    class FakeSessions:
        def __init__(self):
            self.turns = []

        async def create_session(self, context, mode):
            return session_id

        async def load_session(self, context, requested_session_id):
            assert requested_session_id == session_id
            return TutorSessionState(session_id=session_id, mode="beginner", history=[])

        async def append_turn(self, context, requested_session_id, question, answer, citations):
            self.turns.append((question, answer, citations))

        async def set_mode(self, context, requested_session_id, mode):
            assert mode == "advanced"

    class FakeService:
        async def answer(self, context, question, mode, *, history, idempotency_key):
            assert idempotency_key.endswith("request-456")
            return TutorAnswer(
                reply="The lesson explains scheduling.",
                sources=[{
                    "chunk_id": chunk_id,
                    "lecture_id": lecture_id,
                    "lecture_title": "Operating Systems",
                    "timestamp_seconds": 30,
                    "page_number": None,
                }],
                mode=mode,
                no_context=False,
            )

    class FakeRuntime:
        def __init__(self):
            self.sessions = FakeSessions()
            self.service = FakeService()

        async def close(self):
            return None

    runtime = FakeRuntime()
    client = TestClient(create_app(
        Settings(app_env="test", internal_service_token=service_token),
        tutor_runtime=runtime,
    ))
    headers = {"X-Internal-Service-Token": service_token}
    context = {
        "tenant_id": "10000000-0000-4000-8000-000000000001",
        "user_id": "10000000-0000-4000-8000-000000000002",
        "role": "student",
        "course_id": "10000000-0000-4000-8000-000000000003",
        "request_id": "request-456",
    }

    created = client.post(
        "/_internal/v1/ai/chat/sessions",
        headers=headers,
        json={"context": context, "mode": "beginner"},
    )
    assert created.status_code == 201
    assert created.json()["session_id"] == str(session_id)

    response = client.post(
        f"/_internal/v1/ai/chat/sessions/{session_id}/messages",
        headers=headers,
        json={"context": context, "message": "Explain scheduling."},
    )
    assert response.status_code == 200
    assert response.json()["reply"] == "The lesson explains scheduling."
    assert response.json()["sources"][0]["chunk_id"] == str(chunk_id)
    assert response.json()["no_context"] is False
    assert runtime.sessions.turns[0][0] == "Explain scheduling."

    mode_response = client.put(
        f"/_internal/v1/ai/chat/sessions/{session_id}/mode",
        headers=headers,
        json={"context": context, "mode": "advanced"},
    )
    assert mode_response.status_code == 200
