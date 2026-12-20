from __future__ import annotations

from io import BytesIO
from pathlib import Path
from uuid import uuid4

import pytest
from pptx import Presentation
from pptx.util import Inches
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from app.ingestion.audio import extract_audio_track
from app.ingestion.errors import AudioExtractionFailedError, AudioToolUnavailableError, EmptyExtractionError, ExtractionFailedError, UnsupportedSourceError
from app.ingestion.extractors import extract_plain_transcript, extract_source_bytes
from app.ingestion.models import ExtractedSegment, IngestionJobStatus, SourceProvenance
from app.ingestion.service import build_ingestion_job_id, prepare_ingestion, sha256_hex
from app.ingestion.text import chunk_segments, normalize_extracted_text


def make_provenance(**overrides: object) -> SourceProvenance:
    values: dict[str, object] = {
        "tenant_id": uuid4(), "course_id": uuid4(), "module_id": uuid4(), "lecture_id": uuid4(),
        "source_type": "synthetic_document", "classification": "synthetic", "source_title": "Synthetic fixture document",
    }
    values.update(overrides)
    return SourceProvenance.model_validate(values)


def make_text_pdf(text: str = "Synthetic PDF fixture text.") -> bytes:
    writer = PdfWriter()
    page = writer.add_blank_page(width=612, height=792)
    font = DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"), NameObject("/BaseFont"): NameObject("/Helvetica")})
    page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({NameObject("/F1"): writer._add_object(font)})})
    stream = DecodedStreamObject()
    stream.set_data(f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode("latin-1"))
    page[NameObject("/Contents")] = writer._add_object(stream)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def make_text_pptx() -> bytes:
    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    box = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(6), Inches(1))
    box.text_frame.text = "Synthetic slide fixture"
    output = BytesIO()
    presentation.save(output)
    return output.getvalue()


def test_normalize_text_is_stable_and_preserves_paragraphs() -> None:
    assert normalize_extracted_text("\ufeff A\u00a0B  \r\n\r\n C  ") == "A B\n\nC"


def test_extract_plain_text_transcript() -> None:
    result = extract_plain_transcript(b"\xef\xbb\xbfHello  world.\r\nSecond line.", ".txt")
    assert len(result) == 1 and result[0].text == "Hello world.\nSecond line."


def test_extract_vtt_preserves_cue_start_timestamps() -> None:
    source = b"WEBVTT\n\n00:00:02.500 --> 00:00:04.000\nFirst cue.\n\n00:00:05.000 --> 00:00:06.000\nSecond cue.\n"
    result = extract_plain_transcript(source, ".vtt")
    assert [(item.timestamp_seconds, item.text) for item in result] == [(2, "First cue."), (5, "Second cue.")]


def test_extract_srt_timestamp_and_markup() -> None:
    result = extract_plain_transcript(b"1\n00:00:12,900 --> 00:00:14,000\n<i>Answer</i> safely.\n", ".srt")
    assert result[0].timestamp_seconds == 12 and result[0].text == "Answer safely."


def test_invalid_transcript_encoding_fails_safely() -> None:
    with pytest.raises(ExtractionFailedError) as exc:
        extract_plain_transcript(b"\xff\xfe\xfa", ".txt")
    assert exc.value.code == "TRANSCRIPT_ENCODING_INVALID"


def test_pdf_extraction_returns_page_provenance() -> None:
    mime, segments = extract_source_bytes(make_text_pdf(), "unit.pdf", make_provenance())
    assert mime == "application/pdf" and segments[0].page_number == 1
    assert "Synthetic PDF fixture text" in segments[0].text


def test_encrypted_pdf_is_rejected() -> None:
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    writer.encrypt("fixture-password")
    output = BytesIO()
    writer.write(output)
    with pytest.raises(ExtractionFailedError) as exc:
        extract_source_bytes(output.getvalue(), "encrypted.pdf", make_provenance())
    assert exc.value.code == "PDF_ENCRYPTED"


def test_malformed_pdf_and_empty_pdf_fail_closed() -> None:
    with pytest.raises(ExtractionFailedError):
        extract_source_bytes(b"%PDF-not-a-real-pdf", "broken.pdf", make_provenance())
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    output = BytesIO()
    writer.write(output)
    with pytest.raises(EmptyExtractionError):
        extract_source_bytes(output.getvalue(), "empty.pdf", make_provenance())


def test_pptx_extraction_preserves_slide_number() -> None:
    mime, segments = extract_source_bytes(make_text_pptx(), "unit.pptx", make_provenance())
    assert mime == "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    assert segments[0].page_number == 1 and segments[0].text == "Synthetic slide fixture"


def test_unapproved_formats_and_source_kind_mismatches_are_rejected() -> None:
    with pytest.raises(UnsupportedSourceError):
        extract_source_bytes(b"text", "private.docx", make_provenance())
    with pytest.raises(UnsupportedSourceError):
        extract_source_bytes(make_text_pdf(), "transcript.pdf", make_provenance(source_type="lecture_transcript", classification="synthetic"))


