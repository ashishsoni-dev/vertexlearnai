const SENSITIVE_FIELD_PATTERN = /(password|passwd|secret|token|authorization|cookie|api[_-]?key|database[_-]?url|redis[_-]?url)/i;

/** Recursively replace values stored under sensitive field names before logging. */
export function redactSensitiveData(value: unknown): unknown {
  if (value instanceof Error) {
    return { name: value.name };
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item));
  }

  if (value !== null && typeof value === 'object') {
    const safeEntries = Object.entries(value).map(([key, nestedValue]) => [
      key,
      SENSITIVE_FIELD_PATTERN.test(key) ? '[REDACTED]' : redactSensitiveData(nestedValue),
    ]);

    return Object.fromEntries(safeEntries);
  }

  return value;
}
