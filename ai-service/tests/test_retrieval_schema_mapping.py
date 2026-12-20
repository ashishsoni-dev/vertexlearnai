from app.db.schema import lectures, modules


def test_existing_course_content_order_columns_are_mapped_for_dml() -> None:
    """SQLAlchemy mappings must include required Drizzle-owned ordering columns."""
    assert "order_index" in modules.c
    assert "order_index" in lectures.c
    assert modules.c.order_index.nullable is False
    assert lectures.c.order_index.nullable is False