def test_private_or_unclassified_provenance_is_not_representable() -> None:
    with pytest.raises(ValueError):
        make_provenance(classification="private")


def test_public_and_licensed_sources_require_matching_references() -> None:
    public = make_provenance(source_type="public_document", classification="public", source_reference="PUBLIC-COURSE-001")
    licensed = make_provenance(source_type="licensed_document", classification="licensed", source_reference="LICENSE-REF-001")
    assert public.source_reference == "PUBLIC-COURSE-001" and licensed.source_reference == "LICENSE-REF-001"
    with pytest.raises(ValueError):
        make_provenance(source_type="public_document", classification="synthetic", source_reference="PUB-1")
    with pytest.raises(ValueError):
        make_provenance(source_type="licensed_document", classification="licensed")


def test_chunks_are_bounded_deterministic_and_page_scoped() -> None:
    segments = [ExtractedSegment(0, "alpha " * 400, page_number=2), ExtractedSegment(1, "beta " * 20, page_number=3)]
    chunks_a = chunk_segments(segments, max_chars=256, overlap_chars=32)
    chunks_b = chunk_segments(segments, max_chars=256, overlap_chars=32)
    assert chunks_a == chunks_b
    assert all(len(chunk.content) <= 256 for chunk in chunks_a)
    assert [chunk.chunk_index for chunk in chunks_a] == list(range(len(chunks_a)))
    assert all(chunk.source_page_number == 2 for chunk in chunks_a[:-1])
    assert chunks_a[-1].source_page_number == 3


def test_chunker_rejects_invalid_configuration() -> None:
    with pytest.raises(ValueError):
        chunk_segments([ExtractedSegment(0, "some text")], max_chars=64)
    with pytest.raises(ValueError):
        chunk_segments([ExtractedSegment(0, "some text")], max_chars=128, overlap_chars=64)


def test_job_id_is_repeatable_and_scoped() -> None:
    provenance = make_provenance()
    source_hash = sha256_hex(make_text_pdf())
    job_id = build_ingestion_job_id(provenance, source_hash)
    assert job_id == build_ingestion_job_id(provenance, source_hash)
    assert job_id.startswith("aiingest_")
    assert build_ingestion_job_id(make_provenance(tenant_id=uuid4()), source_hash) != job_id
    assert build_ingestion_job_id(make_provenance(course_id=uuid4()), source_hash) != job_id
    assert build_ingestion_job_id(make_provenance(lecture_id=uuid4()), source_hash) != job_id


def test_prepare_ingestion_is_repeatable_and_includes_provenance() -> None:
    provenance, source = make_provenance(), make_text_pdf()
    first = prepare_ingestion(source, "notes.pdf", provenance)
    second = prepare_ingestion(source, "notes.pdf", provenance)
    assert first == second and first.source_hash == sha256_hex(source)
    assert first.job_id == second.job_id and first.chunks[0].source_page_number == 1
    assert first.source_metadata["original_hash"] == first.source_hash
    assert first.source_metadata["classification"] == "synthetic"
    assert first.job_state.status == IngestionJobStatus.WAITING


def test_audio_extraction_uses_ffmpeg_without_shell(monkeypatch: pytest.MonkeyPatch) -> None:
    import app.ingestion.audio as audio_module
    monkeypatch.setattr(audio_module.shutil, "which", lambda _: "C:/ffmpeg/ffmpeg.exe")

    def fake_run(command: list[str], **kwargs: object) -> object:
        Path(command[-1]).write_bytes(b"RIFF\x00\x00\x00\x00WAVEfmt ")
        assert kwargs.get("shell") is False
        assert command[command.index("-ar") + 1] == "16000"
        return object()

    monkeypatch.setattr(audio_module.subprocess, "run", fake_run)
    assert extract_audio_track(b"synthetic-media", ".mp4").startswith(b"RIFF")


def test_audio_extraction_fails_when_ffmpeg_is_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    import app.ingestion.audio as audio_module
    monkeypatch.setattr(audio_module.shutil, "which", lambda _: None)
    with pytest.raises(AudioToolUnavailableError):
        extract_audio_track(b"synthetic", ".mp4")


def test_audio_extraction_fails_on_bad_media_or_bad_output(monkeypatch: pytest.MonkeyPatch) -> None:
    import app.ingestion.audio as audio_module
    with pytest.raises(AudioExtractionFailedError):
        extract_audio_track(b"synthetic", ".exe")
    monkeypatch.setattr(audio_module.shutil, "which", lambda _: "ffmpeg")
    monkeypatch.setattr(audio_module.subprocess, "run", lambda *args, **kwargs: None)
    with pytest.raises(AudioExtractionFailedError):
        extract_audio_track(b"synthetic", ".mp4")
