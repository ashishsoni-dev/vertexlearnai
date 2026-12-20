from __future__ import annotations


class LearningToolsError(Exception):
    def __init__(self, code: str, safe_message: str) -> None:
        super().__init__(safe_message)
        self.code = code
        self.safe_message = safe_message


class LearningToolsDisabledError(LearningToolsError):
    def __init__(self) -> None:
        super().__init__("LEARNING_TOOLS_DISABLED", "AI learning tools are not configured safely.")


class LearningToolsConfigurationError(LearningToolsError):
    def __init__(self) -> None:
        super().__init__("LEARNING_TOOLS_CONFIGURATION_INVALID", "AI learning tools are not configured safely.")


class LearningToolsNoSourceError(LearningToolsError):
    def __init__(self) -> None:
        super().__init__("LEARNING_TOOLS_NO_SOURCE", "No permitted transcript material was found for this selection.")


class LearningToolsPrivacyBoundaryError(LearningToolsError):
    def __init__(self) -> None:
        super().__init__("LEARNING_TOOLS_PRIVACY_BOUNDARY", "This request contains data that is not permitted for the Free-tier provider.")


class LearningToolsProviderError(LearningToolsError):
    def __init__(self, code: str = "LEARNING_TOOLS_PROVIDER_FAILED") -> None:
        messages = {
            "LEARNING_TOOLS_PROVIDER_RATE_LIMITED": "The learning-tools provider rate limit was reached.",
            "LEARNING_TOOLS_PROVIDER_UNAVAILABLE": "The learning-tools provider is temporarily unavailable.",
            "LEARNING_TOOLS_PROVIDER_REJECTED": "The learning-tools provider rejected the request.",
            "LEARNING_TOOLS_PROVIDER_RESPONSE_INVALID": "The learning-tools provider returned an invalid response.",
        }
        super().__init__(code, messages.get(code, "The learning-tools provider request failed."))


class LearningToolsPersistenceError(LearningToolsError):
    def __init__(self) -> None:
        super().__init__("LEARNING_TOOLS_PERSISTENCE_FAILED", "The learning resource could not be stored safely.")
