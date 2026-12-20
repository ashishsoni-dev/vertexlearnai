"""SQLAlchemy Core mappings for Drizzle-created tables.

This module is data-access metadata only. It never calls create_all(), alters
schema, or owns migrations. All shared DDL remains in backend/ Drizzle.
"""

from sqlalchemy import (
    BigInteger,
    ARRAY,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    Numeric,
    String,
    Text,
    Table,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import ENUM as PGEnum, JSONB
from pgvector.sqlalchemy import Vector

metadata = MetaData()

quota_metric_type = PGEnum(
    "rpm", "tpm", "rpd", name="ai_provider_quota_metric", create_type=False
)
quota_reservation_status_type = PGEnum(
    "reserved", "settled", "unknown",
    name="ai_provider_quota_reservation_status", create_type=False,
)
chunk_source_type = PGEnum(
    "lecture_transcript", "synthetic_document", "public_document", "licensed_document",
    name="document_chunk_source_type", create_type=False,
)
course_status_type = PGEnum(
    "pending", "approved", "rejected", "archived",
    name="course_status", create_type=False,
)
chat_sender_type = PGEnum("user", "ai", name="ai_chat_sender", create_type=False)
explanation_mode_type = PGEnum("beginner", "intermediate", "advanced", name="ai_explanation_mode", create_type=False)
quiz_attempt_status_type = PGEnum("in_progress", "submitted", "reviewed", name="quiz_attempt_status", create_type=False)


# Minimal read-only mappings for the Core LMS ownership/access tables.
tenants = Table(
    "tenants",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("name", String(160), nullable=False),
    Column("slug", String(80), nullable=False),
)

users = Table(
    "users",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("full_name", String(150), nullable=False),
    Column("email", String(180), nullable=False),
    Column("password_hash", String(255), nullable=False),
    Column("is_active", Boolean, nullable=False),
)

modules = Table(
    "modules",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("course_id", Uuid(as_uuid=True), nullable=False),
    Column("title", String(200), nullable=False),
    Column("order_index", Integer, nullable=False),
)

# Read-only mappings for existing Core LMS tables. These are data-access
# definitions only; Drizzle remains the sole owner of their schema.
courses = Table(
    "courses",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("instructor_id", Uuid(as_uuid=True), nullable=False),
    Column("title", String(200), nullable=False),
    Column("status", course_status_type, nullable=False),
    Column("price", Numeric(10, 2), nullable=False),
)

enrollments = Table(
    "enrollments",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("user_id", Uuid(as_uuid=True), nullable=False),
    Column("course_id", Uuid(as_uuid=True), nullable=False),
)

lectures = Table(
    "lectures",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("module_id", Uuid(as_uuid=True), nullable=False),
    Column("title", String(200), nullable=False),
    Column("order_index", Integer, nullable=False),
)

provider_quota_buckets = Table(
    "provider_quota_buckets",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("provider", String(32), nullable=False),
    Column("model_id", String(100), nullable=False),
    Column("scope_key", String(128), nullable=False),
    Column("metric", quota_metric_type, nullable=False),
    Column("window_start", DateTime(timezone=True), nullable=False),
    Column("window_end", DateTime(timezone=True), nullable=False),
    Column("limit_units", BigInteger, nullable=False),
    Column("warning_units", BigInteger, nullable=False),
    Column("hard_stop_units", BigInteger, nullable=False),
    Column("used_units", BigInteger, nullable=False),
    Column("reserved_units", BigInteger, nullable=False),
    Column("policy_fingerprint", String(64), nullable=False),
    Column("policy_verified_at", DateTime(timezone=True), nullable=False),
    Column("policy_valid_until", DateTime(timezone=True), nullable=False),
    Column("source_label", String(160), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    UniqueConstraint(
        "provider", "model_id", "scope_key", "metric", "window_start",
        name="provider_quota_bucket_scope_window_unique",
    ),
)

provider_quota_reservations = Table(
    "provider_quota_reservations",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("idempotency_key", String(240), nullable=False, unique=True),
    Column("provider", String(32), nullable=False),
    Column("model_id", String(100), nullable=False),
    Column("scope_key", String(128), nullable=False),
    Column("rpm_bucket_id", Uuid(as_uuid=True), ForeignKey("provider_quota_buckets.id"), nullable=False),
    Column("tpm_bucket_id", Uuid(as_uuid=True), ForeignKey("provider_quota_buckets.id"), nullable=False),
    Column("rpd_bucket_id", Uuid(as_uuid=True), ForeignKey("provider_quota_buckets.id"), nullable=False),
    Column("estimated_input_tokens", BigInteger, nullable=False),
    Column("actual_input_tokens", BigInteger),
    Column("status", quota_reservation_status_type, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("settled_at", DateTime(timezone=True)),
)

Index(
    "provider_quota_reservation_model_status_idx",
    provider_quota_reservations.c.scope_key,
    provider_quota_reservations.c.provider,
    provider_quota_reservations.c.model_id,
    provider_quota_reservations.c.status,
    provider_quota_reservations.c.created_at,
)

# Drizzle owns this table definition. This mapping is solely for bound DML.
document_chunks = Table(
    "document_chunks",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("course_id", Uuid(as_uuid=True), nullable=False),
    Column("module_id", Uuid(as_uuid=True), nullable=False),
    Column("lecture_id", Uuid(as_uuid=True), nullable=False),
    Column("source_type", chunk_source_type, nullable=False),
    Column("source_hash", String(64), nullable=False),
    Column("chunk_index", Integer, nullable=False),
    Column("content", Text, nullable=False),
    Column("source_timestamp_seconds", Integer),
    Column("source_page_number", Integer),
    Column("source_metadata", JSONB, nullable=False),
    Column("embedding", Vector(1536)),
    Column("embedding_model", String(100)),
    Column("embedded_at", DateTime(timezone=True)),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    UniqueConstraint(
        "tenant_id", "course_id", "lecture_id", "source_hash", "chunk_index",
        name="document_chunks_source_chunk_unique",
    ),
)


# Drizzle-owned persistent Tutor session/message tables. These mappings are
# data-access metadata only; no Python-side schema creation or migration occurs.
ai_chat_sessions = Table(
    "ai_chat_sessions",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("user_id", Uuid(as_uuid=True), nullable=False),
    Column("course_id", Uuid(as_uuid=True), nullable=False),
    Column("mode", explanation_mode_type, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)

ai_chat_messages = Table(
    "ai_chat_messages",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("session_id", Uuid(as_uuid=True), nullable=False),
    Column("sender", chat_sender_type, nullable=False),
    Column("content", Text, nullable=False),
    Column("source_lecture_ids", ARRAY(Uuid(as_uuid=True)), nullable=False),
    Column("citations", JSONB, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
)

# Additional read/write mappings for Drizzle-owned P3 learning-tool tables.
# These are SQLAlchemy data-access definitions only; they never create or
# mutate shared schema. Drizzle remains the only migration authority.
quiz_question_type = PGEnum(
    "mcq", "multi_select", "short_answer",
    name="quiz_question_type", create_type=False,
)

study_plans = Table(
    "study_plans",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("user_id", Uuid(as_uuid=True), nullable=False),
    Column("course_id", Uuid(as_uuid=True), nullable=False),
    Column("plan_json", JSONB, nullable=False),
    Column("generated_at", DateTime(timezone=True), nullable=False),
)

flashcards = Table(
    "flashcards",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("module_id", Uuid(as_uuid=True), nullable=False),
    Column("generation_id", Uuid(as_uuid=True), nullable=False),
    Column("source_lecture_id", Uuid(as_uuid=True)),
    Column("question", Text, nullable=False),
    Column("answer", Text, nullable=False),
    Column("order_index", Integer, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
)

quizzes = Table(
    "quizzes",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("module_id", Uuid(as_uuid=True), nullable=False),
    Column("title", String(200), nullable=False),
    Column("description", Text),
    Column("is_ai_generated", Boolean, nullable=False),
    Column("generated_from_lecture_id", Uuid(as_uuid=True)),
    Column("is_published", Boolean, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)

quiz_questions = Table(
    "quiz_questions",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("quiz_id", Uuid(as_uuid=True), nullable=False),
    Column("question_text", Text, nullable=False),
    Column("question_type", quiz_question_type, nullable=False),
    Column("order_index", Integer, nullable=False),
    Column("points", Numeric(6, 2), nullable=False),
)

quiz_options = Table(
    "quiz_options",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("question_id", Uuid(as_uuid=True), nullable=False),
    Column("option_text", Text, nullable=False),
    Column("is_correct", Boolean, nullable=False),
    Column("order_index", Integer, nullable=False),
)


# Read-only mappings for authoritative P2 assessment evidence. Drizzle owns
# these tables; this service only derives learner/module mastery from rows.
quiz_attempts = Table(
    "quiz_attempts",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("quiz_id", Uuid(as_uuid=True), nullable=False),
    Column("user_id", Uuid(as_uuid=True), nullable=False),
    Column("status", quiz_attempt_status_type, nullable=False),
    Column("submitted_at", DateTime(timezone=True)),
)

quiz_answers = Table(
    "quiz_answers",
    metadata,
    Column("id", Uuid(as_uuid=True), primary_key=True),
    Column("tenant_id", Uuid(as_uuid=True), nullable=False),
    Column("attempt_id", Uuid(as_uuid=True), nullable=False),
    Column("quiz_id", Uuid(as_uuid=True), nullable=False),
    Column("question_id", Uuid(as_uuid=True), nullable=False),
    Column("is_correct", Boolean),
    Column("reviewed_at", DateTime(timezone=True)),
)
