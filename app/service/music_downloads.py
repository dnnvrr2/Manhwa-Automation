"""One active download, bounded queue, cancellable subprocesses and atomic library commits."""
from __future__ import annotations

import copy
import errno
import json
import os
import queue
import shutil
import signal
import subprocess
import sys
import threading
import time
from collections import deque
from pathlib import Path
from uuid import uuid4

from app.music_sources import youtube_video_id
from .documents import ProjectReadError
from .music_library import MusicLibrary, MAX_ASSET_BYTES

TERMINAL = {'ready', 'error', 'cancelled'}
MUSIC_COMMANDS = ('music.download.start', 'music.download.status', 'music.download.cancel',
                  'music.download.retry', 'music.library.list', 'music.library.inspect', 'music.library.remove',
                  'music.catalog.search', 'music.catalog.playlists', 'music.catalog.playlist')
MESSAGES = {'NETWORK_ERROR': 'Network request failed. Retry when the connection is available.',
            'DISK_FULL': 'Storage is full. Free disk space and retry the music download.',
            'STORAGE_UNAVAILABLE': 'Music storage is unavailable. Check folder permissions and retry.',
            'LIBRARY_FULL': 'Music library reached its storage budget. Remove unused music and retry.',
            'LIBRARY_BUSY': 'Another music library operation is running. Retry shortly.',
            'SOURCE_UNAVAILABLE': 'This recording is unavailable. Choose another recording or import a local file.',
            'DEPENDENCY_MISSING': 'Music downloader runtime is missing. Rebuild or reinstall the complete Manhwa Studio package.',
            'LIMIT_EXCEEDED': 'Choose audio under 20 minutes and 200 MiB.',
            'VALIDATION_FAILED': 'The download did not pass audio verification. Retry or choose another recording.',
            'WORKER_FAILED': 'Music worker stopped unexpectedly. Retry the recording.',
            'JOB_TIMEOUT': 'Music preparation timed out. Retry when the connection is available.'}


class DownloadFailure(Exception):
    def __init__(self, code):
        self.code = code


def terminate_tree(process):
    if process.poll() is not None:
        return
    if os.name == 'nt':
        subprocess.run(['taskkill', '/PID', str(process.pid), '/T', '/F'],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                       creationflags=subprocess.CREATE_NO_WINDOW, timeout=10)
    else:
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill(); process.wait(timeout=5)


