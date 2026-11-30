"""Local Upscayl jobs. Generate immutable assets, then apply on the service thread."""
import copy
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import threading
import time
from uuid import uuid4

from PIL import ImageOps
from .documents import ProjectReadError
from .history import Change
from .panel_edits import source_image


def fail(message):
    raise ProjectReadError('UPSCAYL', message)


class UpscaylJobs:
    def __init__(self, config_path=None):
        self.config_path = Path(config_path or Path(os.environ.get('LOCALAPPDATA', Path.home())) / 'ManhwaStudio' / 'upscayl.json')
        self.job = None
        self.worker = None
        self.cancel = threading.Event()
        self.lock = threading.Lock()
        self.outputs = []
        self.folder = None
        self.applied = False

    def config(self):
        try:
            saved = json.loads(self.config_path.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            saved = {}
        if not isinstance(saved, dict): saved = {}
        resources = Path.home() / 'Desktop' / 'Upscayl Updated' / 'resources'
        candidates = [resources, Path(os.environ.get('LOCALAPPDATA', '')) / 'Programs' / 'Upscayl' / 'resources',
                      Path(os.environ.get('ProgramFiles', 'C:/Program Files')) / 'Upscayl' / 'resources']
        resources = next((p for p in candidates if (p / 'bin' / 'upscayl-bin.exe').is_file()), resources)
        executable = saved.get('executable', str(resources / 'bin' / 'upscayl-bin.exe'))
        models = saved.get('modelsPath', str(resources / 'models'))
        folder = Path(models)
        names = sorted(p.stem for p in folder.glob('*.param') if re.fullmatch(r'[A-Za-z0-9_.-]{1,120}', p.stem)
                       and p.stem.endswith('-4x') and (folder / (p.stem + '.bin')).is_file())[:200] if folder.is_dir() else []
        selected = saved.get('model', 'digital-art-4x')
        return {'kind': 'upscayl-config', 'executable': executable, 'modelsPath': models, 'models': names,
                'model': selected if selected in names else next(iter(names), ''), 'scale': saved.get('scale', 4) if saved.get('scale', 4) in (2, 3, 4) else 4,
                'available': Path(executable).is_file() and bool(names)}

    def configure(self, changes):
        if not changes or set(changes) - {'executable', 'modelsPath', 'model', 'scale'}:
            fail('Choose valid Upscayl settings.')
        config = self.config()
        for key in ('executable', 'modelsPath'):
            if key in changes:
                value = changes[key]
                if not isinstance(value, str) or not value or len(value) > 8192 or '\0' in value or not Path(value).is_absolute():
                    fail('Choose an existing Upscayl engine or model folder.')
                if key == 'executable' and (Path(value).name.lower() != 'upscayl-bin.exe' or not Path(value).is_file()):
                    fail('Choose upscayl-bin.exe inside Upscayl resources/bin.')
                if key == 'modelsPath' and not Path(value).is_dir(): fail('Choose an existing models folder.')
        if 'scale' in changes and (type(changes['scale']) is not int or changes['scale'] not in (2, 3, 4)):
            fail('Choose 2×, 3×, or 4×.')
        if 'model' in changes and changes['model'] not in config['models']: fail('Choose an installed model.')
        config.update(changes)
        self.config_path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.config_path.with_suffix('.tmp')
        temporary.write_text(json.dumps({k: config[k] for k in ('executable', 'modelsPath', 'model', 'scale')}), encoding='utf-8')
        temporary.replace(self.config_path)
        return self.config()

    def snapshot(self):
        with self.lock:
            if not self.job: fail('Start an Upscayl job first.')
            return dict(self.job)

    def close(self):
        self.cancel.set()
        if self.worker: self.worker.join(timeout=3)
        if self.worker and self.worker.is_alive(): return
        if self.folder and not self.applied and self.folder.exists() and not self.folder.is_symlink() and not self.folder.is_junction():
            shutil.rmtree(self.folder, ignore_errors=True)
            self.outputs = []
            if self.job and self.job['state'] == 'ready':
                with self.lock: self.job.update(state='cancelled', message='Upscayl results discarded. Start again from the current project.')

    def start(self, store, selection, model, scale):
        if self.worker and self.worker.is_alive(): fail('Finish or cancel the current Upscayl job.')
        self.close()
        if selection == 'all': selection = list(range(len(store.data['panels'])))
        if (not isinstance(selection, list) or not 1 <= len(selection) <= 50000
                or any(type(i) is not int or not 0 <= i < len(store.data['panels']) for i in selection)
                or len(set(selection)) != len(selection)): fail('Choose panels to upscale.')
        config = self.config()
        if not config['available']: fail('Locate your Upscayl engine and models in Settings.')
        if model not in config['models'] or not model.endswith('-4x'): fail('Choose an installed 4× Upscayl model.')
        if type(scale) is not int or scale not in (2, 3, 4): fail('Choose 2×, 3×, or 4×.')
        sources = []
        for i in selection:
            panel = store.data['panels'][i]
            source = (store.path.parent / panel['path']).resolve()
            with source_image(source) as image:
                if image.width * image.height * scale * scale > 32_000_000:
                    fail(f'Panel {i + 1} would exceed 32 million pixels. Choose a smaller scale.')
            sources.append((i, source, source.stat(), copy.deepcopy(panel)))
        self.configure({'model': model, 'scale': scale})
        parent = store.path.parent.resolve()
        folder = parent / ('.manhwa-upscayl-' + str(uuid4()))
        self.folder = folder
        self.applied = False
        self.cancel = threading.Event()
        cancel = self.cancel
        job = {'kind': 'upscayl-job', 'projectId': store.project_id, 'revision': store.revision, 'jobId': str(uuid4()),
               'state': 'running', 'completed': 0, 'total': len(sources), 'message': 'Starting Upscayl…'}
        self.job = job
        self.outputs = []

        def update(**values):
            with self.lock: job.update(values)

        def run():
            success = False
            try:
                folder.mkdir()
                outputs = []
                for i, source, expected, panel in sources:
                    if cancel.is_set(): raise InterruptedError('Upscayl cancelled.')
                    update(message=f'Upscaling panel {i + 1} ({len(outputs) + 1} of {len(sources)})…')
                    # Normalize EXIF orientation before passing pixels to the CLI.
                    incoming = folder / 'input.png'
                    with source_image(source) as image, ImageOps.exif_transpose(image) as oriented:
                        oriented.convert('RGBA' if 'A' in oriented.getbands() else 'RGB').save(incoming)
                        expected_size = (oriented.width * scale, oriented.height * scale)
                    output = folder / f'{i + 1:05d}.png'
                    log = folder / 'engine.log'
                    args = [config['executable'], '-i', str(incoming), '-o', str(output), '-m', config['modelsPath'],
                            '-n', model, '-z', '4', '-s', str(scale), '-t', '128', '-f', 'png']
                    with log.open('wb') as diagnostics:
                        process = subprocess.Popen(args, stdout=diagnostics, stderr=diagnostics,
                            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
                        started = time.monotonic()
                        try:
                            while process.poll() is None:
                                if cancel.wait(.1): raise InterruptedError('Upscayl cancelled.')
                                if time.monotonic() - started > 1800: fail('Upscayl took too long for this panel. Try a smaller scale or another model.')
                        finally:
                            if process.poll() is None: process.kill()
                            process.wait(timeout=5)
                    if process.returncode != 0: fail('Upscayl could not process this panel. Check your GPU and model, then retry. ' + log.read_text(errors='replace')[-500:])
                    with source_image(output) as result:
                        if result.size != expected_size: fail('Upscayl returned an unexpected image size.')
                    stat = source.stat()
                    if (stat.st_size, stat.st_mtime_ns) != (expected.st_size, expected.st_mtime_ns): fail('A panel source changed during upscaling. Retry.')
                    panel['path'] = str(output)
                    rect = panel.get('crop_rect')
                    if rect:
                        with source_image(output) as image:
                            x, y, w, h = rect
                            left, top = min(image.width - 1, round(x * image.width)), min(image.height - 1, round(y * image.height))
                            right = max(left + 1, min(image.width, round((x + w) * image.width)))
                            bottom = max(top + 1, min(image.height, round((y + h) * image.height)))
                            crop = folder / f'{i + 1:05d}-crop.png'
                            image.crop((left, top, right, bottom)).save(crop)
                        panel['crop_path'] = str(crop)
                    elif panel.get('crop_path'):
                        fail('Reset or reapply this panel’s legacy crop before upscaling.')
                    outputs.append((i, panel))
                    update(completed=len(outputs))
                for _, source, expected, _ in sources:
                    stat = source.stat()
                    if (stat.st_size, stat.st_mtime_ns) != (expected.st_size, expected.st_mtime_ns): fail('A source changed before Upscayl finished. Retry.')
                if cancel.is_set(): raise InterruptedError('Upscayl cancelled.')
                incoming.unlink(missing_ok=True)
                self.outputs = outputs
                success = True
                update(state='ready', message=f'{len(outputs)} panels upscaled. Ready to apply.')
            except InterruptedError as error:
                update(state='cancelled', message=str(error))
            except Exception as error:
                update(state='error', message=str(error)[:1000])
            finally:
                if not success and folder.exists() and folder.parent == parent and not folder.is_symlink() and not folder.is_junction():
                    shutil.rmtree(folder, ignore_errors=True)
        self.worker = threading.Thread(target=run, name='upscayl-panels', daemon=True)
        self.worker.start()
        return self.snapshot()

    def change(self, store):
        if self.snapshot()['state'] != 'ready': fail('Wait for Upscayl to finish before applying.')
        before = store.data['panels']
        after = copy.deepcopy(before)
        for i, panel in self.outputs:
            with source_image(panel['path']): pass
            after[i] = panel
        return Change('Upscayl panels', ('panels',), before, after)
