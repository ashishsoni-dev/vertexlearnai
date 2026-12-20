class CourseAccessDeniedError(Exception):
    """The authenticated actor is not allowed to retrieve this course."""


class RetrievalUnavailableError(Exception):
    """Retrieval failed without exposing database details or source content."""
