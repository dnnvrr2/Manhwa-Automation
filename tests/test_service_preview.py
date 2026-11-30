import json
import tempfile
import unittest
from pathlib import Path

from app.models import Panel, Project, Word
from app.renderer import panel_render_timeline
from app.service.projects import ProjectSession, ProjectReadError
from app.service.protocol import handle_message


class ChapterPreviewTests(unittest.TestCase):
    def test_timeline_matches_export_frame_rounding_and_keeps_pauses(self):
        panel = lambda **kwargs: Panel(path='', original_file='', **kwargs)
        project = Project(fps=30, panels=[panel(start_time=.2, end_time=.4), panel(start_time=.7, end_time=1.1)], words=[Word('tail', 1.1, 1.23)])
        self.assertEqual(panel_render_timeline(project), [(0, 0, .7), (1, .7, 37 / 30)])
        self.assertEqual(panel_render_timeline(Project(panels=[panel(), panel()])), [(0, 0, 3), (1, 3, 6)])
        # Minimum one-frame clips keep even degenerate timing monotonic.
        project.panels = [panel(start_time=0, end_time=.001), panel(start_time=.001, end_time=.002)]
        project.words = []
        self.assertEqual(panel_render_timeline(project), [(0, 0, .1), (1, .1, .2)])

    def test_paged_preview_is_read_only_revision_bound_and_uses_saved_captions(self):
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            file = Path(directory) / 'chapter.json'
            words = [{'text': 'Caption ' + str(i), 'start': i, 'end': i + .8} for i in range(201)]
            data = {'name': 'Preview', 'fps': 30, 'panels': [{'path': '', 'start_time': i, 'end_time': i + 1} for i in range(201)],
                    'words': words, 'source_words': words, 'captions': [{'text': w['text'], 'start': w['start'], 'end': w['end'], 'words': [w]} for w in words],
                    'caption_settings': {'timing_offset': .2}, 'caption_color_format': 'rgb'}
            file.write_text(json.dumps(data), encoding='utf-8'); original = file.read_bytes()
            session = ProjectSession()
            try:
                summary = session.open(str(file)); pid = summary['projectId']
                page = session.preview(pid, 0, 0, 0)
                self.assertEqual((len(page['timings']), len(page['captions'])), (100, 100))
                self.assertEqual(page['settings']['timing_offset'], .2)
                self.assertEqual(page['captions'][0]['words'][0]['text'], 'Caption 0')
                last = session.preview(pid, 0, 200, 200)
                self.assertEqual((len(last['timings']), len(last['captions'])), (1, 1))
                self.assertLess(len(json.dumps(page).encode()), 65500)
                self.assertNotIn('path', json.dumps(page))
                for offset in (-1, True, 202):
                    with self.assertRaises(ProjectReadError): session.preview(pid, 0, offset, 0)
                session.command(pid, 0, 'panel.duration', {'indices': [0], 'seconds': 2})
                with self.assertRaises(ProjectReadError): session.preview(pid, 0, 0, 0)
                updated = session.preview(pid, 1, 0, 0)
                self.assertEqual(updated['timings'][0], (0, 0, 2))
                self.assertEqual(file.read_bytes(), original)
                reply = handle_message(json.dumps({'version': 1, 'id': 'preview', 'command': 'project.preview', 'params': {'projectId': pid, 'revision': 1, 'offset': 0, 'captionOffset': 0}}), session)
                self.assertTrue(reply['ok'])
            finally: session.close()
