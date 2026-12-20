from __future__ import annotations

import html
import re
from io import BytesIO
from pathlib import PurePosixPath

from pptx import Presentation
from pypdf import PdfReader

from app.ingestion.errors import EmptyExtractionError, ExtractionFailedError, UnsupportedSourceError
from app.ingestion.models import ExtractedSegment, SourceProvenance
from app.ingestion.text import normalize_extracted_text

PDF_MIME = "application/pdf"
PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
TRANSCRIPT_MIME_BY_SUFFIX = {".txt": "text/plain", ".vtt": "text/vtt", ".srt": "application/x-subrip"}
_TIMESTAMP = re.compile(
    r"(?P<start>(?:\d{2}:)?\d{2}:\d{2}[.,]\d{3})\s+-->\s+"
    r"(?P<end>(?:\d{2}:)?\d{2}:\d{2}[.,]\d{3})(?:\s+.*)?$"
)
_TAG = re.compile(r"<[^>]+>")


def _timestamp_to_seconds(value: str) -> int:
    parts = value.replace(",", ".").split(":")
    if len(parts) == 2:
        hours, minutes, seconds_text = 0, int(parts[0]), parts[1]
    elif len(parts) == 3:
        hours, minutes, seconds_text = int(parts[0]), int(parts[1]), parts[2]
    else:
        raise ValueError("Invalid timestamp")
    seconds = float(seconds_text)
    if minutes > 59 or seconds >= 60 or seconds < 0:
        raise ValueError("Invalid timestamp")
    return hours * 3600 + minutes * 60 + int(seconds)


def extract_plain_transcript(data: bytes, suffix: str) -> tuple[ExtractedSegment, ...]:
    try:
        text = data.decode("utf-8-sig", errors="strict")
    except UnicodeDecodeError as exc:
        raise ExtractionFailedError("TRANSCRIPT_ENCODING_INVALID") from exc
    if suffix == ".txt":
        return (ExtractedSegment(0, normalize_extracted_text(text)),)

    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    segments: list[ExtractedSegment] = []
    cue_start: int | None = None
    cue_lines: list[str] = []

    def flush() -> None:
        nonlocal cue_start, cue_lines
        if cue_start is not None:
            raw = html.unescape(_TAG.sub("", " ".join(cue_lines)))
            if raw.strip():
                segments.append(ExtractedSegment(len(segments), normalize_extracted_text(raw), timestamp_seconds=cue_start))
        cue_start, cue_lines = None, []

    for line in lines:
        stripped = line.strip()
        match = _TIMESTAMP.match(stripped)
        if match:
            flush()
            try:
                cue_start = _timestamp_to_seconds(match.group("start"))
                _timestamp_to_seconds(match.group("end"))
            except ValueError as exc:
                raise ExtractionFailedError("TRANSCRIPT_TIMESTAMP_INVALID") from exc
            continue
        if not stripped or stripped.upper() == "WEBVTT" or stripped.isdigit():
            if cue_start is not None and not stripped:
                flush()
            continue
        if cue_start is not None:
            cue_lines.append(stripped)
    flush()
    if not segments:
        raise EmptyExtractionError()
    return tuple(segments)


def extract_pdf(data: bytes) -> tuple[ExtractedSegment, ...]:
    if not data.startswith(b"%PDF-"):
        raise ExtractionFailedError("PDF_SIGNATURE_INVALID")
    try:
        reader = PdfReader(BytesIO(data), strict=True)
        if reader.is_encrypted:
            raise ExtractionFailedError("PDF_ENCRYPTED")
        if len(reader.pages) > 500:
            raise ExtractionFailedError("PDF_PAGE_LIMIT_EXCEEDED")
        segments: list[ExtractedSegment] = []
        for page_number, page in enumerate(reader.pages, start=1):
            text = page.extract_text() or ""
            if text.strip():
                segments.append(ExtractedSegment(len(segments), normalize_extracted_text(text), page_number=page_number))
    except ExtractionFailedError:
        raise
    except Exception as exc:
        raise ExtractionFailedError("PDF_EXTRACTION_FAILED") from exc
    if not segments:
        raise EmptyExtractionError()
    return tuple(segments)


def _shape_text(shape: object) -> list[str]:
    values: list[str] = []
    if getattr(shape, "has_text_frame", False):
        values.extend(paragraph.text.strip() for paragraph in shape.text_frame.paragraphs if paragraph.text.strip())
    if getattr(shape, "has_table", False):
        for row in shape.table.rows:
            values.extend(cell.text.strip() for cell in row.cells if cell.text.strip())
    return values


def extract_pptx(data: bytes) -> tuple[ExtractedSegment, ...]:
    if not data.startswith(b"PK"):
        raise ExtractionFailedError("PPTX_SIGNATURE_INVALID")
    try:
        presentation = Presentation(BytesIO(data))
        if len(presentation.slides) > 500:
            raise ExtractionFailedError("PPTX_SLIDE_LIMIT_EXCEEDED")
        segments: list[ExtractedSegment] = []
        for slide_number, slide in enumerate(presentation.slides, start=1):
            slide_text = "\n".join(text for shape in slide.shapes for text in _shape_text(shape))
            if slide_text.strip():
                segments.append(ExtractedSegment(len(segments), normalize_extracted_text(slide_text), page_number=slide_number))
    except ExtractionFailedError:
        raise
    except Exception as exc:
        raise ExtractionFailedError("PPTX_EXTRACTION_FAILED") from exc
    if not segments:
        raise EmptyExtractionError()
    return tuple(segments)


def extract_source_bytes(data: bytes, file_name: str, provenance: SourceProvenance) -> tuple[str, tuple[ExtractedSegment, ...]]:
    """Extract only the approved content formats for the asserted source category."""
    if not data:
        raise EmptyExtractionError()
    suffix = PurePosixPath(file_name.replace("\\", "/")).suffix.lower()
    if provenance.source_type == "lecture_transcript":
        mime_type = TRANSCRIPT_MIME_BY_SUFFIX.get(suffix)
        if mime_type is None:
            raise UnsupportedSourceError()
        segments = extract_plain_transcript(data, suffix)
    else:
        if suffix == ".pdf":
            mime_type, segments = PDF_MIME, extract_pdf(data)
        elif suffix == ".pptx":
            mime_type, segments = PPTX_MIME, extract_pptx(data)
        else:
            raise UnsupportedSourceError()
    return mime_type, segments
