"""Cancellable narration preparation; only the protocol thread publishes job state."""
from __future__ import annotations

import hashlib
import json
import os
import tempfile
import threading
import wave
import array
import math
import sys
from pathlib import Path
from typing import Any
from uuid import uuid4

from app.voice import render_voice_preview
from .documents import ProjectReadError


def waveform_peaks(path, cancel, bins=2048):
    """Bounded peak envelope from 16-bit PCM, never load the entire WAV."""
    peaks = []
    with wave.open(str(path), 'rb') as stream:
        if stream.getsampwidth() != 2 or stream.getcomptype() != 'NONE':
            raise RuntimeError('Prepared audio must be 16-bit PCM for waveform preview.')
        frames = stream.getnframes()
        step = max(1, math.ceil(frames / bins))
        while data := stream.readframes(step):
            if cancel.is_set():
                raise RuntimeError('Audio preparation was cancelled.')
            values = array.array('h', data)
            if sys.byteorder != 'little':
                values.byteswap()
            peaks.append(round(max(abs(min(values)), abs(max(values))) / 32768, 5))
    return peaks


def usable_cache(path):
    try:
        with wave.open(str(path), 'rb') as stream:
            return (stream.getnchannels() == 2 and stream.getsampwidth() == 2 and stream.getnframes() > 0
                    and stream.getframerate() > 0 and stream.getnframes() * 4 <= path.stat().st_size)
    except (OSError, ValueError, EOFError, wave.Error):
        return False


class PlaybackJobs:
    def __init__(self):
        self.job: dict[str, Any] | None = None
        self.cancel = threading.Event()
        self.worker: threading.Thread | None = None
        self.lock = threading.Lock()
        self.peaks = []

    def close(self):
        self.cancel.set()
        if self.worker:
            self.worker.join(timeout=3)

    def start(self, project_id: str, settings: dict[str, Any], revision: int = 0) -> dict[str, Any]:
        self.close()
        cancel = threading.Event()
        self.cancel = cancel
        job = {"kind": "playback-job", "projectId": project_id, "revision": revision, "jobId": str(uuid4()),
               "state": "preparing", "message": "Preparing saved narration…", "audioPath": "", "duration": 0,
               "speed": settings["speed"], "pitch": settings["pitch"], "cutCount": len(settings["cuts"])}
        self.job = job
        self.peaks = []

        def work():
            try:
                source = Path(settings["path"])
                if not source.is_file():
                    raise RuntimeError("Narration is missing. Restore the saved audio file, then reload the project.")
                info = source.stat()
                music = settings.get('musicPath', '') if settings.get('musicEnabled', False) else ''
                if settings.get('musicEnabled', False) and (not music or not Path(music).is_file()):
                    raise RuntimeError('Music is missing. Restore its file, choose another track, or remove music.')
                music_info = Path(music).stat() if music else None
                key = hashlib.sha256(json.dumps([str(source), info.st_size, info.st_mtime_ns, settings,
                    [music_info.st_size, music_info.st_mtime_ns] if music_info else None, "mix-v2"], sort_keys=True).encode()).hexdigest()
                directory = Path(os.environ.get("MANHWA_CACHE_DIR", str(Path(tempfile.gettempdir()) / "manhwa-studio-voice")))
                directory.mkdir(parents=True, exist_ok=True)
                output = directory / f"{key}.wav"
                partial = directory / f"{key}-{job['jobId']}.partial.wav"
                try:
                    if not usable_cache(output):
                        render_voice_preview(str(source), str(partial), settings["speed"], settings["pitch"], settings["cuts"], cancel=cancel,
                                             **({'music_path': music, 'music_volume': settings.get('musicVolume', .16), 'music_options': settings.get('musicOptions', {})} if music else {}))
                        if cancel.is_set():
                            raise RuntimeError("Narration preparation was cancelled.")
                        partial.replace(output)
                    with wave.open(str(output), "rb") as stream:
                        duration = stream.getnframes() / stream.getframerate()
                    if duration <= 0:
                        raise RuntimeError("The saved cuts remove all narration. Undo the last cut or import new narration.")
                    peaks = waveform_peaks(output, cancel)
                    with self.lock:
                        if cancel.is_set():
                            raise RuntimeError('Narration preparation was cancelled.')
                        if self.job is not job:
                            return
                        self.peaks = peaks
                        job.update(state="ready", message="Project audio ready.", audioPath=str(output), duration=duration)
                finally:
                    partial.unlink(missing_ok=True)
            except Exception as error:
                with self.lock:
                    job.update(state="cancelled" if cancel.is_set() else "error", message=str(error)[:1200])
        self.worker = threading.Thread(target=work, name="voice-preview", daemon=True)
        self.worker.start()
        return self.snapshot()

    def snapshot(self) -> dict[str, Any]:
        with self.lock:
            assert self.job is not None
            return dict(self.job)

    def cancel_job(self):
        self.close()
        with self.lock:
            if self.job:
                self.job.update(state='cancelled', message='Audio preparation cancelled. Retry project audio when ready.', audioPath='')
            self.peaks = []

    def waveform(self):
        with self.lock:
            if not self.job or self.job['state'] != 'ready':
                raise ProjectReadError('JOB_NOT_READY', 'Prepare project audio before loading the waveform.')
            return {'kind': 'waveform', 'projectId': self.job['projectId'], 'revision': self.job['revision'],
                    'jobId': self.job['jobId'], 'duration': self.job['duration'], 'peaks': list(self.peaks)}
