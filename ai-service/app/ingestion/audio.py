from __future__ import annotations

import shutil
import subprocess
import tempfile
from pathlib import Path

from app.ingestion.errors import AudioExtractionFailedError, AudioToolUnavailableError, EmptyExtractionError

_ALLOWED_MEDIA_SUFFIXES = {".mp4", ".mov", ".mkv", ".webm", ".mp3", ".m4a", ".wav", ".aac"}


def extract_audio_track(source_bytes: bytes, source_suffix: str, *, ffmpeg_binary: str = "ffmpeg", timeout_seconds: int = 120) -> bytes:
    """Extract mono 16 kHz PCM WAV bytes; never invokes a transcription provider."""
    suffix = source_suffix.lower()
    if suffix not in _ALLOWED_MEDIA_SUFFIXES:
        raise AudioExtractionFailedError()
    if not source_bytes:
        raise EmptyExtractionError()
    executable = shutil.which(ffmpeg_binary)
    if executable is None:
        raise AudioToolUnavailableError()
    try:
        with tempfile.TemporaryDirectory(prefix="vertexlearn-ai-audio-") as temp_dir:
            source_path = Path(temp_dir) / f"source{suffix}"
            output_path = Path(temp_dir) / "audio.wav"
            source_path.write_bytes(source_bytes)
            subprocess.run(
                [executable, "-nostdin", "-v", "error", "-i", str(source_path), "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-f", "wav", str(output_path)],
                check=True, capture_output=True, timeout=timeout_seconds, shell=False,
            )
            if not output_path.is_file():
                raise AudioExtractionFailedError()
            output = output_path.read_bytes()
            if not output.startswith(b"RIFF") or b"WAVE" not in output[:16]:
                raise AudioExtractionFailedError()
            return output
    except AudioExtractionFailedError:
        raise
    except FileNotFoundError as exc:
        raise AudioToolUnavailableError() from exc
    except (subprocess.TimeoutExpired, subprocess.CalledProcessError, OSError) as exc:
        raise AudioExtractionFailedError() from exc
