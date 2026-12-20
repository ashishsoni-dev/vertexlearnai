import logging
import re
import time
import uuid
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from starlette.responses import JSONResponse

from app.api.routes.health import router as health_router
from app.api.routes.adaptation import router as adaptation_router
from app.api.routes.learning_tools import router as learning_tools_router
from app.api.routes.internal import router as internal_router
from app.api.routes.tutor import router as tutor_router
from app.api.routes.transcription import router as transcription_router
from app.api.routes.ingestion import router as ingestion_router
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging


_REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_http_logger = logging.getLogger("vertexlearn.ai.http")


def create_app(settings: Settings | None = None, tutor_runtime=None, learning_tools_runtime=None, adaptation_runtime=None, transcription_runtime=None) -> FastAPI:
    """Create the service application; dependency injection keeps tests isolated."""
    resolved_settings = settings or get_settings()
    if tutor_runtime is None and resolved_settings.gemini_tutor_enabled:
        from app.tutor.runtime import create_tutor_runtime
        tutor_runtime = create_tutor_runtime(resolved_settings)
    if learning_tools_runtime is None and resolved_settings.gemini_learning_tools_enabled:
        from app.learning_tools.runtime import create_learning_tools_runtime
        learning_tools_runtime = create_learning_tools_runtime(resolved_settings)
    if adaptation_runtime is None and resolved_settings.database_url is not None:
        from app.adaptation.runtime import create_adaptation_runtime
        adaptation_runtime = create_adaptation_runtime(resolved_settings)
    if transcription_runtime is None and resolved_settings.gemini_transcription_enabled:
        from app.transcription.runtime import create_transcription_runtime
        transcription_runtime = create_transcription_runtime(resolved_settings)
    configure_logging(resolved_settings.log_level)

    production = resolved_settings.app_env == "production"
    app = FastAPI(
        title="VertexLearn AI Service",
        description="Private AI service called by the authenticated Core LMS backend.",
        version="0.1.0",
        docs_url=None if production else "/docs",
        redoc_url=None if production else "/redoc",
        openapi_url=None if production else "/openapi.json",
    )
    app.state.settings = resolved_settings
    app.state.tutor_runtime = tutor_runtime
    app.state.learning_tools_runtime = learning_tools_runtime
    app.state.adaptation_runtime = adaptation_runtime
    app.state.transcription_runtime = transcription_runtime

    @app.middleware("http")
    async def request_logging_middleware(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        supplied_id = request.headers.get("X-Request-ID", "")
        request_id = supplied_id if _REQUEST_ID_PATTERN.fullmatch(supplied_id) else uuid.uuid4().hex
        request.state.request_id = request_id
        started = time.perf_counter()
        status_code = 500
        error_type: str | None = None
        response: Response | None = None

        try:
            response = await call_next(request)
            status_code = response.status_code
            response.headers["X-Request-ID"] = request_id
            return response
        except Exception as error:
            error_type = type(error).__name__
            response = JSONResponse(
                status_code=500,
                content={"detail": "Internal server error", "request_id": request_id},
            )
            response.headers["X-Request-ID"] = request_id
            status_code = response.status_code
            return response
        finally:
            route = request.scope.get("route")
            route_template = getattr(route, "path", "unmatched")
            _http_logger.info(
                "HTTP request completed",
                extra={
                    "event": "http_request",
                    "request_id": request_id,
                    "method": request.method,
                    "route": route_template,
                    "status_code": status_code,
                    "duration_ms": round((time.perf_counter() - started) * 1000, 2),
                    "error_type": error_type,
                },
            )

    app.include_router(health_router)
    app.include_router(internal_router)
    app.include_router(tutor_router)
    app.include_router(learning_tools_router)
    app.include_router(adaptation_router)
    app.include_router(transcription_router)
    app.include_router(ingestion_router)
    if tutor_runtime is not None:
        app.add_event_handler("shutdown", tutor_runtime.close)
    if learning_tools_runtime is not None:
        app.add_event_handler("shutdown", learning_tools_runtime.close)
    if adaptation_runtime is not None:
        app.add_event_handler("shutdown", adaptation_runtime.close)
    if transcription_runtime is not None:
        app.add_event_handler("shutdown", transcription_runtime.close)
    return app


app = create_app()
