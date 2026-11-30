from __future__ import annotations

import json
import errno
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from app.service.music_downloads import MusicDownloads, TERMINAL, MUSIC_COMMANDS
from app.service.music_library import MusicLibrary
from app.service.documents import ProjectReadError
from app.service.projects import ProjectSession
from app.service.protocol import handle_message

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'), 'FFmpeg required')
class MusicJobTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='manhwa-music-tests-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        source = self.root / 'source.wav'
        subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.1',
                        str(source)], check=True)
        fake = self.root / 'fake_worker.py'
        fake.write_text('''import json,sys,time,shutil,subprocess
from pathlib import Path
sys.path.insert(0, ROOT)
from app.music_sources import prepare_editor_audio
request=json.loads(sys.stdin.readline())
video=request['videoId']; stage=Path(request['directory'])
def emit(**data): print(json.dumps(data),flush=True)
emit(stage='downloading',downloadedBytes=100,totalBytes=100)
if video.startswith('unk'):
    emit(stage='downloading',downloadedBytes=100,totalBytes=None);time.sleep(.5)
if video.startswith('slow'):
    child=subprocess.Popen([sys.executable,'-c','import time; time.sleep(120)'])
    MARKER.write_text(str(child.pid))
    time.sleep(120)
if video.startswith('hang'): time.sleep(120)
if video.startswith('val'):
    emit(stage='validating');time.sleep(120)
if video.startswith('net'):
    marker=MARKER.with_name('network-attempts')
    attempt=int(marker.read_text())+1 if marker.exists() else 1
    marker.write_text(str(attempt))
    if attempt==1:
        emit(stage='error',code='NETWORK_ERROR');sys.exit(1)
if video.startswith('limit'):
    emit(stage='downloading',downloadedBytes=201*1024**2,totalBytes=None);time.sleep(120)
if video.startswith('bad'):
    emit(stage='error',code='VALIDATION_FAILED');sys.exit(1)
target=stage/'source.wav';shutil.copyfile(SOURCE,target)
emit(stage='validating')
evidence=prepare_editor_audio(target,stage,request['ffprobe'],request['ffmpeg'])
emit(stage='verified',evidence=evidence)
if video.startswith('fail'):sys.exit(1)
'''.replace('ROOT', repr(str(ROOT))).replace('SOURCE', repr(str(source)))
            .replace('MARKER', 'Path(' + repr(str(self.root / 'child-pid')) + ')'), encoding='utf-8')
        self.manager = MusicDownloads(self.root / 'library', worker_command=[sys.executable, '-u', str(fake)])
        self.addCleanup(self.manager.close)

    def wait(self, job, states=TERMINAL, timeout=10):
        until = time.monotonic() + timeout
        while time.monotonic() < until:
            value = self.manager.status(job['jobId'])
            if value['state'] in states:
                return value
            time.sleep(.02)
        self.fail(f'Music job did not reach {states}: {value}')

    def test_verified_publication_duplicate_and_offline_reopen(self):
        job = self.manager.start('good0000001')
        self.assertEqual(self.manager.start('good0000001')['jobId'], job['jobId'])
        ready = self.wait(job)
        self.assertEqual(ready['state'], 'ready', ready)
        asset = self.manager.library.inspect(ready['assetId'])
        self.assertTrue(Path(asset['path']).is_file())
        reused = self.manager.start('good0000001')
        self.assertTrue(reused['reused'])
        self.assertEqual(reused['assetId'], ready['assetId'])
        self.manager.close()
        reopened = MusicDownloads(self.root / 'library', worker_command=['unavailable-worker'])
        try:
            self.assertTrue(reopened.start('good0000001')['reused'])
            self.assertEqual(reopened.library.list()['total'], 1)
        finally:
            reopened.close()
        self.assertEqual(list(self.manager.library.staging.iterdir()), [])

    def test_progress_finished_or_verified_then_failed_exit_never_publishes(self):
        for video in ('bad00000001', 'fail0000001'):
            result = self.wait(self.manager.start(video))
            self.assertEqual(result['state'], 'error')
            self.assertFalse(result['assetId'])
        self.assertEqual(self.manager.library.list()['total'], 0)
        self.assertEqual(list(self.manager.library.staging.iterdir()), [])

    def test_cancel_active_kills_child_and_removes_partials(self):
        job = self.manager.start('slow0000001')
        marker = self.root / 'child-pid'
        until = time.monotonic() + 5
        while not marker.exists() and time.monotonic() < until:
            time.sleep(.02)
        self.assertTrue(marker.exists())
        pid = int(marker.read_text())
        self.manager.cancel(job['jobId'])
        result = self.wait(job)
        self.assertEqual(result['state'], 'cancelled')
        self.assertFalse(result['assetId'])
        self.assertEqual(list(self.manager.library.staging.iterdir()), [])
        if os.name == 'nt':
            output = subprocess.run(['tasklist', '/FI', f'PID eq {pid}', '/FO', 'CSV', '/NH'],
                                    capture_output=True, text=True, check=True).stdout
            self.assertNotIn(f'"{pid}"', output)

    def test_queue_bound_and_queued_cancel(self):
        job = self.manager.start('hang0000001')
        self.wait(job, {'resolving', 'downloading'})
        queued = [self.manager.start(f'que{i:08}') for i in range(10)]
        with self.assertRaises(ProjectReadError) as context:
            self.manager.start('extra000001')
        self.assertEqual(context.exception.code, 'QUEUE_FULL')
        cancelled = self.manager.cancel(queued[0]['jobId'])
        self.assertEqual(cancelled['state'], 'cancelled')
        self.manager.cancel(job['jobId'])

    def test_network_retry_and_explicit_retry(self):
        result = self.wait(self.manager.start('net00000001'))
        self.assertEqual(result['state'], 'ready', result)
        self.assertEqual(result['attempt'], 2)
        failed = self.wait(self.manager.start('bad00000001'))
        retry = self.manager.retry(failed['jobId'])
        self.assertNotEqual(retry['jobId'], failed['jobId'])
        self.assertEqual(self.wait(retry)['state'], 'error')

    def test_byte_limit_and_timeout_clean_stage(self):
        limited = self.wait(self.manager.start('limit000001'))
        self.assertEqual(limited['errorCode'], 'LIMIT_EXCEEDED')
        self.manager.timeout = .5
        timed = self.wait(self.manager.start('hang0000001'))
        self.assertEqual(timed['errorCode'], 'JOB_TIMEOUT')
        self.assertEqual(list(self.manager.library.staging.iterdir()), [])

    def test_full_library_does_not_publish(self):
        self.manager.library.budget = 1
        result = self.wait(self.manager.start('good0000001'))
        self.assertEqual(result['errorCode'], 'LIBRARY_FULL')
        self.assertEqual(self.manager.library.list()['total'], 0)

    def test_disk_full_has_actionable_error_and_no_asset(self):
        with patch.object(self.manager.library, 'publish', side_effect=OSError(errno.ENOSPC, 'disk full')):
            result = self.wait(self.manager.start('good0000001'))
        self.assertEqual(result['errorCode'], 'DISK_FULL')
        self.assertFalse(result['assetId'])
        self.assertEqual(self.manager.library.list()['total'], 0)

    def test_unknown_transfer_size_has_no_invented_percent(self):
        job = self.manager.start('unk00000001')
        transfer = self.wait(job, {'downloading'})
        self.assertIsNone(transfer['totalBytes'])
        self.assertIsNone(transfer['percent'])
        self.assertEqual(self.wait(job)['state'], 'ready')

    def test_corrupt_cached_media_is_not_reused_and_can_be_repaired(self):
        ready = self.wait(self.manager.start('good0000001'))
        asset = self.manager.library.inspect(ready['assetId'])
        Path(asset['path']).write_bytes(b'broken')
        self.assertIsNone(self.manager.library.find('good0000001'))
        repaired = self.wait(self.manager.start('good0000001'))
        self.assertEqual(repaired['state'], 'ready', repaired)
        self.assertEqual(repaired['assetId'], ready['assetId'])
        self.assertTrue(self.manager.library.inspect(ready['assetId']))

    def test_remove_is_scoped_and_source_untouched(self):
        ready = self.wait(self.manager.start('good0000001'))
        with self.assertRaises(ProjectReadError):
            self.manager.library.remove('../source.wav')
        self.manager.library.remove(ready['assetId'])
        self.assertTrue((self.root / 'source.wav').is_file())
        self.assertEqual(self.manager.library.list()['total'], 0)

    def test_two_recordings_with_identical_audio_share_storage_and_both_reuse(self):
        first = self.wait(self.manager.start('good0000001'))
        second = self.wait(self.manager.start('good0000002'))
        self.assertEqual(first['assetId'], second['assetId'])
        self.assertEqual(self.manager.library.list()['total'], 1)
        self.assertTrue(self.manager.start('good0000002')['reused'])

    def test_cancel_during_validation_never_publishes(self):
        job = self.manager.start('val00000001')
        self.wait(job, {'validating'})
        self.manager.cancel(job['jobId'])
        self.assertEqual(self.wait(job)['state'], 'cancelled')
        self.assertEqual(self.manager.library.list()['total'], 0)

    def test_close_cancels_active_and_queued_jobs(self):
        active = self.manager.start('hang0000001')
        self.wait(active, {'downloading'})
        queued = self.manager.start('good0000001')
        self.manager.close()
        self.assertFalse(self.manager.thread.is_alive())
        for job in (active, queued):
            self.assertEqual(self.manager.status(job['jobId'])['state'], 'cancelled')
        self.assertEqual(list(self.manager.library.staging.iterdir()), [])

    def test_orphan_recovery_preserves_active_and_unowned_folders(self):
        stage = self.manager.library.staging
        orphan = stage / ('job-' + 'a' * 32)
        active = stage / ('job-' + 'b' * 32)
        unowned = stage / 'unrelated'
        for directory in (orphan, active, unowned):
            directory.mkdir()
            (directory / 'partial').write_bytes(b'data')
        (orphan / 'owner.json').write_text(json.dumps({'servicePid': 2147483647}))
        (active / 'owner.json').write_text(json.dumps({'servicePid': os.getpid()}))
        self.assertEqual(self.manager.library.recover_orphans(), 1)
        self.assertFalse(orphan.exists())
        self.assertTrue(active.exists() and unowned.exists())

    def test_bad_manifest_cannot_redirect_asset_removal(self):
        ready = self.wait(self.manager.start('good0000001'))
        metadata = self.manager.library.assets / ready['assetId'] / 'asset.json'
        item = json.loads(metadata.read_text())
        item['filename'] = '../../../source.wav'
        metadata.write_text(json.dumps(item))
        with self.assertRaises(ProjectReadError):
            self.manager.library.remove(ready['assetId'])
        self.assertTrue((self.root / 'source.wav').exists())


class MusicProtocolTests(unittest.TestCase):
    def test_independent_of_project_revision_and_bounded_params(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {'MANHWA_MUSIC_DIR': folder}):
            session = ProjectSession()
            try:
                before = session.store.revision
                def request(command, params):
                    return handle_message(json.dumps({'version': 1, 'id': 'music', 'command': command, 'params': params}), session)
                result = request('music.library.list', {'offset': 0, 'limit': 40})
                self.assertTrue(result['ok'])
                self.assertEqual(result['result']['total'], 0)
                self.assertEqual(session.store.revision, before)
                self.assertEqual(request('music.library.list', {'offset': 0, 'limit': 999})['error']['code'], 'INVALID_PARAMS')
                self.assertEqual(request('music.download.start', {'url': 'https://example.com'})['error']['code'], 'INVALID_PARAMS')
                self.assertEqual(request('music.download.cancel', {'jobId': []})['error']['code'], 'JOB_NOT_FOUND')
                self.assertFalse(request('music.library.inspect', {'assetId': '../outside'})['ok'])
                handshake = request('service.handshake', {})
                self.assertTrue(set(MUSIC_COMMANDS).issubset(handshake['result']['capabilities']))
            finally:
                session.close()


if __name__ == '__main__':
    unittest.main()
