"""Local, revision-bound image quality suggestions; never edits project/media."""
from pathlib import Path
import threading
from uuid import uuid4

import numpy as np
from PIL import Image, ImageOps
from .documents import ProjectReadError
from .panel_edits import source_image


def image_quality(image, resolution):
    """Conservative heuristics for insufficient native pixels and strong softness."""
    width, height = image.size
    enlargement = max(resolution[0] / width, resolution[1] / height)
    low_resolution = enlargement > 1.4
    gray = ImageOps.grayscale(image)
    try:
        gray.thumbnail((768, 768), Image.Resampling.LANCZOS)
        pixels = np.asarray(gray, dtype=np.float32)
        blurry = False
        if min(pixels.shape) >= 32:
            center = pixels[1:-1, 1:-1]
            dx = pixels[1:-1, 2:] - center
            dy = pixels[2:, 1:-1] - center
            edges = float(np.mean(dx * dx + dy * dy))
            laplacian = pixels[:-2, 1:-1] + pixels[2:, 1:-1] + pixels[1:-1, :-2] + pixels[1:-1, 2:] - 4 * center
            # Blank/flat artwork is not evidence of blur. Require visible structure
            # and unusually little fine detail relative to that structure.
            blurry = edges > 4 and float(pixels.std()) > 12 and float(np.var(laplacian)) / edges < .18
        return low_resolution, blurry
    finally:
        gray.close()


class PanelQualityJobs:
    def __init__(self):
        self.worker = None
        self.job = None
        self.cancel = threading.Event()
        self.lock = threading.Lock()

    def snapshot(self):
        with self.lock:
            if not self.job: raise ProjectReadError('QUALITY_MISSING', 'Start a quality scan first.')
            return {**self.job, 'indices': list(self.job['indices'])}

    def close(self):
        self.cancel.set()
        if self.worker: self.worker.join(timeout=3)
        with self.lock:
            if self.job and self.job['state'] in ('running', 'ready'):
                self.job.update(state='cancelled', indices=[], message='Quality scan cancelled. Scan the current project again.')

    def start(self, project_id, revision, panels, resolution):
        if self.worker and self.worker.is_alive():
            raise ProjectReadError('QUALITY_BUSY', 'Finish or cancel the current quality scan.')
        if not panels: raise ProjectReadError('QUALITY_EMPTY', 'Import panels before checking image quality.')
        self.close()
        self.cancel = threading.Event()
        cancel = self.cancel
        job = {'kind': 'panel-quality-job', 'projectId': project_id, 'revision': revision, 'jobId': str(uuid4()),
               'state': 'running', 'completed': 0, 'total': len(panels), 'indices': [], 'flagged': 0,
               'lowResolution': 0, 'blurry': 0, 'skipped': 0, 'message': 'Checking panel image quality…'}
        self.job = job

        def update(**values):
            with self.lock: job.update(values)

        def run():
            cache = {}
            matches = []
            low_count = blur_count = skipped = 0
            try:
                for index, panel in enumerate(panels):
                    if cancel.is_set(): return
                    source = panel['mediaPath']
                    try:
                        if not source or panel['issue'] == 'crop-unavailable': raise ValueError('Missing panel image or crop')
                        path = Path(source)
                        before = path.stat()
                        key = (source, before.st_size, before.st_mtime_ns)
                        if key not in cache:
                            with source_image(path) as raw, ImageOps.exif_transpose(raw) as oriented:
                                result = image_quality(oriented, resolution)
                            after = path.stat()
                            if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
                                raise ValueError('Image changed during scan')
                            cache[key] = result
                        low, blur = cache[key]
                        low_count += int(low)
                        blur_count += int(blur)
                        if low or blur: matches.append(index)
                    except (OSError, ValueError):
                        skipped += 1
                    update(completed=index + 1, message=f'Checked {index + 1} of {len(panels)} panels…')
                if cancel.is_set(): return
                count = len(matches)
                message = (f'Found {count} likely low-quality panels: {low_count} with low resolution, {blur_count} that appear blurry. '
                           'Some panels may have both issues. Review the selection before upscaling.') if count else 'No likely low-quality panels found. Your selection was kept.'
                if count > 1000: message += ' Selected the first 1,000 matches; the editor supports up to 1,000 selected panels.'
                if skipped: message += f' Skipped {skipped} missing, unsupported, or unreadable images.'
                update(state='ready', indices=matches[:1000], flagged=count, lowResolution=low_count, blurry=blur_count, skipped=skipped, message=message)
            except Exception as error:
                update(state='error', indices=[], message=f'Quality scan could not finish: {str(error)[:500]}')
            finally:
                if cancel.is_set(): update(state='cancelled', indices=[], message='Quality scan cancelled. Your selection was kept.')
        self.worker = threading.Thread(target=run, name='panel-quality-scan', daemon=True)
        self.worker.start()
        return self.snapshot()