class MusicDownloads:
    def __init__(self, root=None, *, worker_command=None, timeout=240, max_attempts=2, library_budget=None):
        self.library = MusicLibrary(root, **({'budget': library_budget} if library_budget is not None else {}))
        self.recovered_staging_jobs = self.library.recover_orphans()
        self.worker_command = worker_command
        self.timeout = timeout
        self.max_attempts = max_attempts
        self.lock = threading.RLock()
        self.condition = threading.Condition(self.lock)
        self.jobs = {}
        self.pending = deque()
        self.stopping = False
        self.thread = threading.Thread(target=self._run, name='music-download-queue', daemon=True)
        self.thread.start()

    def start(self, value):
        if not isinstance(value, str) or len(value) > 2048:
            raise ProjectReadError('INVALID_PARAMS', 'Choose one YouTube recording URL or ID.')
        try:
            video = youtube_video_id(value)
        except ValueError as error:
            raise ProjectReadError('INVALID_PARAMS', str(error)) from None
        with self.condition:
            if self.stopping:
                raise ProjectReadError('SERVICE_CLOSED', 'Music service is shutting down.')
            for job in self.jobs.values():
                if job['videoId'] == video and job['state'] not in TERMINAL:
                    return self._snapshot(job)
            if len(self.pending) >= 10:
                raise ProjectReadError('QUEUE_FULL', 'Ten music downloads are already waiting. Cancel one or try later.')
            # Bounded in-memory status history; the library persists ready assets.
            for key in list(self.jobs):
                if len(self.jobs) < 100:
                    break
                if self.jobs[key]['state'] in TERMINAL:
                    del self.jobs[key]
            asset = self.library.find(video)
            job = {'kind': 'music-download-job', 'jobId': uuid4().hex, 'videoId': video,
                   'state': 'ready' if asset else 'queued', 'downloadedBytes': 0, 'totalBytes': None,
                   'percent': None, 'attempt': 0, 'assetId': asset['assetId'] if asset else '',
                   'reused': bool(asset), 'errorCode': '', 'message': 'Music ready.' if asset else 'Waiting to download.',
                   '_cancel': threading.Event()}
            self.jobs[job['jobId']] = job
            if not asset:
                self.pending.append(job['jobId'])
                self.condition.notify()
            return self._snapshot(job)

    @staticmethod
    def _snapshot(job):
        return copy.deepcopy({k: v for k, v in job.items() if not k.startswith('_')})

    def _get(self, job_id):
        if not isinstance(job_id, str) or job_id not in self.jobs:
            raise ProjectReadError('JOB_NOT_FOUND', 'This music job is no longer available. Start the recording again.')
        return self.jobs[job_id]

    def status(self, job_id):
        with self.lock:
            return self._snapshot(self._get(job_id))

    def cancel(self, job_id):
        with self.condition:
            job = self._get(job_id)
            if job['state'] not in TERMINAL:
                job['_cancel'].set()
                if job_id in self.pending:
                    self.pending.remove(job_id)
                    job.update(state='cancelled', message='Music download cancelled.')
                else:
                    job.update(state='cancelling', message='Cancelling music preparation.')
                self.condition.notify_all()
            return self._snapshot(job)

    def retry(self, job_id):
        with self.lock:
            job = self._get(job_id)
            if job['state'] not in ('error', 'cancelled'):
                raise ProjectReadError('INVALID_PARAMS', 'Retry a failed or cancelled download.')
            video = job['videoId']
        return self.start(video)

    def close(self):
        with self.condition:
            self.stopping = True
            for job in self.jobs.values():
                if job['state'] not in TERMINAL:
                    job['_cancel'].set()
                    if job['jobId'] in self.pending:
                        job.update(state='cancelled', message='Music service closed.')
            self.pending.clear()
            self.condition.notify_all()
        self.thread.join(timeout=15)

    def _run(self):
        while True:
            with self.condition:
                self.condition.wait_for(lambda: self.stopping or self.pending)
                if self.stopping:
                    return
                job = self.jobs[self.pending.popleft()]
                job.update(state='resolving', message='Resolving recording.')
            for attempt in range(1, self.max_attempts + 1):
                stage = self.library.staging / ('job-' + uuid4().hex)
                code = None
                try:
                    stage.mkdir()
                    (stage / 'owner.json').write_text(json.dumps({'servicePid': os.getpid()}), encoding='utf-8')
                    with self.lock:
                        job.update(attempt=attempt, downloadedBytes=0, totalBytes=None, percent=None)
                    evidence = self._worker(job, stage)
                    with self.lock:
                        if job['_cancel'].is_set():
                            raise DownloadFailure('CANCELLED')
                        asset = self.library.publish(job['videoId'], evidence['path'], evidence)
                        job.update(state='ready', message='Music verified and ready.', assetId=asset['assetId'],
                                   percent=100, errorCode='')
                    break
                except DownloadFailure as error:
                    code = error.code
                except ProjectReadError as error:
                    code = error.code
                except OSError as error:
                    code = 'DISK_FULL' if error.errno == errno.ENOSPC else 'STORAGE_UNAVAILABLE'
                except Exception:
                    code = 'WORKER_FAILED'
                finally:
                    try:
                        self.library.cleanup(stage)
                    except (OSError, ProjectReadError):
                        with self.lock:
                            job['cleanupPending'] = True
                if job['_cancel'].is_set() or code == 'CANCELLED':
                    with self.lock:
                        job.update(state='cancelled', message='Music download cancelled.', assetId='', percent=None)
                    break
                if code == 'NETWORK_ERROR' and attempt < self.max_attempts:
                    with self.lock:
                        job.update(state='retrying', message='Connection failed. Retrying shortly.')
                    if not job['_cancel'].wait(attempt):
                        continue
                    with self.lock:
                        job.update(state='cancelled', message='Music download cancelled.')
                    break
                with self.lock:
                    job.update(state='error', errorCode=code, percent=None,
                               message=MESSAGES.get(code, 'Music could not be saved. Check library storage and retry.'))
                break

    def _worker(self, job, stage):
        if job['_cancel'].is_set():
            raise DownloadFailure('CANCELLED')
        frozen = getattr(sys, 'frozen', False)
        bundle = Path(sys.executable).parent.parent if frozen else Path(__file__).resolve().parents[2]
        downloader = bundle / 'music-downloader' / 'worker.cjs' if frozen else bundle / 'engine' / 'music-downloader' / 'worker.cjs'
        tools = {name: os.environ.get('MANHWA_' + name.upper()) or shutil.which(name)
                 for name in ('ffmpeg', 'ffprobe', 'node')}
        if frozen: tools['node'] = str(bundle/'tools'/'node.exe')
        tools['downloader'] = str(downloader)
        tools['resolver'] = str(bundle/'youtube-resolver'/'ManhwaYoutube.exe' if frozen else bundle/'engine'/'youtube-resolver'/'runtime'/'ManhwaYoutube.exe')
        if self.worker_command is None and (not all(tools.values()) or not downloader.is_file() or not Path(tools['resolver']).is_file()):
            raise DownloadFailure('DEPENDENCY_MISSING')
        command = self.worker_command if self.worker_command is not None else ([sys.executable,'--music-download-worker'] if frozen else [sys.executable, '-u', '-m', 'app.music_worker'])
        process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, cwd=str(Path(__file__).resolve().parents[2]),
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0), start_new_session=os.name != 'nt')
        messages = queue.Queue(maxsize=128)
        stop_reader = threading.Event()

        def send(line):
            while not stop_reader.is_set():
                try:
                    messages.put(line, timeout=.1)
                    return
                except queue.Full:
                    continue

        def read():
            try:
                while line := process.stdout.readline(65537):
                    send(line)
                    if len(line) > 65536:
                        return
            finally:
                send(None)

        reader = threading.Thread(target=read, name='music-worker-output', daemon=True)
        reader.start()
        started = time.monotonic()
        evidence, error_code, eof = None, None, False
        try:
            (stage / 'owner.json').write_text(json.dumps({'servicePid': os.getpid(), 'workerPid': process.pid}), encoding='utf-8')
            process.stdin.write(json.dumps({'videoId': job['videoId'], 'directory': str(stage), **tools}).encode() + b'\n')
            process.stdin.flush(); process.stdin.close()
            while True:
                if job['_cancel'].is_set():
                    raise DownloadFailure('CANCELLED')
                if time.monotonic() - started > self.timeout:
                    raise DownloadFailure('JOB_TIMEOUT')
                # Additional on-disk enforcement while hooks cannot run (e.g. postprocessing).
                files = [p for p in stage.iterdir() if p.is_file()]
                if any(p.stat().st_size > MAX_ASSET_BYTES for p in files):
                    raise DownloadFailure('LIMIT_EXCEEDED')
                try:
                    line = messages.get(timeout=.1)
                except queue.Empty:
                    if process.poll() is not None and eof:
                        break
                    continue
                if line is None:
                    eof = True
                    if process.poll() is not None:
                        break
                    continue
                if len(line) > 65536:
                    raise DownloadFailure('WORKER_FAILED')
                event = json.loads(line)
                state = event.get('stage')
                if state == 'error':
                    error_code = event.get('code') if event.get('code') in MESSAGES else 'WORKER_FAILED'
                elif state == 'verified':
                    evidence = event['evidence']
                elif state in ('resolving', 'downloading', 'validating'):
                    with self.lock:
                        if job['_cancel'].is_set():
                            continue
                        job.update(state=state, message={'resolving': 'Resolving recording.',
                            'downloading': 'Downloading music.', 'validating': 'Checking audio.'}[state])
                        if state == 'downloading':
                            count, total = event.get('downloadedBytes', 0), event.get('totalBytes')
                            if type(count) is not int or not 0 <= count <= MAX_ASSET_BYTES:
                                raise DownloadFailure('LIMIT_EXCEEDED')
                            total = total if type(total) is int and 0 < total <= MAX_ASSET_BYTES else None
                            job.update(downloadedBytes=count, totalBytes=total,
                                       percent=min(99, round(count * 100 / total, 1)) if total else None)
            if process.wait(timeout=5) != 0 or not evidence or error_code:
                raise DownloadFailure(error_code or 'WORKER_FAILED')
            return evidence
        finally:
            stop_reader.set()
            terminate_tree(process)
            reader.join(timeout=2)
            process.stdout.close()

    def command(self, command, params):
        if command == 'music.catalog.search' and set(params) == {'query', 'apiKey'}:
            from .music_catalog import search_videos
            return search_videos(params['query'], params['apiKey'])
        if command == 'music.catalog.search' and set(params) == {'query', 'apiKey', 'channelOnly'}:
            from .music_catalog import search_videos
            return search_videos(params['query'], params['apiKey'], params['channelOnly'])
        if command == 'music.catalog.playlists' and set(params) == {'apiKey'}:
            from .music_catalog import channel_playlists
            return channel_playlists(params['apiKey'])
        if command == 'music.catalog.playlist' and set(params) == {'apiKey', 'playlistId'}:
            from .music_catalog import playlist_items
            return playlist_items(params['playlistId'], params['apiKey'])
        if command == 'music.download.start' and set(params) == {'url'}:
            return self.start(params['url'])
        if command in ('music.download.status', 'music.download.cancel', 'music.download.retry') and set(params) == {'jobId'}:
            return {'music.download.status': self.status, 'music.download.cancel': self.cancel,
                    'music.download.retry': self.retry}[command](params['jobId'])
        if command == 'music.library.list' and set(params) == {'offset', 'limit'}:
            return self.library.list(params['offset'], params['limit'])
        if command in ('music.library.inspect', 'music.library.remove') and set(params) == {'assetId'}:
            return (self.library.inspect if command.endswith('inspect') else self.library.remove)(params['assetId'])
        raise ProjectReadError('INVALID_PARAMS', 'Choose a music download or library action with the expected parameters.')
