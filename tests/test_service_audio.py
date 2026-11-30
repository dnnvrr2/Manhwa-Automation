import copy
import json
import math
import os
import struct
import tempfile
import threading
import time
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

from app.models import Project
from app.voice import cut_time, render_voice_preview, mixed_voice_filter
from app.service.projects import ProjectSession, ProjectReadError
from app.service.protocol import handle_message
from app.service.story import rebuild


def audio_file(path, levels=(1000, 2000, 3000, 4000), music=False):
    with wave.open(str(path), 'wb') as stream:
        stream.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
        if music:
            stream.writeframes(b''.join(struct.pack('<h', round(levels[0] * math.sin(2 * math.pi * 220 * i / 16000))) for i in range(8000)))
        else:
            stream.writeframes(b''.join(struct.pack('<h', level) * 16000 for level in levels))


class AudioEditingTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='manhwa-audio-test-')
        self.root = Path(self.temp.name)
        self.cache = patch.dict(os.environ, {'MANHWA_CACHE_DIR': str(self.root / 'cache')}); self.cache.start()
        self.voice, self.music = self.root / 'voice.wav', self.root / 'music.wav'
        audio_file(self.voice); audio_file(self.music, (4000,), music=True)
        self.source_bytes = self.voice.read_bytes(); self.music_bytes = self.music.read_bytes()
        self.data = {'name': 'Audio', 'panels': [{'id': 'one', 'path': '1.png', 'future': True}, {'id': 'two', 'path': '2.png'}],
                     'script_text': 'one two\nthree four', 'voice_speed': 1, 'voice_pitch': 0, 'audio_path': 'voice.wav',
                     'source_words': [{'text': word, 'start': index, 'end': index + 1, 'confidence': .9} for index, word in enumerate(('one', 'two', 'three', 'four'))],
                     'future': {'keep': True}, 'caption_settings': {'all_caps': False}}
        rebuild(self.data)
        self.path = self.root / 'project.json'; self.path.write_text(json.dumps(self.data), encoding='utf-8')
        self.session = ProjectSession(); self.id = self.session.open(str(self.path))['projectId']

    def tearDown(self):
        self.session.close(); self.cache.stop(); self.temp.cleanup()

    def command(self, command, changes):
        return self.session.command(self.id, self.session.store.revision, command, changes)

    def settings(self, speed=1, pitch=0, volume=.16, enabled=False):
        return self.command('audio.settings', {'speed': speed, 'pitch': pitch, 'volume': volume, 'enabled': enabled})

    def page(self, offset=0):
        return self.session.audio_action(self.id, self.session.store.revision, 'read', {'offset': offset})

    def prepared(self):
        job = self.session.prepare_playback(self.id)
        deadline = time.monotonic() + 10
        while job['state'] == 'preparing':
            self.assertLess(time.monotonic(), deadline); time.sleep(.025)
            job = self.session.playback_status(self.id, job['jobId'])
        return job

    def test_cuts_preserve_original_coordinates_script_metadata_and_history(self):
        before = copy.deepcopy(self.session.store.data)
        self.command('transcript.cut', {'first': 1, 'last': 2})
        data = self.session.store.data
        self.assertEqual(data['script_text'], 'one\nthree four')
        self.assertEqual(data['audio_cuts'], [[1, 2]])
        self.assertEqual([w['start'] for w in data['source_words']], [0, 2, 3])
        self.assertEqual([w['start'] for w in data['words']], [0, 1, 2])
        self.assertTrue(all(w['confidence'] == .9 for w in data['source_words']))
        self.assertEqual([[p['start_time'], p['end_time']] for p in data['panels']], [[0, 1], [1, 3]])
        self.assertEqual([(c['start'], c['end']) for c in data['captions']], [(0, 1), (1, 3)])
        self.assertTrue(data['panels'][0]['future'])
        self.assertEqual([w['panelIndex'] for w in self.page()['words']], [0, 1, 1])
        self.command('transcript.cut', {'first': 1, 'last': 2})
        self.assertEqual(self.session.store.data['audio_cuts'], [[1, 3]])
        self.assertEqual(self.session.store.data['script_text'], 'one\nfour')
        self.assertEqual(self.session.store.data['source_words'][1]['start'], 3)
        self.session.history(self.id, 2, 'undo'); self.session.history(self.id, 3, 'undo')
        self.assertEqual(self.session.store.data, before)
        self.session.history(self.id, 4, 'redo')
        self.assertEqual(self.session.store.data['audio_cuts'], [[1, 2]])
        self.assertEqual(self.voice.read_bytes(), self.source_bytes)

    def test_all_words_cut_never_restore_and_undo_recovers_audio(self):
        self.command('transcript.cut', {'first': 0, 'last': 4})
        for key in ('source_words', 'words', 'captions', 'segments'): self.assertEqual(self.session.store.data[key], [])
        self.assertEqual(self.page()['total'], 0)
        job = self.prepared(); self.assertEqual(job['state'], 'error'); self.assertIn('Undo', job['message'])
        self.session.history(self.id, 1, 'undo')
        self.assertEqual(self.page()['total'], 4)
        self.assertEqual(self.prepared()['state'], 'ready')

    def test_speed_pitch_and_music_settings_are_grouped_and_noops_keep_job(self):
        job = self.prepared()
        self.settings()
        self.assertEqual(self.session.store.revision, 0)
        self.assertEqual(self.session.playback.snapshot()['jobId'], job['jobId'])
        self.settings(speed=2, pitch=3)
        data = self.session.store.data
        self.assertEqual([w['end'] for w in data['words']], [.5, 1, 1.5, 2])
        self.assertEqual(data['source_words'][-1]['end'], 4)
        self.assertEqual(data['panels'][-1]['end_time'], 2)
        self.assertEqual(data['captions'][-1]['end'], 2)
        self.assertEqual(self.session.store.status()['undoLabel'], 'Change voice settings')
        ready = self.prepared(); self.assertEqual(ready['state'], 'ready')
        self.assertAlmostEqual(ready['duration'], 2, delta=.05)
        self.session.history(self.id, 1, 'undo'); self.assertEqual(self.session.audio['speed'], 1)

    def test_pitch_only_keeps_manual_panel_timing(self):
        self.command('panel.duration', {'indices': [0], 'seconds': 1.5})
        times = [(p['start_time'], p['end_time']) for p in self.session.store.data['panels']]
        self.settings(pitch=-3)
        self.assertEqual([(p['start_time'], p['end_time']) for p in self.session.store.data['panels']], times)

    def test_cut_then_speed_save_as_reopen_and_undo_rebase(self):
        self.command('music.import', {'path': str(self.music)})
        self.command('transcript.cut', {'first': 1, 'last': 2}); self.settings(speed=2, enabled=True, volume=.25)
        target = self.root / 'nested' / 'saved.json'
        self.session.save(self.id, 3, str(target))
        self.session.history(self.id, 4, 'undo')
        self.assertEqual(Path(self.session.audio['path']), self.voice)
        self.assertEqual(Path(self.session.audio['musicPath']), self.music)
        self.session.history(self.id, 5, 'redo'); self.session.save(self.id, 6)
        self.id = self.session.open(str(target))['projectId']
        self.assertEqual([w['start'] for w in self.page()['words']], [0, .5, 1])
        self.assertEqual(self.session.store.data['source_words'][1]['start'], 2)
        self.assertTrue(self.session.audio['musicEnabled']); self.assertEqual(self.session.audio['musicVolume'], .25)
        self.assertEqual(self.session.store.data['future'], {'keep': True})
        self.assertEqual(self.voice.read_bytes(), self.source_bytes); self.assertEqual(self.music.read_bytes(), self.music_bytes)

    def test_invalid_and_stale_cuts_settings_imports_are_atomic(self):
        for changes in ({'first': True, 'last': 2}, {'first': 2, 'last': 2}, {'first': -1, 'last': 2}, {'first': 0, 'last': 5}):
            with self.assertRaises(ProjectReadError): self.command('transcript.cut', changes)
        for changes in ({'speed': True, 'pitch': 0, 'volume': .16, 'enabled': False}, {'speed': .49, 'pitch': 0, 'volume': .16, 'enabled': False},
                        {'speed': 1, 'pitch': 13, 'volume': .16, 'enabled': False}, {'speed': 1, 'pitch': 0, 'volume': 2, 'enabled': True}):
            with self.assertRaises(ProjectReadError): self.command('audio.settings', changes)
        bad = self.root / 'bad.wav'; bad.write_bytes(b'broken')
        with self.assertRaises(ProjectReadError): self.command('music.import', {'path': str(bad)})
        self.assertEqual(self.session.store.revision, 0)
        self.settings(speed=2)
        with self.assertRaises(ProjectReadError): self.session.command(self.id, 0, 'transcript.cut', {'first': 0, 'last': 1})

    def test_ambiguous_script_and_overlapping_audio_offer_recovery(self):
        self.session.store.data['script_text'] = 'one changed\nfour'
        with self.assertRaisesRegex(ProjectReadError, 'whole changed passage'):
            self.command('transcript.cut', {'first': 1, 'last': 2})
        self.command('transcript.cut', {'first': 1, 'last': 3})
        self.assertEqual(self.session.store.data['script_text'], 'one\nfour')
        self.session.history(self.id, 1, 'undo')
        self.session.store.data['source_words'][1]['end'] = 3.5
        with self.assertRaisesRegex(ProjectReadError, 'overlaps'):
            self.command('transcript.cut', {'first': 1, 'last': 2})

    def test_processed_only_legacy_speed_rescales_without_inventing_original_times(self):
        data = self.session.store.data
        del data['source_words']; data['voice_speed'] = 2
        for word in data['words']: word['start'] /= 2; word['end'] /= 2
        self.session.sync()
        self.assertFalse(self.page()['canCut'])
        with self.assertRaisesRegex(ProjectReadError, 'processed timestamps'):
            self.command('transcript.cut', {'first': 0, 'last': 1})
        self.settings(speed=1)
        self.assertNotIn('source_words', self.session.store.data)
        self.assertEqual(self.session.store.data['words'][-1]['end'], 4)

    def test_unicode_paging_locate_and_transport_limit(self):
        self.session.store.data['source_words'] = [{'text': '😀' * 1000, 'start': i, 'end': i + 1} for i in range(100)]
        self.session.sync()
        page = self.page(); self.assertLess(len(json.dumps(page, ensure_ascii=True).encode()), 60000)
        self.assertGreater(len(page['words']), 0); self.assertLess(len(page['words']), 100)
        second = self.page(len(page['words'])); self.assertEqual(second['words'][0]['index'], len(page['words']))
        located = self.session.audio_action(self.id, 0, 'locate', {'seconds': 55.5})
        self.assertEqual(located['words'][0]['index'], 55)

    def test_waveform_and_processed_samples_agree_after_cut(self):
        self.command('transcript.cut', {'first': 1, 'last': 3})
        job = self.prepared(); self.assertEqual(job['state'], 'ready')
        self.assertAlmostEqual(job['duration'], 2, delta=.01)
        result = self.session.audio_action(self.id, 1, 'waveform', {'jobId': job['jobId']})
        self.assertGreater(len(result['peaks']), 0); self.assertLessEqual(len(result['peaks']), 2048)
        self.assertAlmostEqual(max(result['peaks']) / min(result['peaks']), 4, delta=.05)
        with wave.open(job['audioPath'], 'rb') as stream:
            samples = struct.unpack('<' + 'h' * stream.getnframes() * 2, stream.readframes(stream.getnframes()))
        self.assertAlmostEqual(samples[48000] / samples[16000], 4, delta=.02)

    def test_music_loops_volume_and_cache_follow_effective_inputs(self):
        voice = self.prepared(); voice_peaks = self.session.playback.waveform()['peaks']
        self.command('music.import', {'path': str(self.music)}); self.settings(volume=.25, enabled=True)
        mixed = self.prepared(); self.assertAlmostEqual(mixed['duration'], voice['duration'], delta=.01)
        self.assertGreater(max(self.session.playback.waveform()['peaks']), max(voice_peaks))
        self.assertNotEqual(mixed['audioPath'], voice['audioPath'])
        self.settings(volume=0, enabled=True)
        muted = self.prepared(); self.assertNotEqual(muted['audioPath'], mixed['audioPath'])
        self.assertAlmostEqual(max(self.session.playback.waveform()['peaks']), max(voice_peaks), delta=.0001)
        old = muted['audioPath']; audio_file(self.music, (6000,), music=True)
        os.utime(self.music, ns=(self.music.stat().st_atime_ns, self.music.stat().st_mtime_ns + 1000000))
        new = self.prepared(); self.assertNotEqual(new['audioPath'], old)
        self.command('music.remove', {}); self.assertFalse(self.page()['musicEnabled'])
        model = Project.from_dict({'panels': [], 'background_music_enabled': False})
        self.assertFalse(model.background_music_enabled)
        self.assertIn('latency=true', mixed_voice_filter(1, 0, [], .25))

    def test_missing_music_and_invalid_waveform_jobs_are_actionable(self):
        self.command('music.import', {'path': str(self.music)})
        self.music.unlink()
        self.assertTrue(self.page()['musicMissing'])
        job = self.prepared(); self.assertEqual(job['state'], 'error'); self.assertIn('remove music', job['message'])
        with self.assertRaises(ProjectReadError): self.session.audio_action(self.id, 1, 'waveform', {'jobId': job['jobId']})
        self.command('music.remove', {}); self.assertEqual(self.prepared()['state'], 'ready')

    def test_preview_cancel_and_stale_waveform_cannot_apply(self):
        entered = threading.Event()
        def delayed(path, cancel):
            entered.set(); cancel.wait(2); return [1]
        with patch('app.service.playback.waveform_peaks', side_effect=delayed):
            job = self.session.prepare_playback(self.id); self.assertTrue(entered.wait(2))
            cancelled = self.session.audio_action(self.id, 0, 'cancel-preview', {})
        self.assertEqual(cancelled['state'], 'cancelled'); self.assertEqual(self.session.store.revision, 0)
        with self.assertRaises(ProjectReadError): self.session.audio_action(self.id, 0, 'waveform', {'jobId': job['jobId']})
        ready = self.prepared(); self.assertEqual(ready['state'], 'ready')
        self.settings(speed=2)
        with self.assertRaises(ProjectReadError): self.session.audio_action(self.id, 0, 'waveform', {'jobId': ready['jobId']})

    def test_corrupt_cached_audio_is_regenerated(self):
        job = self.prepared(); path = Path(job['audioPath']); path.write_bytes(b'broken cache')
        repaired = self.prepared(); self.assertEqual(repaired['state'], 'ready')
        self.assertEqual(repaired['audioPath'], job['audioPath']); self.assertGreater(path.stat().st_size, 44)

    def test_removed_interval_clock_is_stable_at_boundaries(self):
        self.assertEqual(cut_time(.2, [(.1, .9)]), cut_time(.3, [(.1, .9)]))
        self.assertEqual(cut_time(.9, [(.1, .9)]), .1)


if __name__ == '__main__': unittest.main()
