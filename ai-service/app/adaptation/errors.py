from __future__ import annotations


class AdaptationError(Exception):
    def __init__(self, code: str = "ADAPTATION_UNAVAILABLE") -> None:
        self.code = code
        self.safe_message = "Learning adaptation data is temporarily unavailable."
        super().__init__(self.safe_message)
