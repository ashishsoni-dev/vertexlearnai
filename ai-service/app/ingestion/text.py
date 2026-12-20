from __future__ import annotations

import unicodedata

from app.ingestion.errors import EmptyExtractionError
from app.ingestion.models import ExtractedSegment, PreparedChunk


def normalize_extracted_text(value: str) -> str:
    """Normalize line endings/Unicode/spacing while preserving paragraph boundaries."""
    normalized = unicodedata.normalize("NFC", value.replace("\r\n", "\n").replace("\r", "\n"))
    normalized = normalized.replace("\u00a0", " ").replace("\ufeff", "")
    cleaned_lines = [" ".join(line.split()) for line in normalized.split("\n")]
    output: list[str] = []
    previous_blank = True
    for line in cleaned_lines:
        if not line:
            if not previous_blank:
                output.append("")
            previous_blank = True
            continue
        output.append(line)
        previous_blank = False
    result = "\n".join(output).strip()
    if not result:
        raise EmptyExtractionError()
    return result


def _select_break(text: str, start: int, hard_end: int, min_break: int) -> int:
    if hard_end >= len(text):
        return len(text)
    whitespace = max(text.rfind("\n", min_break, hard_end), text.rfind(" ", min_break, hard_end))
    return whitespace if whitespace > start else hard_end


def chunk_segments(
    segments: tuple[ExtractedSegment, ...] | list[ExtractedSegment],
    *,
    max_chars: int = 1_200,
    overlap_chars: int = 150,
) -> tuple[PreparedChunk, ...]:
    """Create deterministic, provenance-preserving chunks without crossing pages/cues."""
    if max_chars < 128 or max_chars > 8_000:
        raise ValueError("max_chars must be between 128 and 8000")
    if overlap_chars < 0 or overlap_chars >= max_chars // 2:
        raise ValueError("overlap_chars must be non-negative and less than half max_chars")

    chunks: list[PreparedChunk] = []
    for segment in segments:
        text = normalize_extracted_text(segment.text)
        start = 0
        while start < len(text):
            hard_end = min(start + max_chars, len(text))
            end = _select_break(text, start, hard_end, start + int(max_chars * 0.70))
            content = text[start:end].strip()
            if content:
                chunks.append(PreparedChunk(
                    chunk_index=len(chunks),
                    content=content,
                    source_page_number=segment.page_number,
                    source_timestamp_seconds=segment.timestamp_seconds,
                ))
            if end >= len(text):
                break
            next_start = max(start + 1, end - overlap_chars)
            while next_start < len(text) and text[next_start].isspace():
                next_start += 1
            start = next_start

    if not chunks:
        raise EmptyExtractionError()
    return tuple(chunks)
