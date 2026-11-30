"""Cancellable, atomic numbered copies; original project/media are read-only."""
import hashlib
import json
from pathlib import Path
import shutil
import threading
from uuid import uuid4

from .documents import ProjectReadError
from .panel_edits import source_image


class PanelCopyJobs:
    MAX_BYTES = 2 * 1024**3

    def __init__(self):
        self.job = None
        self.worker = None
        self.cancel = threading.Event()
        self.lock = threading.Lock()

    def snapshot(self):
        with self.lock:
            if not self.job: raise ProjectReadError('COPY_MISSING', 'Start a numbered copy first.')
            return dict(self.job)

    def close(self):
        self.cancel.set()
        if self.worker: self.worker.join(timeout=8)

    def cancel_job(self):
        self.close()
        return self.snapshot()

    def start(self, project_id, revision, panels, directory):
        if self.job and self.snapshot()['state'] == 'copying':
            raise ProjectReadError('COPY_BUSY', 'Finish or cancel the current numbered copy.')
        self.close()
        if self.worker and self.worker.is_alive():
            raise ProjectReadError('COPY_BUSY', 'Wait for the previous copy to finish cleaning up.')
        if not 1 <= len(panels) <= 500:
            raise ProjectReadError('COPY_LIMIT', 'Copy 1 to 500 panels per project; split larger chapters first.')
        if not isinstance(directory, str) or not directory or len(directory) > 8192 or '\0' in directory:
            raise ProjectReadError('INVALID_PARAMS', 'Choose a destination folder with the desktop picker.')
        parent = Path(directory).resolve()
        if not parent.is_dir(): raise ProjectReadError('COPY_FOLDER', 'Choose an existing writable destination folder.')
        sources = []
        for panel in panels:
            if not panel['mediaPath'] or panel['issue'] == 'crop-unavailable':
                raise ProjectReadError('COPY_SOURCE', 'Restore missing panel images/crops before making numbered copies.')
            source = Path(panel['mediaPath'])
            stat = source.stat()
            sources.append((source, (stat.st_size, stat.st_mtime_ns), panel['cropped']))
        if sum(meta[0] for _, meta, _ in sources) > self.MAX_BYTES:
            raise ProjectReadError('COPY_LIMIT', 'Numbered copies are limited to 2 GiB. Split larger chapters first.')
        identifier = str(uuid4())
        stage = parent / ('.manhwa-copy-' + identifier)
        output = parent / ('Numbered panels-' + identifier[:8])
        self.cancel = threading.Event()
        self.job = {'kind': 'panel-copy-job', 'projectId': project_id, 'revision': revision, 'jobId': identifier,
                    'state': 'copying', 'completed': 0, 'total': len(sources), 'message': 'Copying panel images…', 'folderPath': ''}
        cancel = self.cancel
        job = self.job

        def update(**values):
            with self.lock: job.update(values)

        def run():
            created = False
            try:
                stage.mkdir(); created = True
                manifest = []
                copied_bytes = 0
                for i, (source, expected, cropped) in enumerate(sources, 1):
                    if cancel.is_set(): raise InterruptedError('Numbered copy cancelled.')
                    with source_image(source): pass
                    stat = source.stat()
                    if (stat.st_size, stat.st_mtime_ns) != expected: raise ValueError('A source image changed. Retry from the current project.')
                    name = f'{i:03d}{source.suffix.lower()}'
                    digest = hashlib.sha256()
                    with source.open('rb') as incoming, (stage / name).open('xb') as destination:
                        while chunk := incoming.read(1024 * 1024):
                            if cancel.is_set(): raise InterruptedError('Numbered copy cancelled.')
                            copied_bytes += len(chunk)
                            if copied_bytes > self.MAX_BYTES: raise ValueError('The copy exceeds 2 GiB. Split larger chapters first.')
                            destination.write(chunk); digest.update(chunk)
                    stat = source.stat()
                    if (stat.st_size, stat.st_mtime_ns) != expected: raise ValueError('A source image changed while copying. Retry.')
                    manifest.append({'number': i, 'file': name, 'sourceName': source.name, 'cropped': cropped, 'sha256': digest.hexdigest()})
                    update(completed=i, message=f'Copied {i} of {len(sources)} panels.')
                (stage / 'copies.json').write_text(json.dumps({'format': 'manhwa-numbered-panels-v1', 'panels': manifest}, indent=2), encoding='utf-8')
                for source, expected, _ in sources:
                    stat = source.stat()
                    if (stat.st_size, stat.st_mtime_ns) != expected: raise ValueError('A source image changed before the copy finished. Retry.')
                if cancel.is_set(): raise InterruptedError('Numbered copy cancelled.')
                if output.exists(): raise ValueError('The output folder already exists. Retry to create a separate numbered copy.')
                stage.rename(output); created = False
                update(state='ready', folderPath=str(output), message='Numbered panel copies are ready. Original files and project references are unchanged.')
            except InterruptedError as error:
                update(state='cancelled', message=str(error))
            except Exception as error:
                update(state='error', message=str(error)[:1000])
            finally:
                if created:
                    # Delete only the uniquely created stage inside the selected parent.
                    if stage.resolve().parent == parent and stage.name == '.manhwa-copy-' + identifier and not stage.is_symlink() and not stage.is_junction():
                        try: shutil.rmtree(stage)
                        except OSError: update(message=self.snapshot()['message'] + ' The temporary folder could not be removed; review it in the chosen destination.')
        self.worker = threading.Thread(target=run, name='numbered-panel-copy', daemon=True)
        self.worker.start()
        return self.snapshot()
