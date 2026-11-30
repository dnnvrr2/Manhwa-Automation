from __future__ import annotations

import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image

from app.models import Project
from app.service.projects import ProjectSession, ProjectReadError
from app.service.protocol import handle_message


class PanelEditTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='manhwa-panel-edits-')
        self.folder = Path(self.temp.name)
        self.path = self.folder / 'project.json'
        self.sources = []
        for index, color in enumerate(('red', 'blue', 'green')):
            filename = self.folder / f'{index}.png'
            Image.new('RGB', (100, 200), color).save(filename)
            self.sources.append(filename)
        self.originals = {file: file.read_bytes() for file in self.sources}
        self.path.write_text(json.dumps({'name': 'Panels', 'panels': [], 'future': {'keep': True}, 'script_text': 'First\nSecond\nThird'}))
        self.session = ProjectSession()
        self.id = self.session.open(str(self.path))['projectId']

    def tearDown(self):
        self.session.close()
        self.temp.cleanup()

    def command(self, name, changes):
        return self.session.command(self.id, self.session.store.revision, name, changes)

    def import_panels(self):
        return self.command('panel.import', {'paths': [str(p) for p in self.sources]})

    def history(self, direction='undo'):
        return self.session.history(self.id, self.session.store.revision, direction)

    def test_import_and_remove_realign_existing_script_atomically(self):
        words = [{'text': text, 'start': i, 'end': i + .5} for i, text in enumerate(('First', 'Second', 'Third'))]
        self.session.store.data.update(source_words=words, words=words)
        before = copy.deepcopy(self.session.store.data)
        self.import_panels()
        after = copy.deepcopy(self.session.store.data)
        self.assertEqual([(p['start_time'], p['end_time']) for p in after['panels']], [(0, .5), (1, 1.5), (2, 2.5)])
        self.assertEqual(len(after['captions']), 3)
        self.command('panel.organize', {'indices': [0], 'action': 'remove'})
        self.assertEqual([(p['start_time'], p['end_time']) for p in self.session.store.data['panels']], [(0, .5), (1, 1.5)])
        self.history()
        self.assertEqual(self.session.store.data, after)
        self.history()
        self.assertEqual(self.session.store.data, before)

    def test_caption_defaults(self):
        from app.models import CaptionSettings
        settings = CaptionSettings()
        self.assertEqual((settings.font_size, settings.vertical_position, settings.grouping), (96, 960, '2'))

    def assert_sources(self):
        for source, original in self.originals.items():
            self.assertEqual(source.read_bytes(), original)

    def test_import_is_atomic_decodes_sources_unique_ids_and_default_timing(self):
        original = self.path.read_bytes()
        summary = self.import_panels()
        self.assertEqual((summary['panelCount'], summary['duration'], summary['dirty'], summary['autosaveState']), (3, 9, False, 'saved'))
        panels = self.session.store.data['panels']
        self.assertEqual(len({p['id'] for p in panels}), 3)
        self.assertEqual([(p['start_time'], p['end_time']) for p in panels], [(0, 3), (3, 6), (6, 9)])
        self.assertEqual(self.history()['panelCount'], 0)
        self.assertEqual(self.history('redo')['panelCount'], 3)
        revision = self.session.store.revision
        original = self.path.read_bytes()
        bad = self.folder / 'bad.png'; bad.write_bytes(b'corrupt')
        with self.assertRaises(ProjectReadError):
            self.command('panel.import', {'paths': [str(self.sources[0]), str(bad)]})
        self.assertEqual(self.session.store.revision, revision)
        self.assertEqual(self.session.store.data['panels'], panels)
        self.assertEqual(self.path.read_bytes(), original)
        self.assert_sources()

    def test_multi_reorder_preserves_slots_metadata_and_positional_script(self):
        self.import_panels()
        self.session.store.data['panels'][0]['future_panel'] = {'keep': True}
        original = copy.deepcopy(self.session.store.data['panels'])
        self.command('panel.organize', {'indices': [0, 2], 'action': 'move', 'to': 1})
        panels = self.session.store.data['panels']
        self.assertEqual([p['id'] for p in panels], [original[i]['id'] for i in (1, 0, 2)])
        self.assertEqual([(p['start_time'], p['end_time']) for p in panels], [(0, 3), (3, 6), (6, 9)])
        self.assertEqual([p['sequence'] for p in panels], [1, 2, 3])
        self.assertEqual(panels[1]['future_panel'], {'keep': True})
        self.assertEqual([p['narration'] for p in self.session.panels], ['First', 'Second', 'Third'])
        self.history(); self.assertEqual(self.session.store.data['panels'], original)
        self.history('redo'); self.assert_sources()

    def test_import_formats_match_preview_policy_and_misnamed_images_are_atomic(self):
        jpeg, webp = self.folder / 'image.jpg', self.folder / 'image.webp'
        with Image.new('RGB', (30, 50), 'yellow') as image:
            image.save(jpeg); image.save(webp)
        self.command('panel.import', {'paths': [str(jpeg), str(webp)]})
        self.assertEqual(self.session.summary['panelCount'], 2)
        wrong = self.folder / 'wrong.png'; wrong.write_bytes(jpeg.read_bytes())
        with self.assertRaises(ProjectReadError):
            self.command('panel.import', {'paths': [str(self.sources[0]), str(wrong)]})
        self.assertEqual((self.session.store.revision, self.session.summary['panelCount']), (1, 2))
        self.assert_sources()

    def test_duplicate_and_remove_shift_timings_once_and_preserve_sources(self):
        self.import_panels()
        original = copy.deepcopy(self.session.store.data['panels'])
        self.command('panel.organize', {'indices': [0, 2], 'action': 'duplicate'})
        panels = self.session.store.data['panels']
        self.assertEqual([p['path'] for p in panels], [original[i]['path'] for i in (0, 0, 1, 2, 2)])
        self.assertEqual(len({p['id'] for p in panels}), 5)
        self.assertEqual([(p['start_time'], p['end_time']) for p in panels], [(i * 3, (i + 1) * 3) for i in range(5)])
        self.history(); self.assertEqual(self.session.store.data['panels'], original)
        self.command('panel.organize', {'indices': [0, 2], 'action': 'remove'})
        self.assertEqual(self.session.store.data['panels'][0]['id'], original[1]['id'])
        self.assertEqual((self.session.panels[0]['startTime'], self.session.panels[0]['endTime']), (0, 3))
        self.history(); self.assertEqual(self.session.store.data['panels'], original)
        self.command('panel.organize', {'indices': [0, 1, 2], 'action': 'remove'})
        self.assertEqual(self.session.summary['panelCount'], 0)
        self.history(); self.assert_sources()

    def test_batch_motion_anchor_and_duration_undo_do_not_retime_transcript(self):
        self.import_panels()
        self.session.store.data.update(words=[{'text': 'Voice', 'start': 0, 'end': 1}], captions=[{'future': 'caption'}])
        self.command('panel.settings', {'indices': [0, 2], 'field': 'effect', 'value': 'slide_down'})
        self.assertEqual([p['effect'] for p in self.session.panels], ['slide_down', 'slide_left', 'slide_down'])
        self.assertEqual(self.session.store.data['panels'][0]['effect_source'], 'manual')
        self.command('panel.settings', {'indices': [0, 2], 'field': 'zoom_anchor', 'value': 'bottom'})
        self.assertEqual([p['zoomAnchor'] for p in self.session.panels], ['bottom', 'center', 'bottom'])
        self.command('panel.duration', {'indices': [0, 2], 'seconds': 1.5})
        self.assertEqual([(p['startTime'], p['endTime']) for p in self.session.panels], [(0, 1.5), (1.5, 4.5), (4.5, 6)])
        self.assertEqual(self.session.store.data['words'], [{'text': 'Voice', 'start': 0, 'end': 1}])
        self.history(); self.assertEqual(self.session.summary['duration'], 9)
        self.assertEqual(self.session.store.data['captions'], [{'future': 'caption'}])

    def test_exact_timing_allows_gaps_rejects_overlap_and_invalid_values(self):
        self.import_panels()
        self.command('panel.timing', {'index': 1, 'start': 3.25, 'end': 5.5})
        self.assertEqual((self.session.panels[2]['startTime'], self.session.panels[2]['endTime']), (6, 9))
        before = copy.deepcopy(self.session.store.data)
        revision = self.session.store.revision
        for command, params in [
            ('panel.timing', {'index': 1, 'start': 2, 'end': 4}),
            ('panel.timing', {'index': 1, 'start': 3, 'end': 7}),
            ('panel.duration', {'indices': [0], 'seconds': float('nan')}),
            ('panel.settings', {'indices': [0, 0], 'field': 'effect', 'value': 'zoom_in'}),
            ('panel.settings', {'indices': [True], 'field': 'effect', 'value': []}),
            ('panel.crop', {'index': 0, 'rect': [0, 0, 2, 1]}),
            ('panel.crop', {'index': 0, 'rect': [True, 0, .5, .5]}),
            ('panel.organize', {'indices': [0, 1], 'action': 'move', 'to': 2}),
        ]:
            with self.subTest(command=command, params=params), self.assertRaises(ProjectReadError):
                self.command(command, params)
        self.assertEqual(self.session.store.data, before)
        self.assertEqual(self.session.store.revision, revision)
        self.assert_sources()

    def test_unchanged_settings_keep_revision_history_and_current_playback(self):
        self.import_panels()
        original = copy.deepcopy(self.session.store.data)
        with patch.object(self.session.playback, 'close') as close:
            summary = self.command('panel.duration', {'indices': [0, 1, 2], 'seconds': 3})
            self.assertEqual(summary['revision'], 1)
            close.assert_not_called()
        self.assertEqual(self.session.store.data, original)
        self.assertEqual(len(self.session.store.history.undo), 1)

    def test_crop_assets_immutable_undo_reset_save_as_and_reopen(self):
        self.import_panels()
        self.command('panel.crop', {'index': 0, 'rect': [.1, .2, .5, .5]})
        first = Path(self.session.store.data['panels'][0]['crop_path'])
        first_bytes = first.read_bytes()
        with Image.open(first) as crop:
            self.assertEqual(crop.size, (50, 100))
        self.assertTrue(self.session.panels[0]['cropped'])
        self.command('panel.crop', {'index': 0, 'rect': [0, 0, .25, .25]})
        second = Path(self.session.store.data['panels'][0]['crop_path'])
        self.assertNotEqual(first, second)
        self.history(); self.assertEqual(Path(self.session.store.data['panels'][0]['crop_path']), first)
        self.history('redo'); self.assertEqual(Path(self.session.store.data['panels'][0]['crop_path']), second)
        self.command('panel.crop', {'index': 0, 'rect': None})
        self.assertFalse(self.session.panels[0]['cropped'])
        self.history()
        destination = self.folder / 'elsewhere' / 'saved.json'
        self.session.save(self.id, self.session.store.revision, str(destination))
        self.history(); self.assertEqual((destination.parent / self.session.store.data['panels'][0]['crop_path']).resolve(), first)
        self.history('redo')
        self.session.save(self.id, self.session.store.revision)
        expected = copy.deepcopy(self.session.store.data)
        self.session.open(str(destination))
        self.assertEqual(self.session.store.data, expected)
        self.assertEqual(len(Project.from_dict(expected).panels), 3)
        self.assertEqual(first.read_bytes(), first_bytes)
        self.assertTrue(second.is_file())
        self.assert_sources()

    def test_jpeg_crop_uses_the_orientation_displayed_by_the_browser(self):
        filename = self.folder / 'rotated.jpg'
        with Image.new('RGB', (80, 40), 'red') as image:
            exif = Image.Exif(); exif[274] = 6
            image.save(filename, exif=exif)
        original = filename.read_bytes()
        self.command('panel.import', {'paths': [str(filename)]})
        self.command('panel.crop', {'index': 0, 'rect': [0, 0, .5, 1]})
        with Image.open(self.session.store.data['panels'][0]['crop_path']) as crop:
            self.assertEqual(crop.size, (20, 80))
        self.assertEqual(filename.read_bytes(), original)

    def test_revision_conflict_does_not_generate_crop_and_write_failure_does_not_commit(self):
        self.import_panels()
        before = copy.deepcopy(self.session.store.data)
        with self.assertRaises(ProjectReadError):
            self.session.command(self.id, 0, 'panel.crop', {'index': 0, 'rect': [0, 0, .5, .5]})
        self.assertFalse((self.folder / '.manhwa-crops').exists())
        with patch('PIL.Image.Image.save', side_effect=OSError('Disk full')):
            with self.assertRaises(OSError):
                self.command('panel.crop', {'index': 0, 'rect': [0, 0, .5, .5]})
        self.assertEqual(self.session.store.data, before)
        self.assertEqual(self.session.store.revision, 1)
        self.assert_sources()

    def test_crop_assets_cannot_redirect_outside_project_directory(self):
        self.import_panels()
        with patch('pathlib.Path.resolve', autospec=True, side_effect=lambda path: self.folder.parent / 'redirect' if path.name == '.manhwa-crops' else path):
            with self.assertRaises(ProjectReadError):
                self.command('panel.crop', {'index': 0, 'rect': [0, 0, .5, .5]})
        self.assertEqual(self.session.store.revision, 1)
        self.assert_sources()

    def test_protocol_rejects_extra_keys_and_accepts_revision_bound_panel_edits(self):
        self.import_panels()
        result = handle_message(json.dumps({'version': 1, 'id': 'edit', 'command': 'panel.settings', 'params': {
            'projectId': self.id, 'revision': 1, 'changes': {'indices': [1], 'field': 'effect', 'value': 'slide_up'}}}), self.session)
        self.assertTrue(result['ok'])
        result = handle_message(json.dumps({'version': 1, 'id': 'edit', 'command': 'panel.crop', 'params': {
            'projectId': self.id, 'revision': 2, 'changes': {'index': 0, 'rect': None, 'path': 'arbitrary.png'}}}), self.session)
        self.assertFalse(result['ok'])
        self.assertEqual(result['error']['code'], 'INVALID_PARAMS')
        self.assertEqual(self.session.store.revision, 2)


if __name__ == '__main__':
    unittest.main()
