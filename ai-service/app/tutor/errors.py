"""Safe, content-free errors for the AI Tutor workflow."""


class TutorError(Exception):
    def __init__(self, code: str, safe_message: str) -> None:
        super().__init__(safe_message)
        self.code = code
        self.safe_message = safe_message


class TutorDisabledError(TutorError):
    def __init__(self) -> None:
        super().__init__("TUTOR_DISABLED", "The AI Tutor provider is not enabled.")


class TutorConfigurationError(TutorError):
    def __init__(self) -> None:
        super().__init__("TUTOR_CONFIGURATION_INVALID", "The AI Tutor is not configured safely.")


class TutorProviderError(TutorError):
    def __init__(self, code: str = "TUTOR_PROVIDER_FAILED") -> None:
        messages = {
            "TUTOR_PROVIDER_RATE_LIMITED": "The AI Tutor provider rate limit was reached.",
            "TUTOR_PROVIDER_UNAVAILABLE": "The AI Tutor provider is temporarily unavailable.",
            "TUTOR_PROVIDER_REJECTED": "The AI Tutor provider rejected the request.",
            "TUTOR_PROVIDER_RESPONSE_INVALID": "The AI Tutor provider returned an invalid response.",
        }
        super().__init__(code, messages.get(code, "The AI Tutor provider request failed."))


class TutorNoContextError(TutorError):
    def __init__(self) -> None:
        super().__init__("TUTOR_NO_CONTEXT", "No relevant course material was found for this question.")


class TutorCitationIntegrityError(TutorError):
    def __init__(self) -> None:
        super().__init__("TUTOR_CITATION_INVALID", "The generated answer did not cite retrieved course material safely.")


class ChatSessionNotFoundError(TutorError):
    def __init__(self) -> None:
        super().__init__("CHAT_SESSION_NOT_FOUND", "The requested chat session was not found.")


class TutorPrivacyBoundaryError(TutorError):
    def __init__(self) -> None:
        super().__init__(
            "TUTOR_PRIVACY_BOUNDARY",
            "Remove personal contact details or account identifiers before asking about course material.",
        )
