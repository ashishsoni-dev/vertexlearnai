from __future__ import annotations

import re
from collections.abc import Iterable

from app.tutor.errors import TutorPrivacyBoundaryError


_EMAIL_PATTERN = re.compile(r"(?i)(?<![\w.+-])[\w.+-]{1,64}@[\w.-]+\.[a-z]{2,}(?![\w.-])")
_INDIAN_PHONE_PATTERN = re.compile(r"(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{9}(?!\d)")
_UUID_PATTERN = re.compile(
    r"(?i)(?<![0-9a-f])[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![0-9a-f])"
)


def assert_provider_safe_text(values: Iterable[str]) -> None:
    """Reject common direct identifiers before any Free-tier provider request.

    This is a narrow guard, not a substitute for the operational requirement
    to use synthetic/public/licensed material only. It intentionally fails
    closed on obvious emails, Indian mobile numbers and UUID-like account IDs.
    """
    for value in values:
        if _EMAIL_PATTERN.search(value) or _INDIAN_PHONE_PATTERN.search(value) or _UUID_PATTERN.search(value):
            raise TutorPrivacyBoundaryError()
