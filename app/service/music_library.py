"""Verified, bounded music assets. Publication is atomic and independent of projects."""
from __future__ import annotations

import contextlib
import hashlib
import json
import os
import re
import shutil
import threading
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from .documents import ProjectReadError

ASSET_ID = re.compile(r'[a-f0-9]{64}')
MAX_ASSET_BYTES = 200 * 1024**2
LIBRARY_BUDGET = 2 * 1024**3


def default_library_root():
    if os.environ.get('MANHWA_MUSIC_DIR'):
        return Path(os.environ['MANHWA_MUSIC_DIR'])
    if os.environ.get('MANHWA_CACHE_DIR'):
        return Path(os.environ['MANHWA_CACHE_DIR']).parent / 'music-library'
    return Path(os.environ.get('APPDATA', str(Path.home() / '.config'))) / 'manhwa-studio' / 'music-library'


def file_hash(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024**2), b''):
            digest.update(block)
    return digest.hexdigest()


class MusicLibrary:
    def __init__(self, root=None, budget=LIBRARY_BUDGET):
        self.root = Path(root if root is not None else default_library_root()).resolve()
        self.assets = self.root / 'assets'
        self.sources = self.root / 'sources'
        self.staging = self.root / 'staging'
        self.budget = budget
        self.lock = threading.RLock()
        self.assets.mkdir(parents=True, exist_ok=True)
        self.staging.mkdir(exist_ok=True)
        self.sources.mkdir(exist_ok=True)
        if any(folder.resolve().parent != self.root for folder in (self.assets, self.sources, self.staging)):
            raise ProjectReadError('INVALID_LIBRARY', 'Music library folders must stay inside the library root.')

    @contextlib.contextmanager
    def writer(self):
        """Also excludes another service process publishing into the same library."""
        with self.lock, (self.root / '.writer.lock').open('a+b') as stream:
            stream.seek(0)
            if not stream.read(1):
                stream.write(b'0'); stream.flush()
            stream.seek(0)
            try:
                if os.name == 'nt':
                    import msvcrt
                    msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
                else:
                    import fcntl
                    fcntl.flock(stream.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError:
                raise ProjectReadError('LIBRARY_BUSY', 'Another music library operation is running. Retry shortly.') from None
            try:
                yield
            finally:
                stream.seek(0)
                if os.name == 'nt':
                    msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
                else:
                    fcntl.flock(stream.fileno(), fcntl.LOCK_UN)

    def _asset(self, asset_id):
        if not isinstance(asset_id, str) or not ASSET_ID.fullmatch(asset_id):
            raise ProjectReadError('INVALID_PARAMS', 'Choose a valid music asset.')
        directory = self.assets / asset_id
        # Resolving catches symlink/junction paths outside our own directory.
        if directory.resolve().parent != self.assets.resolve():
            raise ProjectReadError('INVALID_PARAMS', 'Music asset is outside this library.')
        try:
            item = json.loads((directory / 'asset.json').read_text(encoding='utf-8'))
            if item['assetId'] != asset_id or item['sha256'] != asset_id or item['filename'] not in ('audio.ogg', 'audio.m4a', 'audio.wav', 'audio.mp3', 'audio.flac'):
                raise ValueError()
            path = directory / item['filename']
            if path.resolve().parent != directory.resolve():
                raise ValueError()
            if not isinstance(item['videoId'], str) or not re.fullmatch(r'[A-Za-z0-9_-]{11}', item['videoId']):
                raise ValueError()
            if type(item['bytes']) is not int or not 0 < item['bytes'] <= MAX_ASSET_BYTES:
                raise ValueError()
            if type(item['durationSeconds']) not in (int, float) or not 0 < item['durationSeconds'] <= 1200:
                raise ValueError()
            return item, path
        except (OSError, ValueError, KeyError, TypeError):
            raise ProjectReadError('ASSET_MISSING', 'Music asset is missing or damaged. Download it again.') from None

    def inspect(self, asset_id):
        with self.lock:
            item, path = self._asset(asset_id)
            if not path.is_file() or path.stat().st_size != item['bytes'] or file_hash(path) != item['sha256']:
                raise ProjectReadError('ASSET_MISSING', 'Music changed or is missing. Download it again.')
            return {**item, 'path': str(path), 'kind': 'music-asset'}

    def list(self, offset=0, limit=40):
        if type(offset) is not int or offset < 0 or type(limit) is not int or not 1 <= limit <= 40:
            raise ProjectReadError('INVALID_PARAMS', 'Choose a music library page of at most 40 assets.')
        with self.lock:
            rows = []
            for directory in sorted(self.assets.iterdir()):
                if not ASSET_ID.fullmatch(directory.name):
                    continue
                try:
                    item, path = self._asset(directory.name)
                    rows.append({**item, 'missing': not path.is_file() or path.stat().st_size != item['bytes']})
                except ProjectReadError:
                    continue
            result = {'kind': 'music-library-page', 'offset': offset, 'total': len(rows),
                      'budgetBytes': self.budget, 'usedBytes': self.used_bytes(), 'items': []}
            for row in rows[offset:offset + limit]:
                result['items'].append(row)
                if len(json.dumps(result, ensure_ascii=True).encode('utf-8')) > 58000:
                    result['items'].pop(); break
            return result

    def used_bytes(self):
        return sum(p.stat().st_size for folder in (self.assets, self.sources)
                   for p in folder.rglob('*') if p.is_file())

    def find(self, video_id):
        with self.lock:
            if not isinstance(video_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{11}', video_id):
                raise ProjectReadError('INVALID_PARAMS', 'Choose a YouTube recording ID.')
            reference = self.sources / (video_id + '.json')
            try:
                return self.inspect(json.loads(reference.read_text(encoding='utf-8'))['assetId'])
            except (OSError, ValueError, KeyError, TypeError):
                pass
            for directory in sorted(self.assets.iterdir()):
                if not ASSET_ID.fullmatch(directory.name):
                    continue
                try:
                    item, _ = self._asset(directory.name)
                    if item['videoId'] == video_id:
                        return self.inspect(item['assetId'])
                except ProjectReadError:
                    continue
        return None

    def _reference(self, video_id, asset_id):
        if not re.fullmatch(r'[A-Za-z0-9_-]{11}', video_id):
            raise ProjectReadError('INVALID_PARAMS', 'Choose a YouTube recording ID.')
        destination = self.sources / (video_id + '.json')
        if not destination.exists() and self.used_bytes() + 128 > self.budget:
            raise ProjectReadError('LIBRARY_FULL', 'Music library is full. Remove unused assets before retrying.')
        temporary = self.sources / (uuid4().hex + '.tmp')
        try:
            temporary.write_text(json.dumps({'assetId': asset_id}), encoding='utf-8')
            temporary.replace(destination)
        finally:
            temporary.unlink(missing_ok=True)

    def publish(self, video_id, source, evidence):
        """Only the verified worker output is accepted, after worker exit success."""
        source = Path(source).resolve()
        if self.staging not in source.parents or not source.is_file():
            raise ProjectReadError('INVALID_ASSET', 'Verified music must come from this library staging area.')
        if not evidence.get('fullDecodePassed') or not evidence.get('editorImportAccepted'):
            raise ProjectReadError('INVALID_ASSET', 'Music must pass decoding and editor validation before publication.')
        digest = file_hash(source)
        if digest != evidence.get('sha256') or source.stat().st_size != evidence.get('bytes'):
            raise ProjectReadError('INVALID_ASSET', 'Music changed after validation. Retry the download.')
        with self.writer():
            destination = self.assets / digest
            if destination.exists():
                try:
                    asset = self.inspect(digest)
                except ProjectReadError:
                    if destination.resolve().parent != self.assets.resolve():
                        raise
                    damaged = self.staging / ('damaged-' + uuid4().hex)
                    destination.rename(damaged)
                    self.cleanup(damaged)
                else:
                    self._reference(video_id, digest)
                    return asset
            suffix = source.suffix.lower()
            if suffix not in ('.ogg', '.m4a', '.wav', '.mp3', '.flac'):
                raise ProjectReadError('INVALID_ASSET', 'Music is not in an editor-supported format.')
            item = {'assetId': digest, 'sha256': digest, 'videoId': video_id,
                    'filename': 'audio' + suffix, 'bytes': evidence['bytes'],
                    'durationSeconds': evidence['durationSeconds'], 'codec': evidence['codec'],
                    'sampleRate': evidence['sampleRate'], 'channels': evidence['channels'],
                    'title': str(evidence.get('title','Music'))[:300],
                    'createdAtUtc': datetime.now(timezone.utc).isoformat(),
                    'fullDecodePassed': True, 'pinned': False}
            metadata = json.dumps(item, allow_nan=False)
            if self.used_bytes() + item['bytes'] + len(metadata.encode()) + 128 > self.budget:
                raise ProjectReadError('LIBRARY_FULL', 'Music library is full. Remove unused assets before retrying.')
            pending = self.staging / ('publish-' + uuid4().hex)
            pending.mkdir()
            try:
                shutil.copyfile(source, pending / item['filename'])
                if file_hash(pending / item['filename']) != digest:
                    raise ProjectReadError('INVALID_ASSET', 'Music copy failed verification.')
                (pending / 'asset.json').write_text(metadata, encoding='utf-8')
                pending.rename(destination)
            finally:
                if pending.exists():
                    self.cleanup(pending)
            self._reference(video_id, digest)
            return {**item, 'path': str(destination / item['filename']), 'kind': 'music-asset'}

    def recover_orphans(self):
        """Reclaim only owned staging jobs whose service and worker have both exited."""
        recovered = 0
        with self.writer():
            for directory in self.staging.iterdir():
                if not re.fullmatch(r'job-[a-f0-9]{32}', directory.name) or directory.resolve().parent != self.staging.resolve():
                    continue
                try:
                    owner = json.loads((directory / 'owner.json').read_text(encoding='utf-8'))
                    pids = [owner['servicePid'], owner.get('workerPid', owner['servicePid'])]
                    if all(type(pid) is int and pid > 0 and not process_alive(pid) for pid in pids):
                        self.cleanup(directory)
                        recovered += 1
                except (OSError, ValueError, KeyError, TypeError):
                    continue
        return recovered

    def cleanup(self, directory):
        directory = Path(directory)
        resolved = directory.resolve()
        if resolved.parent != self.staging.resolve() or resolved == self.staging.resolve():
            raise ProjectReadError('INVALID_PARAMS', 'Only an individual staging job may be cleaned.')
        if directory.exists():
            shutil.rmtree(directory)

    def remove(self, asset_id):
        with self.writer():
            item, _ = self._asset(asset_id)
            if item.get('pinned'):
                raise ProjectReadError('ASSET_PINNED', 'Unpin this music before removing it.')
            directory = self.assets / asset_id
            # Atomic removal from listing; recursive cleanup stays within staging.
            trash = self.staging / ('remove-' + uuid4().hex)
            directory.rename(trash)
            self.cleanup(trash)
            for reference in self.sources.glob('*.json'):
                try:
                    if json.loads(reference.read_text(encoding='utf-8')).get('assetId') == asset_id:
                        reference.unlink()
                except (OSError, ValueError):
                    continue
            return {'kind': 'music-removed', 'assetId': asset_id}


def process_alive(pid):
    if os.name == 'nt':
        import ctypes
        from ctypes import wintypes
        kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        kernel.OpenProcess.restype = wintypes.HANDLE
        kernel.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        handle = kernel.OpenProcess(0x100000, False, pid)
        if not handle:
            return ctypes.get_last_error() != 87  # Access denied is not proof of exit.
        try:
            return kernel.WaitForSingleObject(handle, 0) != 0
        finally:
            kernel.CloseHandle(handle)
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
