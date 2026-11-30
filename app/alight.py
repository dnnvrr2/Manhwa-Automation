"""One recovered raster implementation for native live frames and FFmpeg source frames.

No development Java/classpath fallback. Build engine/alight with build-alight.ps1.
The worker owns one fitted image cache and persists across frame requests.
"""
from __future__ import annotations
import base64
import hashlib
import importlib.util
import logging
import math
import os
from pathlib import Path
import struct
import subprocess
import sys
import threading
import time
import tempfile
from multiprocessing.shared_memory import SharedMemory
from PIL import Image


def bundle_path():
    if getattr(sys, 'frozen', False):
        return Path(sys.executable).parent.parent / 'effects'
    return Path(__file__).resolve().parent.parent / 'engine' / 'alight'


class CpuEffectWorker:
    def __init__(self):
        self.process = None
        self.converted = None
        self.source_key = None

    def frame(self, source, width, height, seconds, settings, cancel=None, field=False):
        if cancel and cancel.is_set():
            raise RuntimeError('Rendering cancelled.')
        # Java's standard ImageIO lacks WebP; decode with the already bundled
        # Pillow and retain one private PNG. Original media stays untouched.
        if Path(source).suffix.lower() == '.webp':
            if self.converted is None: self.converted = tempfile.TemporaryDirectory(prefix='manhwa-effect-source-')
            converted = Path(self.converted.name) / (hashlib.sha256(str(source).encode('utf-8')).hexdigest() + '.png')
            if self.source_key != str(source):
                for previous in Path(self.converted.name).glob('*.png'): previous.unlink(missing_ok=True)
                with Image.open(source) as image: image.convert('RGBA').save(converted)
                self.source_key = str(source)
            source = converted
        if self.process is None:
            bundle = bundle_path()
            java = bundle / 'runtime' / 'bin' / ('java.exe' if os.name == 'nt' else 'java')
            jar = bundle / 'manhwa-effects.jar'
            if not java.is_file() or not jar.is_file():
                raise RuntimeError('Recovered effect runtime is missing. Rebuild/reinstall Manhwa Studio effects.')
            self.process = subprocess.Popen([str(java), '-Djava.awt.headless=true', '-Xmx512m', '-cp', str(jar), 'com.manhwa.EffectWorker'],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        process = self.process
        done = threading.Event()
        # Kill a stuck renderer or a cancelled frame even while a pipe read blocks.
        def watchdog():
            deadline = time.monotonic() + 120
            while not done.wait(.025):
                if (cancel and cancel.is_set()) or time.monotonic() > deadline:
                    try: process.kill()
                    except OSError: pass
                    return
        guard = threading.Thread(target=watchdog, daemon=True); guard.start()
        def read_exact(size):
            chunks = bytearray()
            while len(chunks) < size:
                part = process.stdout.read(size-len(chunks))
                if not part: raise RuntimeError('Rendering cancelled.' if cancel and cancel.is_set() else 'Recovered effect worker stopped or timed out.')
                chunks.extend(part)
            return bytes(chunks)
        try:
            path = base64.b64encode(str(source).encode('utf-8')).decode('ascii')
            mode = '\tfield' if field else ''
            line = f"{path}\t{width}\t{height}\t{seconds:.12f}\t{settings['strength']}\t{settings['speed']}\t{int(settings['turbulence'])}{mode}\n"
            process.stdin.write(line.encode('utf-8')); process.stdin.flush()
            size, = struct.unpack('>i', read_exact(4))
            if size < 0:
                if size < -8192: raise RuntimeError('Invalid effect error response.')
                raise RuntimeError(read_exact(-size).decode('utf-8'))
            if field:
                step = max(1, min(8, min(width, height)//128))
                expected = 12+((width-1+step-1)//step+1)*((height-1+step-1)//step+1)*8
            else:
                expected = width*height*3
            if size != expected: raise RuntimeError('Invalid effect frame response.')
            return read_exact(size)
        except BaseException:
            self.close()
            raise
        finally:
            done.set(); guard.join(timeout=1)

    def close(self):
        process, self.process = self.process, None
        if process is not None:
            if process.poll() is None:
                process.terminate()
                try: process.wait(timeout=2)
                except subprocess.TimeoutExpired: process.kill(); process.wait()
            process.stdin.close(); process.stdout.close()
        if self.converted:
            self.converted.cleanup(); self.converted = None; self.source_key = None

    def __enter__(self): return self
    def __exit__(self, *args): self.close()


class GpuProcess:
    """The GPU owns its context in a killable subprocess, never an editor thread."""
    def __init__(self):
        self.shared = None
        self.shared_size = 0
        command = ([sys.executable, '--effect-gpu-worker'] if getattr(sys, 'frozen', False)
                   else [sys.executable, '-u', '-m', 'app.gpu_effects'])
        self.process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, cwd=Path(__file__).resolve().parents[1],
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)

    def exchange(self, header, payload=b'', expected=None, cancel=None):
        process = self.process
        done = threading.Event()
        def guard():
            deadline = time.monotonic()+120
            while not done.wait(.025):
                if (cancel and cancel.is_set()) or time.monotonic() > deadline:
                    try: process.kill()
                    except OSError: pass
                    return
        watcher = threading.Thread(target=guard, daemon=True); watcher.start()
        def read_exact(size):
            data = process.stdout.read(size)
            if len(data) != size:
                raise RuntimeError('Rendering cancelled.' if cancel and cancel.is_set() else 'GPU renderer stopped or timed out.')
            return data
        try:
            if cancel and cancel.is_set(): raise RuntimeError('Rendering cancelled.')
            process.stdin.write(header.encode('ascii'))
            if payload: process.stdin.write(payload)
            process.stdin.flush()
            size, = struct.unpack('>i', read_exact(4))
            if size < 0:
                if size < -8192: raise RuntimeError('Invalid GPU error response.')
                raise RuntimeError(read_exact(-size).decode('utf-8'))
            if (expected is not None and size != expected) or (expected is None and size > 8192):
                raise RuntimeError('Invalid GPU frame response.')
            return read_exact(size)
        finally:
            done.set(); watcher.join(timeout=1)

    def close(self):
        process = self.process
        if process.poll() is None:
            process.terminate()
            try: process.wait(timeout=2)
            except subprocess.TimeoutExpired: process.kill(); process.wait()
        process.stdin.close(); process.stdout.close()
        if self.shared is not None:
            self.shared.close()
            self.shared.unlink()
            self.shared = None

    def frame(self, field, strength, width, height, cancel=None):
        size = width*height*3
        if self.shared is None or self.shared_size != size:
            replacement = SharedMemory(create=True, size=size)
            try:
                self.exchange(f'B {replacement.name} {size}\n', expected=0, cancel=cancel)
            except BaseException:
                replacement.close(); replacement.unlink(); raise
            previous, self.shared = self.shared, replacement
            self.shared_size = size
            if previous is not None:
                previous.close(); previous.unlink()
        self.exchange(f'R {strength} {len(field)}\n', field, 0, cancel)
        return bytes(self.shared.buf[:size])


class EffectWorker(CpuEffectWorker):
    """Same CPU field and image fit, with hardware sampling when available.

    MANHWA_EFFECT_RENDERER=cpu/gpu/auto selects or diagnoses the backend. Auto
    falls back to the unchanged CPU path if hardware initialization fails.
    """
    def __init__(self, backend=None):
        super().__init__()
        self.requested_backend = backend or os.environ.get('MANHWA_EFFECT_RENDERER', 'auto')
        if self.requested_backend not in ('auto', 'cpu', 'gpu'):
            raise ValueError('Choose auto, cpu or gpu effect rendering.')
        self.backend_name = None
        self.gpu = None
        self.gpu_error = None
        self._fitted_key = None
        self._fitted = None

    def frame(self, source, width, height, seconds, settings, cancel=None):
        if cancel and cancel.is_set():
            raise RuntimeError('Rendering cancelled.')
        if (type(width) is not int or type(height) is not int or min(width, height) < 2
                or width*height > 33554432 or not math.isfinite(seconds) or seconds < 0
                or not math.isfinite(settings['strength']) or not 0 <= settings['strength'] <= 100
                or not math.isfinite(settings['speed']) or not .1 <= settings['speed'] <= 3):
            raise ValueError('Invalid frame dimensions/parameters.')
        if self.backend_name is None:
            # Explicitly injected reference processes retain their reference behavior.
            available = importlib.util.find_spec('moderngl') is not None and importlib.util.find_spec('glcontext') is not None
            self.backend_name = ('gpu' if self.process is None and not self.gpu_error and
                (self.requested_backend == 'gpu' or (self.requested_backend == 'auto' and available)) else 'cpu')
        if self.backend_name == 'cpu':
            return super().frame(source, width, height, seconds, settings, cancel)
        try:
            key = (str(source), width, height)
            if key != self._fitted_key:
                self._fitted = super().frame(source, width, height, seconds, {**settings, 'turbulence': False}, cancel)
                self._fitted_key = key
                if self.gpu is not None:
                    self.gpu.exchange(f'U {width} {height} {len(self._fitted)}\n', self._fitted, 0, cancel)
            if not settings['turbulence'] or settings['strength'] == 0:
                return self._fitted
            if self.gpu is None:
                self.gpu = GpuProcess()
                self.gpu.exchange(f'U {width} {height} {len(self._fitted)}\n', self._fitted, 0, cancel)
            field = super().frame(source, width, height, seconds, settings, cancel, field=True)
            return self.gpu.frame(field, settings['strength'], width, height, cancel)
        except Exception as error:
            self.close()
            if self.requested_backend != 'auto' or (cancel and cancel.is_set()):
                raise
            self.gpu_error = str(error)
            self.backend_name = 'cpu'
            logging.getLogger(__name__).warning('GPU sampling unavailable; using CPU renderer: %s', error)
            return super().frame(source, width, height, seconds, settings, cancel)

    def close(self):
        super().close()
        if self.gpu is not None:
            self.gpu.close(); self.gpu = None
        self.backend_name = None
        self._fitted_key = self._fitted = None
