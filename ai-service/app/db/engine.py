from __future__ import annotations

from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine


def create_ai_database_engine(database_url: str) -> AsyncEngine:
    """Create a bounded asyncpg engine; never creates or migrates schema objects."""
    if not database_url or not database_url.strip():
        raise ValueError("AI_DATABASE_URL is required")
    parsed = make_url(database_url)
    if parsed.drivername != "postgresql+asyncpg":
        raise ValueError("AI_DATABASE_URL must use postgresql+asyncpg")
    if not parsed.database:
        raise ValueError("AI_DATABASE_URL must name a database")
    engine = create_async_engine(
        parsed,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=2,
        pool_timeout=10,
        pool_recycle=1_200,
        echo=False,
    )

    # Keep pgvector on SQLAlchemy's text-binding path for this asyncpg engine.
    # pgvector.sqlalchemy.Vector serializes Python lists to pgvector text; the
    # asyncpg binary codec installed by register_vector expects a Vector/list
    # object and rejects the already-serialized string. asyncpg's default text
    # codec accepts that value, while SQLAlchemy's Vector result processor
    # decodes returned values. Do not register pgvector.asyncpg.register_vector
    # on this SQLAlchemy-managed engine.
    return engine


def create_ai_database_engine_from_settings(settings) -> AsyncEngine:
    """Build the engine from validated settings without exposing the URL."""
    if settings.database_url is None:
        raise ValueError("AI_DATABASE_URL is required")
    return create_ai_database_engine(settings.database_url.get_secret_value())
