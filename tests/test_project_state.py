from __future__ import annotations

import copy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from app.models import Project
from app.service.projects import ProjectSession, ProjectReadError
from app.service.documents import RECOVERY_FIELD, digest, read_bytes
from app.service.protocol import handle_message

ROOT = Path(__file__).resolve().parents[1]


class ProjectStateTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='manhwa-state-test-')
        self.root = Path(self.temp.name)
        self.path = self.root / 'project.json'
        self.session = ProjectSession()
        self.data = {'name': 'Original', 'panels': [{'id': 'a', 'path': 'image.png', 'sequence': 7, 'start_time': .2, 'end_time': .8,
                     'crop_path': 'crop.png', 'effect': 'slide_up', 'zoom_anchor': 'top', 'future_panel': {'keep': True}},
                     {'id': 'b', 'path': 'image.png', 'sequence': 4}], 'audio_path': 'voice.wav',
                     'audio_cuts': [[1, 2]], 'voice_speed': 1.25, 'voice_pitch': 2, 'script_text': 'First\nSecond',
                     'words': [{'text': 'word', 'start': .1, 'end': .2}], 'captions': [],
                     'caption_settings': {'normal_color': 'FF0000'}, 'future_metadata': {'keep': ['α', 3]},
                     'render_settings': {'quality': 'original'}}
        self.path.write_text(json.dumps(self.data, ensure_ascii=False), encoding='utf-8')
        self.original = self.path.read_bytes()
        self.summary = self.session.open(str(self.path))
        self.id = self.summary['projectId']

    def tearDown(self):
        self.session.close()
        self.temp.cleanup()

    def rename(self, name, revision=None):
        return self.session.command(self.id, self.session.store.revision if revision is None else revision, 'project.rename', {'name': name})

    def test_monotonic_revisions_dirty_history_save_and_redo_branch(self):
        self.assertEqual((self.summary['revision'], self.summary['dirty'], self.summary['canUndo']), (0, False, False))
        summary = self.rename('Renamed')
        self.assertEqual((summary['revision'], summary['dirty'], summary['canUndo'], summary['autosaveState']), (1, False, True, 'saved'))
        self.assertEqual(json.loads(self.path.read_bytes())['name'], 'Renamed')
        self.assertFalse(self.session.store.autosave_path(self.path).exists())
        for bad in (0, True, -1):
            with self.assertRaisesRegex(ProjectReadError, 'project changed'): self.rename('Stale', bad)
        summary = self.session.history(self.id, 1, 'undo')
        self.assertEqual((summary['revision'], summary['name'], summary['dirty'], summary['canRedo']), (2, 'Original', False, True))
        summary = self.session.history(self.id, 2, 'redo')
        self.assertEqual((summary['revision'], summary['name']), (3, 'Renamed'))
        summary = self.session.save(self.id, 3)
        self.assertEqual((summary['revision'], summary['dirty'], summary['canUndo']), (4, False, True))
        summary = self.session.history(self.id, 4, 'undo')
        self.assertFalse(summary['dirty'])
        self.assertEqual(json.loads(self.path.read_bytes())['name'], 'Original')
        summary = self.rename('New branch')
        self.assertFalse(summary['canRedo'])
        self.assertEqual(summary['revision'], 6)

    def test_music_marker_is_saved_autosaved_and_undoable(self):
        self.session.store.data['panels'] = [
            {'id': 'a', 'path': 'image.png', 'start_time': 0, 'end_time': 2},
            {'id': 'b', 'path': 'image.png', 'start_time': 2, 'end_time': 4},
            {'id': 'c', 'path': 'image.png', 'start_time': 4, 'end_time': 6},
        ]
        self.session.command(self.id, 0, 'panel.marker', {'index': 1, 'time': 3})
        panels = self.session.store.data['panels']
        self.assertEqual(panels[1]['marker_time'], 3)
        self.assertEqual((panels[1]['start_time'], panels[1]['end_time']), (3, 4.5))
        recovery = json.loads(self.path.read_text(encoding='utf-8'))
        self.assertEqual(recovery['panels'][1]['marker_time'], 3)
        with self.assertRaisesRegex(ProjectReadError, 'neighboring panel'):
            self.session.command(self.id, 1, 'panel.marker', {'index': 2, 'time': 2})
        self.session.history(self.id, 1, 'undo')
        self.assertNotIn('marker_time', self.session.store.data['panels'][1])

    def test_lossless_save_preserves_unknown_fields_cuts_timing_and_colors(self):
        self.rename('Different title')
        self.session.save(self.id, 1)
        expected = copy.deepcopy(self.data); expected.update(name='Different title', schema_version=1)
        self.assertEqual(json.loads(self.path.read_text(encoding='utf-8')), expected)
        self.assertEqual(self.session.open(str(self.path))['name'], 'Different title')
        self.assertEqual(self.session.panels[0]['startTime'], .2)

    def test_repository_roundtrips_remain_compatible_with_existing_python_model(self):
        for source in (ROOT / 'projects').glob('*.json'):
            if source.name.endswith('.autosave.json'):
                continue
            with self.subTest(source=source.name):
                original = source.read_bytes()
                destination = self.root / 'copy.json'
                destination.write_bytes(original)
                summary = self.session.open(str(destination))
                expected = json.loads(original.decode('utf-8-sig'))
                self.session.save(summary['projectId'], 0)
                actual = json.loads(destination.read_text(encoding='utf-8'))
                expected['schema_version'] = 1
                self.assertEqual(actual, expected)
                self.assertEqual(len(Project.from_dict(actual).panels), len(actual['panels']))
                self.assertEqual(source.read_bytes(), original)

    def test_move_motion_undo_preserve_panel_metadata_and_history_after_save_as(self):
        self.session.command(self.id, 0, 'panel.motion', {'index': 0, 'field': 'effect', 'value': 'zoom_in'})
        self.assertEqual(self.session.store.data['panels'][0]['effect_source'], 'manual')
        self.session.history(self.id, 1, 'undo')
        self.assertEqual(self.session.store.data['panels'], self.data['panels'])
        self.session.command(self.id, 2, 'panel.move', {'from': 0, 'to': 1})
        before_save_as = self.path.read_bytes()
        destination = self.root / 'elsewhere' / 'copy.json'
        self.session.save(self.id, 3, str(destination))
        self.session.history(self.id, 4, 'undo')
        panels = self.session.store.data['panels']
        self.assertEqual([p['id'] for p in panels], ['a', 'b'])
        self.assertEqual([p['sequence'] for p in panels], [7, 4])
        self.assertEqual((destination.parent / panels[0]['path']).resolve(), (self.root / 'image.png').resolve())
        self.assertEqual(panels[0]['future_panel'], self.data['panels'][0]['future_panel'])
        self.assertEqual(self.path.read_bytes(), before_save_as)

    def test_save_as_rebases_relative_media_and_never_overwrites_source_files(self):
        for name in ('image.png', 'crop.png', 'voice.wav', 'transcript.json', 'music.mp3'):
            (self.root / name).write_bytes(b'source')
        self.session.store.data.update(transcript_path='transcript.json', background_music_path='music.mp3')
        destination = self.root / 'new' / 'copy.json'
        summary = self.session.save(self.id, 0, str(destination))
        self.assertFalse(summary['dirty'])
        for key, file in [('audio_path', 'voice.wav'), ('transcript_path', 'transcript.json'), ('background_music_path', 'music.mp3')]:
            self.assertEqual((destination.parent / self.session.store.data[key]).resolve(), self.root / file)
        self.assertEqual(self.path.read_bytes(), self.original)
        with self.assertRaisesRegex(ProjectReadError, 'source media'):
            self.session.save(self.id, 1, str(self.root / 'transcript.json'))
        self.assertEqual((self.root / 'transcript.json').read_bytes(), b'source')

    def test_undo_motion_after_save_as_keeps_rebased_crop_and_image(self):
        self.session.command(self.id, 0, 'panel.motion', {'index': 0, 'field': 'effect', 'value': 'zoom_in'})
        destination = self.root / 'new' / 'copy.json'
        self.session.save(self.id, 1, str(destination))
        self.session.history(self.id, 2, 'undo')
        panel = self.session.store.data['panels'][0]
        self.assertEqual((destination.parent / panel['path']).resolve(), self.root / 'image.png')
        self.assertEqual((destination.parent / panel['crop_path']).resolve(), self.root / 'crop.png')
        self.session.history(self.id, 3, 'redo')
        self.assertEqual((destination.parent / self.session.store.data['panels'][0]['path']).resolve(), self.root / 'image.png')

    def test_autosave_preserves_old_sidecar_transcripts_and_protects_primary_sources(self):
        autosave = self.session.store.autosave_path(self.path)
        original_transcript = b'{"words":[{"text":"source"}]}'
        autosave.write_bytes(original_transcript)
        self.session.store.data['transcript_path'] = autosave.name
        summary = self.rename('Retain source transcript')
        self.assertFalse(summary['dirty']); self.assertEqual(summary['autosaveState'], 'saved')
        self.assertEqual(autosave.read_bytes(), original_transcript)
        self.session.store.data['transcript_path'] = self.path.name
        before = self.path.read_bytes()
        summary = self.rename('Protect primary source')
        self.assertTrue(summary['dirty']); self.assertEqual(summary['autosaveState'], 'error')
        self.assertIn('source media', summary['autosaveMessage']); self.assertEqual(self.path.read_bytes(), before)

    def test_external_project_and_autosave_changes_are_not_overwritten(self):
        self.rename('Mine')
        external = self.root / 'project.json'
        external.write_text(json.dumps({'name': 'External', 'panels': []}), encoding='utf-8')
        external_bytes = external.read_bytes()
        with self.assertRaisesRegex(ProjectReadError, 'changed outside'): self.session.save(self.id, 1)
        self.assertEqual(external.read_bytes(), external_bytes)
        self.assertEqual(self.session.store.revision, 1)
        autosave = self.session.store.autosave_path(self.path)
        autosave.write_text(json.dumps({'name': 'Other recovery', 'panels': []}), encoding='utf-8')
        before = autosave.read_bytes()
        summary = self.rename('Mine again')
        self.assertEqual(summary['autosaveState'], 'error')
        self.assertEqual(autosave.read_bytes(), before)

    def test_atomic_failure_preserves_last_project_and_retains_unsaved_edits(self):
        self.rename('Mine')
        before = self.path.read_bytes()
        with patch('app.service.documents.os.replace', side_effect=OSError('Disk failure')):
            with self.assertRaises(OSError): self.session.save(self.id, 1)
            summary = self.rename('Still in memory')
        self.assertEqual(self.path.read_bytes(), before)
        self.assertTrue(summary['dirty']); self.assertEqual(summary['autosaveState'], 'error')
        self.assertEqual(list(self.root.glob('.*.tmp')), [])
        self.assertFalse(self.session.store.autosave_path(self.path).exists())
        self.assertEqual(self.session.store.data['name'], 'Still in memory')
        summary = self.session.save(self.id, 2)
        self.assertFalse(summary['dirty'])
        self.assertEqual(json.loads(self.path.read_bytes())['name'], 'Still in memory')

    def test_stale_recovery_is_ignored_after_autosaving_primary(self):
        autosave = self.session.store.autosave_path(self.path)
        legacy = copy.deepcopy(self.data); legacy['name'] = 'Old recovered work'
        autosave.write_text(json.dumps(legacy), encoding='utf-8')
        os.utime(autosave, (time.time() - 10, time.time() - 10))
        self.rename('Latest project')
        self.assertFalse(self.session.store.inspect_recovery(str(self.path))['available'])
        reopened = self.session.open(str(self.path))
        self.assertEqual(reopened['name'], 'Latest project'); self.assertFalse(reopened['dirty'])
        self.assertEqual(json.loads(autosave.read_bytes())['name'], 'Old recovered work')

    def test_legacy_and_corrupt_recovery_and_corrupt_primary_recovery(self):
        autosave = self.session.store.autosave_path(self.path)
        legacy = copy.deepcopy(self.data); legacy['name'] = 'Legacy recovery'
        autosave.write_text(json.dumps(legacy), encoding='utf-8')
        os.utime(autosave, (time.time() + 2, time.time() + 2))
        candidate = self.session.store.inspect_recovery(str(self.path))
        self.assertTrue(candidate['available'])
        self.assertEqual(self.session.open(str(self.path), candidate['token'])['name'], 'Legacy recovery')
        self.path.write_bytes(b'broken primary')
        candidate = self.session.store.inspect_recovery(str(self.path))
        self.assertTrue(candidate['available']); self.assertTrue(candidate['conflict'])
        self.assertEqual(self.session.open(str(self.path), candidate['token'])['name'], 'Legacy recovery')
        autosave.write_bytes(b'broken recovery')
        candidate = self.session.store.inspect_recovery(str(self.path))
        self.assertFalse(candidate['available']); self.assertIn('could not be read', candidate['message'])

    def test_noop_invalid_payload_schema_and_failed_open_retain_history(self):
        self.rename('Original')
        self.assertEqual(self.session.store.revision, 0)
        self.assertFalse(self.session.store.autosave_path(self.path).exists())
        self.rename('Changed')
        for command, changes in [('project.rename', {'name': ' '}), ('project.rename', {'name': 'x', 'extra': True}),
                                 ('panel.move', {'from': True, 'to': 1}), ('panel.motion', {'index': 0, 'field': 'path', 'value': 'private'}),
                                 ('panel.motion', {'index': 0, 'field': 'effect', 'value': 'unknown'})]:
            with self.assertRaises(ProjectReadError): self.session.command(self.id, 1, command, changes)
        bad = self.root / 'future.json'
        bad.write_text(json.dumps({'schema_version': 99, 'panels': []}), encoding='utf-8')
        with self.assertRaisesRegex(ProjectReadError, 'unsupported format'): self.session.open(str(bad))
        self.assertEqual(self.session.store.revision, 1)
        self.assertTrue(self.session.store.history.undo)

    def test_revision_binding_discards_background_job_from_prior_edit(self):
        (self.root / 'voice.wav').write_bytes(b'fixture')
        started = threading.Event()
        def render(*args, cancel=None, **kwargs):
            started.set(); cancel.wait(3); raise RuntimeError('Cancelled')
        with patch('app.service.playback.render_voice_preview', side_effect=render):
            job = self.session.prepare_playback(self.id)
            self.assertTrue(started.wait(1))
            self.rename('New revision')
            with self.assertRaisesRegex(ProjectReadError, 'older project revision'):
                self.session.playback_status(self.id, job['jobId'])
            self.assertEqual(self.session.store.data['name'], 'New revision')

    def test_process_crash_recovery_and_conflicting_commands(self):
        process = subprocess.Popen([sys.executable, '-u', '-m', 'app.service'], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        def send(command, params):
            process.stdin.write((json.dumps({'version': 1, 'id': command, 'command': command, 'params': params}) + '\n').encode()); process.stdin.flush()
            return json.loads(process.stdout.readline())
        try:
            project_id = send('project.open', {'path': str(self.path)})['result']['projectId']
            first = send('project.rename', {'projectId': project_id, 'revision': 0, 'changes': {'name': 'Before crash'}})
            second = send('project.rename', {'projectId': project_id, 'revision': 0, 'changes': {'name': 'Stale'}})
            self.assertTrue(first['ok']); self.assertEqual(second['error']['code'], 'REVISION_CONFLICT')
            process.kill(); process.wait(timeout=5)
            candidate = self.session.store.inspect_recovery(str(self.path))
            self.assertFalse(candidate['available'])
            self.assertEqual(self.session.open(str(self.path))['name'], 'Before crash')
            self.assertEqual(json.loads(self.path.read_bytes())['name'], 'Before crash')
        finally:
            if process.poll() is None: process.kill(); process.wait(timeout=5)
            process.stdin.close(); process.stdout.close(); process.stderr.close()


if __name__ == '__main__': unittest.main()
