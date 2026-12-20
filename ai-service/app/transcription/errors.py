from __future__ import annotations


class TranscriptionError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.safe_message = message


class TranscriptionDisabledError(TranscriptionError):
    def __init__(self) -> None:
        super().__init__("TRANSCRIPTION_DISABLED", "Lecture audio transcription is disabled.")


class TranscriptionConfigurationError(TranscriptionError):
    def __init__(self) -> None:
        super().__init__("TRANSCRIPTION_CONFIGURATION_INVALID", "Lecture audio transcription is not configured safely.")


class TranscriptionInputError(TranscriptionError):
    def __init__(self) -> None:
        super().__init__("TRANSCRIPTION_AUDIO_INVALID", "The supplied audio is not a supported mono 16 kHz PCM WAV file.")


class TranscriptionProviderError(TranscriptionError):
    def __init__(self, code: str = "TRANSCRIPTION_PROVIDER_FAILED") -> None:
        messages = {
            "TRANSCRIPTION_PROVIDER_RATE_LIMITED": "The transcription provider rate limit was reached.",
            "TRANSCRIPTION_PROVIDER_UNAVAILABLE": "The transcription provider is temporarily unavailable.",
            "TRANSCRIPTION_PROVIDER_REJECTED": "The transcription provider rejected the request.",
            "TRANSCRIPTION_PROVIDER_RESPONSE_INVALID": "The transcription provider returned an invalid or empty transcript.",
        }
        super().__init__(code, messages.get(code, "The transcription provider request failed."))


class TranscriptionPrivacyBoundaryError(TranscriptionError):
    def __init__(self) -> None:
        super().__init__("TRANSCRIPTION_PRIVACY_BOUNDARY", "Only synthetic, public, or licensed non-confidential audio may be sent to Gemini Free.")
