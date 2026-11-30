from __future__ import annotations

import json
import math
import os
import shutil
import struct
import tempfile
import threading
import time
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

from app.service.projects import ProjectSession, ProjectReadError
from app.service.protocol import handle_message
from app.voice import render_voice_preview


def tone(path: Path, seconds=4, frequency=440):
    rate = 16000
    with wave.open(str(path), 'wb') as writer:
        writer.setnchannels(1); writer.setsampwidth(2); writer.setframerate(rate)
        writer.writeframes(b''.join(struct.pack('<h', round(10000 * math.sin(2 * math.pi * frequency * n / rate))) for n in range(round(rate * seconds))))


class PlaybackServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='manhwa-playback-test-')
        self.root = Path(self.temp.name)
        self.cache = patch.dict(os.environ, {'MANHWA_CACHE_DIR': str(self.root / 'cache')})
        self.cache.start()
        self.session = ProjectSession()

    def tearDown(self):
        self.session.close()
        self.cache.stop()
        self.temp.cleanup()

    def project(self, **changes):
        data = {'name': 'Audio fixture', 'panels': [{'path': 'panel.png', 'start_time': .2, 'end_time': .7}], 'audio_path': 'source.wav'}
        data.update(changes)
        source = self.root / 'project.json'
        source.write_text(json.dumps(data), encoding='utf-8')
        self.project_bytes = source.read_bytes()
        return self.session.open(str(source))['projectId']

    def wait(self, project_id, job):
        until = time.monotonic() + 15
        while job['state'] == 'preparing':
            self.assertLess(time.monotonic(), until, 'Job did not complete')
            time.sleep(.02)
            job = self.session.playback_status(project_id, job['jobId'])
        return job

    @unittest.skipUnless(shutil.which('ffmpeg'), 'FFmpeg required')
    def test_cuts_speed_pitch_duration_frequency_and_cache_invalidation(self):
        # The high tone exists only inside the removed interval.
        source = self.root / 'source.wav'
        tone(source, 4)
        with wave.open(str(source), 'rb') as reader:
            data = bytearray(reader.readframes(reader.getnframes()))
        for n in range(16000, 32000):
            struct.pack_into('<h', data, n * 2, round(10000 * math.sin(2 * math.pi * 1200 * n / 16000)))
        with wave.open(str(source), 'wb') as writer:
            writer.setnchannels(1); writer.setsampwidth(2); writer.setframerate(16000); writer.writeframes(data)
        project_id = self.project(voice_speed=1.5, voice_pitch=12, audio_cuts=[[1, 1.7], [1.5, 2]])
        job = self.wait(project_id, self.session.prepare_playback(project_id))
        self.assertEqual(job['state'], 'ready', job['message'])
        self.assertEqual(job['cutCount'], 1)
        self.assertAlmostEqual(job['duration'], 2, delta=.08)
        with wave.open(job['audioPath'], 'rb') as reader:
            samples = struct.unpack('<' + 'h' * (reader.getnframes() * reader.getnchannels()), reader.readframes(reader.getnframes()))[::reader.getnchannels()]
            rate = reader.getframerate()
        for start in (.2, 1.2):
            chunk = samples[round(start * rate):round((start + .3) * rate)]
            frequency = sum(chunk[n - 1] <= 0 < chunk[n] for n in range(1, len(chunk))) / .3
            self.assertAlmostEqual(frequency, 880, delta=45)  # removed 1200 Hz must not remain
        cached_path = job['audioPath']; timestamp = Path(cached_path).stat().st_mtime_ns
        same = self.wait(project_id, self.session.prepare_playback(project_id))
        self.assertEqual(same['audioPath'], cached_path)
        self.assertEqual(Path(cached_path).stat().st_mtime_ns, timestamp)
        self.assertEqual((self.root / 'project.json').read_bytes(), self.project_bytes)
        self.assertEqual(self.session.timeline(project_id, 0)['timings'], [[0, .2, .7]])
        project_id = self.project(voice_speed=1, voice_pitch=0, audio_cuts=[])
        changed = self.wait(project_id, self.session.prepare_playback(project_id))
        self.assertNotEqual(changed['audioPath'], cached_path)
        self.assertAlmostEqual(changed['duration'], 4, delta=.04)
        tone(source, 3, 330)
        replacement = self.wait(project_id, self.session.prepare_playback(project_id))
        self.assertNotEqual(replacement['audioPath'], changed['audioPath'])

    def test_missing_no_audio_and_invalid_settings_are_actionable(self):
        project_id = self.project()
        job = self.wait(project_id, self.session.prepare_playback(project_id))
        self.assertEqual(job['state'], 'error'); self.assertIn('Restore', job['message'])
        project_id = self.project(audio_path='')
        with self.assertRaisesRegex(ProjectReadError, 'no saved narration'): self.session.prepare_playback(project_id)
        for values in [{'voice_speed': float('nan')}, {'voice_speed': 3}, {'voice_pitch': .5}, {'audio_cuts': [[2, 1]]}, {'audio_cuts': [[True, 2]]}]:
            with self.subTest(values=values):
                with self.assertRaises(ProjectReadError): self.project(**values)
                self.assertEqual(self.session.summary['projectId'], project_id)

    def test_project_switch_cancels_worker_and_rejects_stale_jobs(self):
        tone(self.root / 'source.wav', .1)
        started = threading.Event(); cancelled = threading.Event()
        def slow_render(*args, cancel=None, **kwargs):
            started.set()
            cancel.wait(3)
            cancelled.set()
            raise RuntimeError('Cancelled')
        with patch('app.service.playback.render_voice_preview', side_effect=slow_render):
            project_id = self.project()
            job = self.session.prepare_playback(project_id)
            self.assertTrue(started.wait(1))
            response = handle_message(json.dumps({'version': 1, 'id': 'status', 'command': 'service.status', 'params': {}}), self.session)
            self.assertTrue(response['ok'])
            self.project(audio_path='')
            self.assertTrue(cancelled.is_set())
            with self.assertRaisesRegex(ProjectReadError, 'project changed'): self.session.playback_status(project_id, job['jobId'])

    @unittest.skipUnless(shutil.which('ffmpeg'), 'FFmpeg required')
    def test_slow_voice_and_negative_pitch_and_legacy_defaults(self):
        tone(self.root / 'source.wav', 1)
        project_id = self.project(voice_speed=.5, voice_pitch=-12)
        job = self.wait(project_id, self.session.prepare_playback(project_id))
        self.assertEqual(job['state'], 'ready', job['message'])
        self.assertAlmostEqual(job['duration'], 2, delta=.09)
        with wave.open(job['audioPath'], 'rb') as reader:
            frames = reader.readframes(reader.getnframes())
            values = struct.unpack('<' + 'h' * (len(frames) // 2), frames)[::reader.getnchannels()]
        frequency = sum(values[n - 1] <= 0 < values[n] for n in range(1, len(values))) / job['duration']
        self.assertAlmostEqual(frequency, 220, delta=25)
        project_id = self.project()
        legacy = self.wait(project_id, self.session.prepare_playback(project_id))
        self.assertEqual((legacy['speed'], legacy['pitch']), (1, 0))
        self.assertAlmostEqual(legacy['duration'], 1, delta=.03)

    @unittest.skipUnless(shutil.which('ffmpeg'), 'FFmpeg required')
    def test_ffmpeg_cancellation_reaps_child_and_removes_partial_audio(self):
        tone(self.root / 'source.wav', .1)
        event = threading.Event(); event.set()
        output = self.root / 'partial.wav'
        with self.assertRaisesRegex(RuntimeError, 'cancelled'):
            render_voice_preview(str(self.root / 'source.wav'), str(output), 1, 0, cancel=event)
        self.assertFalse(output.exists())

    def test_timeline_pages_and_command_validation(self):
        project_id = self.project(panels=[{'path': 'p.png', 'start_time': n / 2, 'end_time': (n + 1) / 2} for n in range(1200)])
        result = self.session.timeline(project_id, 1000)
        self.assertEqual(len(result['timings']), 200)
        self.assertEqual(result['timings'][0], [1000, 500, 500.5])
        for command, params in [('project.timeline', {'projectId': project_id, 'offset': True}),
                                ('playback.status', {'projectId': project_id, 'jobId': 1}),
                                ('playback.prepare', {'projectId': project_id, 'path': 'private.wav'})]:
            response = handle_message(json.dumps({'version': 1, 'id': 'bad', 'command': command, 'params': params}), self.session)
            self.assertFalse(response['ok'])


if __name__ == '__main__':
    unittest.main()
