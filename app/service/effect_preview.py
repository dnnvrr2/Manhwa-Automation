"""One in-flight render plus one replaceable pending request; bounded private frames."""
import math
import tempfile
import threading
import time
from pathlib import Path
from uuid import uuid4
from PIL import Image
from app.alight import EffectWorker
from app.image_video import settings_for, images_only
from app.renderer import panel_render_timeline
from .documents import ProjectReadError
from .exports import model_for_render


class EffectPreview:
    def __init__(self):
        self.lock = threading.Condition()
        self.thread = None
        self.worker = EffectWorker()
        self.directory = None
        self.pending = None
        self.latest = None
        self.cancel = threading.Event()
        self.closed = False
        self.files = []
        self.model = None
        self.timeline = None

    def close(self):
        with self.lock:
            self.closed = True; self.cancel.set(); self.pending = None
            self.lock.notify_all()
        if self.thread: self.thread.join(timeout=3)
        self.worker.close()
        if self.directory: self.directory.cleanup()
        self.__init__()

    def command(self, session, params):
        required = {'projectId', 'revision', 'requestId', 'seconds', 'size', 'action'}
        if set(params) != required:
            raise ProjectReadError('INVALID_PARAMS', 'Choose the current effect preview request.')
        pid, rev, rid, seconds, size, action = (params[k] for k in ('projectId', 'revision', 'requestId', 'seconds', 'size', 'action'))
        session.store.require(pid, rev)
        if (not isinstance(rid, str) or not 1 <= len(rid) <= 128 or type(seconds) not in (int, float)
            or not math.isfinite(seconds) or seconds < 0 or type(size) is not int or size not in (180, 360, 720)
            or action not in ('render', 'status', 'cancel')):
            raise ProjectReadError('INVALID_PARAMS', 'Choose a valid frame time, request ID and preview size.')
        with self.lock:
            if action == 'cancel':
                if self.latest and self.latest['requestId'] == rid:
                    self.cancel.set(); self.pending = None
                    self.latest.update(state='cancelled', framePath='')
            elif action == 'render':
                if self.latest and self.latest['requestId'] == rid:
                    if self.latest['seconds'] != seconds or self.latest['size'] != size:
                        raise ProjectReadError('INVALID_PARAMS', 'A preview request ID cannot be reused for another frame.')
                    return dict(self.latest)
                if self.model is None:
                    self.model = model_for_render(session.store.data, session.store.path, session.panels, session.audio)
                    self.timeline = panel_render_timeline(self.model)
                model, timeline = self.model, self.timeline
                if not images_only(model) or not timeline:
                    raise ProjectReadError('INVALID_PARAMS', 'Add images to an images-only project before previewing effects.')
                # Frame-start sampling uses exactly the export timeline, including markers.
                frame = min(math.floor(seconds * model.fps + 1e-7), round(timeline[-1][2]*model.fps)-1)
                sampled = frame / model.fps
                index = next(i for i, start, end in timeline if start <= sampled < end)
                w, h = model.resolution
                scale = size / max(w, h); width, height = max(2, round(w*scale)), max(2, round(h*scale))
                self.cancel.set(); self.cancel = threading.Event()
                result = dict(kind='effect-frame', projectId=pid, revision=rev, requestId=rid,
                    seconds=seconds, sampleTime=sampled, size=size, panel=index, width=width, height=height,
                    elapsed=0, state='pending', framePath='', message='')
                self.latest = result
                self.pending = (result, model.panels[index].render_path, settings_for(model), self.cancel)
                if self.directory is None: self.directory = tempfile.TemporaryDirectory(prefix='manhwa-effects-')
                if self.thread is None:
                    self.thread = threading.Thread(target=self._run, name='effect-preview', daemon=True); self.thread.start()
                self.lock.notify_all()
            if not self.latest or self.latest['requestId'] != rid:
                raise ProjectReadError('STALE_REQUEST', 'This preview frame was replaced.')
            return dict(self.latest)

    def _run(self):
        while True:
            with self.lock:
                self.lock.wait_for(lambda: self.closed or self.pending is not None)
                if self.closed: return
                result, source, settings, cancel = self.pending; self.pending = None
            started = time.perf_counter()
            try:
                raw = self.worker.frame(source, result['width'], result['height'], result['sampleTime'], settings, cancel)
                with self.lock:
                    if self.closed or cancel.is_set() or self.latest is not result: continue
                    path = Path(self.directory.name) / f'{uuid4()}.png'
                    Image.frombytes('RGB', (result['width'], result['height']), raw).save(path)
                    self.files.append(path)
                    while len(self.files) > 4: self.files.pop(0).unlink(missing_ok=True)
                    result.update(state='ready', framePath=str(path), elapsed=time.perf_counter()-started)
            except Exception as error:
                with self.lock:
                    if self.latest is result and not cancel.is_set():
                        result.update(state='error', message=str(error)[:1000], elapsed=time.perf_counter()-started)
