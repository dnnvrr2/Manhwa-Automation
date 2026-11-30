"""Optional local Phonon-2 transcription through Fermion's command-line tool."""

from __future__ import annotations

import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import time
from threading import Event
from pathlib import Path

from .models import Word


class PhononError(ValueError):
    pass


def find_fermion() -> str | None:
    """Find the project runtime even when its Scripts directory is not on PATH."""
    executable = "fermion.exe" if sys.platform == "win32" else "fermion"
    override = os.environ.get('MANHWA_FERMION')
    if override and Path(override).is_absolute() and Path(override).is_file():
        return override
    executable_dir = Path(sys.executable).resolve().parent
    roots = (Path.cwd(), Path(__file__).resolve().parent.parent,
             executable_dir, executable_dir.parent, executable_dir.parent.parent)
    candidates = [root / ".venv" / ("Scripts" if sys.platform == "win32" else "bin") / executable
                  for root in roots]
    candidates.append(executable_dir / "Scripts" / executable)
    return next((str(path) for path in candidates if path.is_file()), None) or shutil.which("fermion")


def parse_phonon_words(data: dict) -> list[Word]:
    """Read the word times returned by ``fermion transcribe ... --json``."""
    if not isinstance(data, dict):
        raise PhononError("Phonon 2 returned an invalid JSON transcript.")
    if data.get("truncated"):
        raise PhononError("Phonon 2 truncated the transcript. Try a shorter audio file.")
    items = data.get("words")
    if not isinstance(items, list) or not items:
        raise PhononError("Phonon 2 returned no word timestamps. Check that Phonon 2 is installed and the voice contains English speech.")
    words = []
    for item in items:
        if not isinstance(item, dict):
            raise PhononError("Phonon 2 returned an invalid word timestamp.")
        text = str(item.get("word", item.get("text", ""))).strip()
        try:
            start, end = float(item["start"]), float(item["end"])
        except (KeyError, TypeError, ValueError) as exc:
            raise PhononError("Phonon 2 returned a word without valid start and end times.") from exc
        # Phonon clamps tokens to each decoding window's end, so boundary
        # words can legitimately have start == end. Keep the model's times.
        if not text or not math.isfinite(start) or not math.isfinite(end) or start < 0 or end < start:
            raise PhononError("Phonon 2 returned an invalid word timestamp.")
        if words and start < words[-1].start:
            raise PhononError("Phonon 2 returned words out of time order.")
        words.append(Word(text, start, end))
    return words


def _run_cancelable(args, directory, cancel):
    """Drain output to files while checking cancellation; never leave a child alive."""
    flags = subprocess.CREATE_NO_WINDOW if sys.platform == 'win32' else 0
    with open(Path(directory) / 'stdout.log', 'w+b') as stdout, open(Path(directory) / 'stderr.log', 'w+b') as stderr:
        process = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=stdout, stderr=stderr, creationflags=flags)
        started = time.monotonic()
        try:
            while process.poll() is None:
                if cancel.wait(.15):
                    raise PhononError('Transcription cancelled.')
                if time.monotonic() - started > 3600:
                    raise PhononError('Transcription took over an hour. Try a shorter audio file.')
                if os.fstat(stdout.fileno()).st_size > 32 * 1024**2 or os.fstat(stderr.fileno()).st_size > 8 * 1024**2:
                    raise PhononError('Transcription output exceeded its limit. Try a shorter audio file.')
        finally:
            if process.poll() is None:
                if sys.platform == 'win32':
                    try:
                        subprocess.run([str(Path(os.environ.get('SystemRoot', 'C:/Windows')) / 'System32' / 'taskkill.exe'), '/PID', str(process.pid), '/T', '/F'],
                                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=flags, timeout=5, check=False)
                    except (OSError, subprocess.TimeoutExpired):
                        pass
                if process.poll() is None:
                    process.kill()
            process.wait()
        if cancel.is_set():
            raise PhononError('Transcription cancelled.')
        stdout.seek(0); stderr.seek(0)
        output = stdout.read(32 * 1024**2 + 1)
        error = stderr.read(8 * 1024**2 + 1)
        if len(output) > 32 * 1024**2 or len(error) > 8 * 1024**2:
            raise PhononError('Transcription output exceeded its limit. Try a shorter audio file.')
        if process.returncode:
            raise PhononError('Local transcription failed: ' + error.decode('utf-8', errors='replace')[-800:])
        return output.decode('utf-8', errors='replace')


def transcribe_with_phonon(audio_path: str, *, cancel: Event | None = None, progress=None) -> list[Word]:
    """Transcribe an imported voice file without adding Phonon to core dependencies."""
    source = Path(audio_path)
    if not source.is_file():
        raise PhononError("Import an existing narration audio file first.")
    fermion = find_fermion()
    if not fermion:
        raise PhononError("Fermion CLI was not found. Install the project runtime with pip install -r requirements.txt, then restart the app.")

    if cancel is not None:
        ffmpeg = os.environ.get('MANHWA_FFMPEG') or shutil.which('ffmpeg')
        if not ffmpeg:
            raise PhononError('FFmpeg is unavailable. Install FFmpeg or use the packaged prototype, then retry.')
        with tempfile.TemporaryDirectory(prefix='manhwa-transcription-') as directory:
            converted = str(Path(directory) / 'narration.wav')
            if progress:
                progress('Preparing 16 kHz mono narration.')
            _run_cancelable([ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-i', str(source), '-vn',
                             '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', converted], directory, cancel)
            if progress:
                progress('Recognizing speech locally. The first run may download the Phonon 2 model; duration varies.')
            output = _run_cancelable([fermion, 'transcribe', 'phonon-2', converted, '--json'], directory, cancel)
            try:
                return parse_phonon_words(json.loads(output))
            except json.JSONDecodeError as exc:
                raise PhononError('Phonon 2 did not return JSON word timestamps. Check the runtime and retry.') from exc

    flags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
    with tempfile.TemporaryDirectory(prefix="manhwa-phonon-") as directory:
        input_path = source
        if source.suffix.lower() in {".mp3", ".m4a"}:
            ffmpeg = shutil.which("ffmpeg")
            if not ffmpeg:
                raise PhononError("FFmpeg is required to convert MP3/M4A narration for Phonon 2.")
            input_path = Path(directory) / "narration.wav"
            conversion = subprocess.run(
                [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-i", str(source),
                 "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(input_path)],
                stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=flags,
            )
            if conversion.returncode:
                raise PhononError(f"Could not convert narration audio: {conversion.stderr.strip()[-600:]}")

        result = subprocess.run(
            [fermion, "transcribe", "phonon-2", str(input_path), "--json"],
            stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=flags,
        )
        if result.returncode:
            detail = result.stderr.strip()[-800:] or "Unknown CLI error."
            raise PhononError(f"Phonon 2 transcription failed: {detail}")
        try:
            data = json.loads(result.stdout)
        except json.JSONDecodeError as exc:
            raise PhononError("Phonon 2 did not return JSON word timestamps.") from exc
        return parse_phonon_words(data)
