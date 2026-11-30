import copy
import json
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

from app.models import Word
from app.phonon import PhononError, _run_cancelable
from app.service.projects import ProjectSession, ProjectReadError
from app.service.protocol import handle_message
from app.service.story import TranscriptionJobs


class StoryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='manhwa-story-')
        self.root = Path(self.temp.name)
        self.path = self.root / 'project.json'
        with wave.open(str(self.root / 'voice.wav'), 'wb') as stream:
            stream.setparams((1, 2, 16000, 0, 'NONE', 'not compressed')); stream.writeframes(b'\0\0' * 16000)
        self.data = {'name': 'Story', 'panels': [{'path': 'a.png', 'future_panel': 7}, {'path': 'b.png'}],
                     'script_text': 'Hero\nran', 'audio_path': 'voice.wav', 'voice_speed': 1.25,
                     'source_words': [{'text': 'Hero', 'start': 0, 'end': .5, 'confidence': .8}, {'text': 'walked', 'start': .5, 'end': 1}],
                     'words': [], 'future': {'keep': True}, 'caption_settings': {'all_caps': False, 'future': 'keep'}}
        self.path.write_text(json.dumps(self.data), encoding='utf-8')
        self.session = ProjectSession()
        self.id = self.session.open(str(self.path))['projectId']
        self.original = self.path.read_bytes()

    def tearDown(self):
        self.session.close(); self.temp.cleanup()

    def edit(self, text, offset=0, length=None):
        return self.session.command(self.id, self.session.store.revision, 'script.replace',
                                    {'offset': offset, 'length': len(self.session.store.data['script_text']) if length is None else length, 'text': text})

    def read(self, offset=0, mismatch=0):
        return self.session.story(self.id, self.session.store.revision, 'read', {'offset': offset, 'mismatchOffset': mismatch})

    def test_alignment_mismatch_original_words_and_atomic_undo(self):
        self.edit('Hero\nran')  # no-op retains revision and timing
        self.assertEqual(self.session.store.revision, 0)
        self.edit('Hero!\nRAN fast')
        after = copy.deepcopy(self.session.store.data)
        self.assertEqual([w['text'] for w in after['words']], ['Hero!', 'RAN', 'fast'])
        self.assertEqual(after['source_words'], self.data['source_words'])
        self.assertEqual(after['panels'][0]['end_time'], .4)
        self.assertEqual(after['panels'][1]['end_time'], .8)
        self.assertEqual(after['panels'][0]['future_panel'], 7)
        self.assertEqual(after['caption_settings'], self.data['caption_settings'])
        review = self.read()
        self.assertEqual(review['mismatchTotal'], 1)
        self.assertEqual(review['mismatches'][0]['recognized'], 'walked')
        self.assertEqual(review['mismatches'][0]['panelIndex'], 1)
        self.assertEqual(review['mismatches'][0]['start'], .4)
        self.assertEqual(json.loads(self.path.read_text()), after)
        self.session.history(self.id, 1, 'undo')
        self.assertEqual(self.session.store.data['script_text'], 'Hero\nran')
        self.assertNotIn('start_time', self.session.store.data['panels'][0])
        self.session.history(self.id, 2, 'redo')
        self.assertEqual(self.session.store.data, after)

    def test_save_as_rebases_composite_history_and_reopen(self):
        self.edit('Hero\nwalked')
        destination = self.root / 'elsewhere' / 'saved.json'
        self.session.save(self.id, 1, str(destination))
        self.session.history(self.id, 2, 'undo')
        self.assertEqual(Path(self.session.audio['path']), self.root / 'voice.wav')
        self.session.history(self.id, 3, 'redo')
        self.session.save(self.id, 4)
        self.id = self.session.open(str(destination))['projectId']
        self.assertEqual(self.session.store.data['script_text'], 'Hero\nwalked')
        self.assertEqual(self.session.store.data['future'], {'keep': True})
        self.assertEqual(self.read()['mismatchTotal'], 0)

    def test_page_edits_preserve_tail_and_unicode(self):
        self.session.store.data['script_text'] = '😀' * 4000 + '\nTail stays'
        page = self.read()
        self.assertEqual(page['length'], 4000)
        self.assertLess(len(json.dumps(page, ensure_ascii=True).encode()), 60000)
        self.edit('Start', length=4000)
        self.assertEqual(self.session.store.data['script_text'], 'Start\nTail stays')

    def test_text_import_encodings_and_error_is_atomic(self):
        for encoding, value in [('utf-8-sig', 'Hero\nwalked'), ('utf-16', 'Hero\r\nwalked'), ('cp1252', 'Hero\ncafé')]:
            source = self.root / 'script.txt'; source.write_bytes(value.encode(encoding))
            before = source.read_bytes()
            self.session.command(self.id, self.session.store.revision, 'script.import', {'path': str(source)})
            self.assertEqual(self.session.store.data['script_text'], value.replace('\r\n', '\n'))
            self.assertEqual(source.read_bytes(), before)
        source.write_bytes(b'bad\0script')
        revision = self.session.store.revision
        with self.assertRaises(ProjectReadError): self.session.command(self.id, revision, 'script.import', {'path': str(source)})
        self.assertEqual(self.session.store.revision, revision)

    def test_narration_replace_clears_old_results_and_undo_restores(self):
        original = copy.deepcopy(self.session.store.data)
        self.session.command(self.id, 0, 'narration.import', {'path': str(self.root / 'voice.wav')})
        self.assertEqual(self.session.store.data['source_words'], [])
        self.assertEqual(self.session.store.data['audio_cuts'], [])
        self.assertEqual(self.session.panels[0]['endTime'], 0)
        self.session.history(self.id, 1, 'undo')
        self.assertEqual(self.session.store.data, original)
        (self.root / 'bad.wav').write_bytes(b'corrupt')
        with self.assertRaises(ProjectReadError): self.session.command(self.id, 2, 'narration.import', {'path': str(self.root / 'bad.wav')})
        self.assertEqual(self.session.store.data, original)

    def test_invalid_and_stale_requests_do_not_mutate(self):
        for changes in ({'offset': True, 'length': 0, 'text': 'a'}, {'offset': 0, 'length': 20, 'text': 'a'}, {'offset': 0, 'length': 0, 'text': 'x'*4001}):
            with self.assertRaises(ProjectReadError): self.session.command(self.id, 0, 'script.replace', changes)
        request = {'version': 1, 'id': 'invalid', 'command': 'project.story', 'params': {'projectId': self.id, 'revision': 0, 'action': 'start', 'changes': {'executable': 'bad.exe'}}}
        self.assertEqual(handle_message(json.dumps(request), self.session)['error']['code'], 'INVALID_PARAMS')
        self.edit('Hero\nwalked')
        with self.assertRaises(ProjectReadError): self.session.story(self.id, 0, 'read', {'offset': 0, 'mismatchOffset': 0})

    def start(self, transcriber):
        self.session.transcription = TranscriptionJobs(transcriber)
        with patch('app.service.projects.find_fermion', return_value='fixture'):
            job = self.session.story(self.id, self.session.store.revision, 'start', {})
        return job

    def test_transcription_ready_requires_apply_and_is_undoable(self):
        job = self.start(lambda *args, **kwargs: [Word('Hero', 0, .2), Word('ran', .2, .8)])
        self.session.transcription.worker.join(2)
        self.assertEqual(self.session.transcription.snapshot()['state'], 'ready')
        self.assertEqual(self.session.store.revision, 0)
        self.session.story(self.id, 0, 'apply', {'jobId': job['jobId']})
        self.assertEqual(self.session.store.revision, 1)
        self.assertEqual(self.read()['mismatchTotal'], 0)
        self.session.history(self.id, 1, 'undo')
        self.assertEqual(self.session.store.data['source_words'], self.data['source_words'])

    def test_cancel_and_obsolete_result_cannot_overwrite_project(self):
        started = threading.Event()
        def delayed(path, *, cancel, progress):
            started.set(); cancel.wait(2)
            return [Word('obsolete', 0, 1)]  # deliberately returns after cancellation
        job = self.start(delayed); self.assertTrue(started.wait(2))
        self.session.story(self.id, 0, 'cancel', {'jobId': job['jobId']})
        self.assertEqual(self.session.transcription.snapshot()['state'], 'cancelled')
        with self.assertRaises(ProjectReadError): self.session.story(self.id, 0, 'apply', {'jobId': job['jobId']})
        job = self.start(delayed)
        self.edit('New script')
        with self.assertRaises(ProjectReadError): self.session.story(self.id, 0, 'apply', {'jobId': job['jobId']})
        self.assertEqual(self.session.store.data['source_words'], self.data['source_words'])

    def test_transcription_failure_and_missing_runtime_keep_previous_transcript(self):
        def failure(*args, **kwargs): raise ValueError('Model could not load. Retry after installation.')
        self.start(failure); self.session.transcription.worker.join(2)
        self.assertEqual(self.session.transcription.snapshot()['state'], 'error')
        self.assertIn('Retry', self.session.transcription.snapshot()['message'])
        self.assertEqual(self.session.store.revision, 0)
        with patch('app.service.projects.find_fermion', return_value=None), self.assertRaisesRegex(ProjectReadError, 'Install'):
            self.session.story(self.id, 0, 'start', {})

    def test_cancellable_child_is_reaped_and_output_parsed(self):
        cancel = threading.Event()
        timer = threading.Timer(.2, cancel.set); timer.start()
        spawned = []
        real = subprocess.Popen
        def record(*args, **kwargs):
            process = real(*args, **kwargs); spawned.append(process); return process
        try:
            with patch('app.phonon.subprocess.Popen', side_effect=record), self.assertRaisesRegex(PhononError, 'cancelled'):
                _run_cancelable([sys.executable, '-c', 'import time; time.sleep(30)'], self.root, cancel)
        finally: timer.cancel()
        self.assertIsNotNone(spawned[0].poll())
        output = _run_cancelable([sys.executable, '-c', 'print("recognized")'], self.root, threading.Event())
        self.assertEqual(output.strip(), 'recognized')

    def test_alignment_limit_is_actionable_and_atomic(self):
        source = self.root / 'too-long.txt'; source.write_text('word ' * 12001)
        with self.assertRaisesRegex(ProjectReadError, '12,000'):
            self.session.command(self.id, 0, 'script.import', {'path': str(source)})
        self.assertEqual(self.session.store.revision, 0)


if __name__ == '__main__': unittest.main()
