import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from app.service.projects import ProjectSession, ProjectReadError
from app.service.protocol import handle_message
from app.service.diagnostics import dependencies
from app.service.documents import atomic_write


class ReleaseWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='manhwa-release-')
        self.root = Path(self.temp.name)
        self.session = ProjectSession()

    def tearDown(self):
        self.session.close()
        self.temp.cleanup()

    def test_new_project_preserves_existing_projects_and_recovery(self):
        path = self.root / 'New chapter.json'
        result = self.session.create(str(path))
        self.assertFalse(result['dirty'])
        self.assertEqual(result['panelCount'], 0)
        self.assertEqual(self.session.store.data['voice_speed'], 1.25)
        self.assertEqual(self.session.store.data['voice_pitch'], 2)
        self.assertIs(self.session.store.data['background_music_enabled'], False)
        original = path.read_bytes()
        for target in (path, self.root / 'Recovered.json'):
            if target != path: Path(str(target) + '.autosave.json').write_text('{}')
            with self.assertRaises(ProjectReadError): self.session.create(str(target))
            self.assertEqual(self.session.summary['projectId'], result['projectId'])
        self.assertEqual(path.read_bytes(), original)
        self.session.command(result['projectId'], 0, 'project.rename', {'name': 'Edited'})
        self.assertTrue(self.session.store.inspect_recovery(str(path))['available'])

    def test_import_transcript_resets_cuts_and_is_atomic_undoable(self):
        path = self.root / 'New.json'
        result = self.session.create(str(path)); identifier = result['projectId']
        self.session.command(identifier, 0, 'script.replace', {'offset': 0, 'length': 0, 'text': 'Hero ran'})
        self.session.store.data['audio_cuts'] = [[0, .5]]
        self.session.store.data['future'] = 'keep'
        transcript = self.root / 'transcript.json'
        transcript.write_text(json.dumps({'segments': [{'text': 'Hero ran', 'start_time': 0, 'end_time': 1,
          'words': [{'text': 'Hero', 'start_time': 0, 'end_time': .5}, {'text': 'ran', 'start_time': .5, 'end_time': 1}]}]}), encoding='utf-8-sig')
        raw = transcript.read_bytes()
        self.session.command(identifier, 1, 'transcript.import', {'path': str(transcript)})
        self.assertEqual(self.session.store.data['audio_cuts'], [])
        self.assertEqual(len(self.session.store.data['source_words']), 2)
        self.assertEqual(self.session.store.data['words'][-1]['end'], .8)
        self.assertEqual(self.session.store.data['future'], 'keep')
        self.session.history(identifier, 2, 'undo')
        self.assertEqual(self.session.store.data['audio_cuts'], [[0, .5]])
        self.session.history(identifier, 3, 'redo')
        self.session.save(identifier, 4)
        self.session.open(str(path))
        self.assertEqual(len(self.session.store.data['source_words']), 2)
        self.assertEqual(transcript.read_bytes(), raw)

    def test_invalid_transcript_preserves_current_project(self):
        result = self.session.create(str(self.root / 'New.json'))
        before = json.dumps(self.session.store.data)
        path = self.root / 'bad.json'
        for value in ([], {'segments': [None]}, {'segments': [{'words': [{'text': 'bad', 'start_time': True, 'end_time': 1}]}]}, {'segments': []}):
            path.write_text(json.dumps(value))
            with self.assertRaises(ProjectReadError): self.session.command(result['projectId'], 0, 'transcript.import', {'path': str(path)})
            self.assertEqual(json.dumps(self.session.store.data), before)
            self.assertEqual(self.session.store.revision, 0)

    def test_create_protocol_and_diagnostics_are_bounded(self):
        request = {'version': 1, 'id': 'test', 'command': 'project.create', 'params': {'path': str(self.root / 'New.json')}}
        self.assertTrue(handle_message(json.dumps(request), self.session)['ok'])
        request['params']['extra'] = True
        self.assertFalse(handle_message(json.dumps(request), self.session)['ok'])
        messages = dependencies()
        self.assertLessEqual(len(messages), 12)
        self.assertTrue(all(isinstance(m, str) and len(m) <= 500 for m in messages))

    def test_reverse_and_original_order_preserve_slots_and_manual_effects(self):
        result = self.session.create(str(self.root / 'New.json'))
        self.session.store.data['panels'] = [
            {'id': 'z', 'path': 'z.png', 'original_file': 'z.png', 'start_time': 0, 'end_time': 1, 'effect': 'slide_down', 'effect_source': 'manual'},
            {'id': 'a', 'path': 'a.png', 'original_file': 'a.png', 'start_time': 1, 'end_time': 3, 'effect': 'slide_up', 'effect_source': 'auto'}]
        self.session.sync()
        identifier = result['projectId']
        self.session.command(identifier, 0, 'panel.order', {'action': 'reverse'})
        self.assertEqual([p['id'] for p in self.session.store.data['panels']], ['a', 'z'])
        self.assertEqual([p['end_time'] for p in self.session.store.data['panels']], [1, 3])
        self.assertEqual(self.session.store.data['panels'][0]['effect'], 'zoom_in')
        self.assertEqual(self.session.store.data['panels'][1]['effect'], 'slide_down')
        self.session.history(identifier, 1, 'undo')
        self.session.command(identifier, 2, 'panel.order', {'action': 'original'})
        self.assertEqual([p['id'] for p in self.session.store.data['panels']], ['a', 'z'])

    def test_new_file_commit_does_not_replace_a_file_created_during_the_check(self):
        path = self.root / 'Race.json'
        def checked(_):
            path.write_text('external file')
            return None
        with patch('app.service.documents.file_digest', side_effect=checked):
            with self.assertRaises(ProjectReadError): atomic_write(path, {'panels': []}, None, create_only=True)
        self.assertEqual(path.read_text(), 'external file')
        self.assertEqual([p.name for p in self.root.iterdir()], ['Race.json'])
