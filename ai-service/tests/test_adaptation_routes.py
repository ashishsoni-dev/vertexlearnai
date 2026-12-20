from __future__ import annotations

from uuid import uuid4

from fastapi.testclient import TestClient

from app.adaptation.models import EmbeddingRecommendationsResponse, ModuleMasteryResponse
from app.core.config import Settings
from app.main import create_app


def _context(*, role: str = "student", include_module: bool = True) -> dict[str, str]:
    context = {
        "tenant_id": "10000000-0000-4000-8000-000000000001",
        "user_id": "10000000-0000-4000-8000-000000000002",
        "role": role,
        "course_id": "10000000-0000-4000-8000-000000000003",
    }
    if include_module:
        context["module_id"] = "10000000-0000-4000-8000-000000000004"
    return context


def test_adaptation_routes_require_internal_service_auth(service_token):
    client = TestClient(create_app(Settings(app_env="test", internal_service_token=service_token)))
    response = client.post(
        "/_internal/v1/ai/adaptation/module-mastery",
        json={"context": _context()},
    )
    assert response.status_code == 401


def test_adaptation_routes_fail_closed_without_database_runtime(service_token):
    # The P4 environment intentionally provides AI_DATABASE_URL for real
    # PostgreSQL isolation tests. Override it so this test exercises the
    # no-runtime fail-closed path rather than connecting to the P4 database.
    settings = Settings(
        app_env="test",
        internal_service_token=service_token,
        database_url=None,
    )
    client = TestClient(create_app(settings))
    response = client.post(
        "/_internal/v1/ai/adaptation/module-mastery",
        headers={"X-Internal-Service-Token": service_token},
        json={"context": _context()},
    )
    assert response.status_code == 503


def test_admin_cannot_request_module_mastery(service_token):
    client = TestClient(create_app(Settings(app_env="test", internal_service_token=service_token)))
    response = client.post(
        "/_internal/v1/ai/adaptation/module-mastery",
        headers={"X-Internal-Service-Token": service_token},
        json={"context": _context(role="admin")},
    )
    assert response.status_code == 422


def test_module_mastery_endpoint_returns_separate_chat_and_quiz_defaults(service_token):
    module_id = uuid4()
    course_id = uuid4()

    class FakeService:
        async def get_module_mastery(self, context):
            return ModuleMasteryResponse(
                course_id=course_id,
                module_id=module_id,
                module_title="Synthetic Module",
                assessment_status="assessed",
                eligible_answer_count=5,
                correct_answer_count=1,
                mastery_percent=20.0,
                recommended_explanation_mode="beginner",
                recommended_quiz_difficulty="beginner",
            )

        async def get_embedding_recommendations(self, context, *, top_k):
            assert top_k == 2
            return EmbeddingRecommendationsResponse(
                status="recommended",
                source_course_id=context.course_id,
                source_module_id=module_id,
                source_module_title="Synthetic Module",
                source_mastery_percent=20.0,
                recommendations=[{
                    "course_id": uuid4(),
                    "course_title": "Synthetic Related Course",
                    "module_id": uuid4(),
                    "module_title": "Related Module",
                    "similarity": 0.91,
                }],
            )

    class FakeRuntime:
        service = FakeService()

        async def close(self):
            return None

    client = TestClient(create_app(
        Settings(app_env="test", internal_service_token=service_token),
        adaptation_runtime=FakeRuntime(),
    ))
    context = _context()
    context["course_id"] = str(course_id)
    context["module_id"] = str(module_id)
    response = client.post(
        "/_internal/v1/ai/adaptation/module-mastery",
        headers={"X-Internal-Service-Token": service_token},
        json={"context": context},
    )
    assert response.status_code == 200
    assert response.json()["mastery_percent"] == 20.0
    assert response.json()["recommended_explanation_mode"] == "beginner"
    assert response.json()["recommended_quiz_difficulty"] == "beginner"

    recommendations = client.post(
        "/_internal/v1/ai/adaptation/embedding-recommendations",
        headers={"X-Internal-Service-Token": service_token},
        json={"context": {key: value for key, value in context.items() if key != "module_id"}, "top_k": 2},
    )
    assert recommendations.status_code == 200
    assert recommendations.json()["status"] == "recommended"
    assert recommendations.json()["recommendations"][0]["similarity"] == 0.91
