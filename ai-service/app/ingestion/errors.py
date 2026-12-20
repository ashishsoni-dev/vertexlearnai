"""Safe, machine-readable errors for the ingestion pipeline."""


class IngestionError(Exception):
    """An expected ingestion failure that never includes source content."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.safe_message = message


class UnsupportedSourceError(IngestionError):
    def __init__(self) -> None:
        super().__init__("UNSUPPORTED_SOURCE", "The source type is not supported for ingestion.")


class EmptyExtractionError(IngestionError):
    def __init__(self) -> None:
        super().__init__("EMPTY_EXTRACTION", "No extractable text was found in the source.")


class ExtractionFailedError(IngestionError):
    def __init__(self, code: str = "EXTRACTION_FAILED") -> None:
        super().__init__(code, "The source could not be safely extracted.")


class AudioToolUnavailableError(IngestionError):
    def __init__(self) -> None:
        super().__init__("FFMPEG_UNAVAILABLE", "FFmpeg is not installed or could not be started.")


class AudioExtractionFailedError(IngestionError):
    def __init__(self) -> None:
        super().__init__("AUDIO_EXTRACTION_FAILED", "An audio track could not be extracted from the media source.")
