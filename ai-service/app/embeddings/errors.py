"""Safe, content-free errors for the embedding pipeline."""


class EmbeddingError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.safe_message = message


class EmbeddingDisabledError(EmbeddingError):
    def __init__(self) -> None:
        super().__init__("EMBEDDING_DISABLED", "The Gemini embedding integration is disabled.")


class EmbeddingConfigurationError(EmbeddingError):
    def __init__(self) -> None:
        super().__init__("EMBEDDING_CONFIGURATION_INVALID", "The Gemini embedding integration is not configured safely.")


class EmbeddingProviderError(EmbeddingError):
    def __init__(self, code: str = "EMBEDDING_PROVIDER_FAILED") -> None:
        messages = {
            "PROVIDER_RATE_LIMITED": "The embedding provider rate limit was reached.",
            "PROVIDER_UNAVAILABLE": "The embedding provider is temporarily unavailable.",
            "PROVIDER_REQUEST_REJECTED": "The embedding provider rejected the request.",
            "PROVIDER_RESPONSE_INVALID": "The embedding provider returned an invalid response.",
        }
        super().__init__(code, messages.get(code, "The embedding provider request failed."))


class EmbeddingDimensionError(EmbeddingError):
    def __init__(self) -> None:
        super().__init__("EMBEDDING_DIMENSION_INVALID", "The embedding vector does not match the required 1536 dimensions or contains invalid values.")


class QuotaPolicyUnavailableError(EmbeddingError):
    def __init__(self) -> None:
        super().__init__("QUOTA_POLICY_UNAVAILABLE", "A current, verified quota policy is required before an embedding request.")


class QuotaExceededError(EmbeddingError):
    def __init__(self, metric: str) -> None:
        self.metric = metric
        super().__init__("QUOTA_HARD_STOP", f"The embedding operation was stopped by the {metric.upper()} safety limit.")


class EmbeddingInputError(EmbeddingError):
    def __init__(self) -> None:
        super().__init__("EMBEDDING_INPUT_INVALID", "The prepared ingestion contains no supported text chunks.")


class QuotaReservationConflictError(EmbeddingError):
    def __init__(self) -> None:
        super().__init__(
            "QUOTA_RESERVATION_CONFLICT",
            "This embedding job chunk already has a provider reservation; automatic replay is blocked.",
        )


class VectorPersistenceError(EmbeddingError):
    def __init__(self) -> None:
        super().__init__(
            "VECTOR_PERSISTENCE_FAILED",
            "The embedded chunk could not be stored safely; its quota reservation remains conservative.",
        )


class QuotaLedgerUnavailableError(EmbeddingError):
    def __init__(self) -> None:
        super().__init__(
            "QUOTA_LEDGER_UNAVAILABLE",
            "The durable provider quota ledger is unavailable; the provider request was blocked.",
        )
