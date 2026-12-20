from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_learning_tools_routes_require_internal_authentication(service_token):
    client = TestClient(create_app(Settings(app_env="test", internal_service_token=service_token)))
    response = client.post("/_internal/v1/ai/learning-tools/lectures/summary", json={})
    assert response.status_code == 401


def test_learning_tools_routes_fail_closed_without_runtime(service_token):
    client = TestClient(create_app(Settings(app_env="test", internal_service_token=service_token)))
    response = client.post(
        "/_internal/v1/ai/learning-tools/lectures/summary",
        headers={"X-Internal-Service-Token": service_token},
        json={
            "context": {
                "tenant_id": "10000000-0000-4000-8000-000000000001",
                "user_id": "10000000-0000-4000-8000-000000000002",
                "role": "student",
                "course_id": "10000000-0000-4000-8000-000000000003",
                "module_id": "10000000-0000-4000-8000-000000000004",
                "lecture_id": "10000000-0000-4000-8000-000000000005",
                "request_id": "learning-route-1",
            }
        },
    )
    assert response.status_code == 503
    assert response.json()["detail"] == "AI learning tools are not configured safely."


def test_quiz_draft_route_rejects_admin_before_runtime(service_token):
    client = TestClient(create_app(Settings(app_env="test", internal_service_token=service_token)))
    response = client.post(
        "/_internal/v1/ai/learning-tools/lectures/quiz-drafts",
        headers={"X-Internal-Service-Token": service_token},
        json={
            "context": {
                "tenant_id": "10000000-0000-4000-8000-000000000001",
                "user_id": "10000000-0000-4000-8000-000000000002",
                "role": "admin",
                "course_id": "10000000-0000-4000-8000-000000000003",
                "module_id": "10000000-0000-4000-8000-000000000004",
                "lecture_id": "10000000-0000-4000-8000-000000000005",
                "request_id": "learning-route-2",
            }
        },
    )
    assert response.status_code == 422


def test_summary_route_returns_provider_independent_no_context_result(service_token):
    from uuid import UUID

    from app.contracts.learning_tools import LectureSummaryResponse

    class FakeService:
        async def summarize_lecture(self, body):
            return LectureSummaryResponse(
                status="no_context",
                lecture_id=body.context.lecture_id,
                lecture_title="Empty synthetic lecture",
                key_points=[],
                citations=[],
            )

    class FakeRuntime:
        service = FakeService()

        async def close(self):
            return None

    client = TestClient(create_app(
        Settings(app_env="test", internal_service_token=service_token),
        learning_tools_runtime=FakeRuntime(),
    ))
    response = client.post(
        "/_internal/v1/ai/learning-tools/lectures/summary",
        headers={"X-Internal-Service-Token": service_token},
        json={
            "context": {
                "tenant_id": "10000000-0000-4000-8000-000000000001",
                "user_id": "10000000-0000-4000-8000-000000000002",
                "role": "student",
                "course_id": "10000000-0000-4000-8000-000000000003",
                "module_id": "10000000-0000-4000-8000-000000000004",
                "lecture_id": "10000000-0000-4000-8000-000000000005",
                "request_id": "learning-route-no-context",
            }
        },
    )
    assert response.status_code == 200
    assert response.json()["status"] == "no_context"
    assert response.json()["key_points"] == []
