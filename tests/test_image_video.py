import copy
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw, ImageChops, ImageOps, ImageStat
from app.models import Project, Panel
from app.core import validate_render
from app.renderer import render, panel_render_timeline
from app.image_video import image_video_settings, preview_resolution
from app.service.exports import preflight
from app.service.projects import ProjectSession, ProjectReadError


class ImageVideoTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        image = Image.new('RGB', (240, 160), '#195254')
        draw = ImageDraw.Draw(image)
        for x in range(0, 240, 16): draw.rectangle((x, 0, x + 7, 160), fill='#ecbb61')
        self.image = self.root / 'image.png'; image.save(self.image)

    def tearDown(self): self.temp.cleanup()

    def project(self, resolution=(160, 200)):
        return Project(resolution=resolution, fps=12, background_music_enabled=False, panels=[Panel(str(self.image), str(self.image))],
                       render_settings={'image_video': image_video_settings({'mode': 'images', 'duration': 1, 'strength': 40})})

    def test_images_ignore_narration_and_use_slideshow_timing(self):
        project = self.project(); project.audio_path = 'missing.wav'
        project.panels += [Panel(str(self.image), str(self.image), start_time=12, end_time=19)]
        self.assertEqual(validate_render(project), [])
        self.assertEqual(panel_render_timeline(project), [(0, 0, 1), (1, 1, 2)])
        # Service model removes unused narration before preflight.
        project.audio_path = ''; project.background_music_enabled = False
        self.assertEqual(preflight(project)['exportIssues'], [])
        self.assertEqual(preview_resolution((1080, 1350)), (240, 300))
        self.assertEqual(preview_resolution((1080, 1080)), (240, 240))

    def test_music_marker_durations_drive_live_preview_and_export_timeline(self):
        project = self.project()
        project.background_music_duration = 4
        project.panels = [
            Panel(str(self.image), str(self.image), start_time=0, end_time=1.5),
            Panel(str(self.image), str(self.image), start_time=1.5, end_time=3, marker_time=None),
            Panel(str(self.image), str(self.image), start_time=3, end_time=4, marker_time=3),
        ]
        self.assertEqual(panel_render_timeline(project), [(0, 0, 1.5), (1, 1.5, 3), (2, 3, 4)])

    def test_settings_save_reload_undo_and_reject_invalid_values(self):
        path = self.root / 'project.json'; original = self.project().to_dict()
        original['render_settings']['other_setting'] = 17
        path.write_text(json.dumps(original), encoding='utf-8')
        session = ProjectSession(); session.open(str(path)); pid = session.summary['projectId']
        try:
            page = session.export_action(pid, 0, 'read', {})
            changes = {'settings': page['settings'], 'resolution': [1080, 1080], 'fps': 30,
                       'imageVideo': {**page['imageVideo'], 'speed': 2}}
            session.command(pid, 0, 'caption.settings', changes)
            self.assertEqual(session.store.data['render_settings']['other_setting'], 17)
            self.assertEqual(session.export_action(pid, session.store.revision, 'read', {})['imageVideo']['speed'], 2)
            session.history(pid, session.store.revision, 'undo')
            self.assertEqual(session.store.data['render_settings'], original['render_settings'])
            for bad in (float('nan'), 31, True):
                broken = copy.deepcopy(changes); broken['imageVideo']['duration'] = bad
                with self.assertRaises(ProjectReadError): session.command(pid, session.store.revision, 'caption.settings', broken)
            session.command(pid, session.store.revision, 'caption.settings', changes)
            session.save(pid, session.store.revision)
            session.open(str(path)); pid = session.summary['projectId']
            saved = session.export_action(pid, session.store.revision, 'read', {})
            self.assertEqual(saved['imageVideo'], changes['imageVideo'])
            self.assertEqual(saved['resolution'], [1080, 1080])
        finally: session.close()

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'), 'FFmpeg required')
    def test_real_silent_exports_have_correct_ratios_and_displace_the_entire_image(self):
        for resolution in ((180, 320), (160, 200), (160, 160)):
            with self.subTest(resolution=resolution):
                project = self.project(resolution)
                project.audio_path = 'missing.wav'
                output = self.root / f'{resolution[0]}x{resolution[1]}.mp4'
                render(project, str(output))
                info = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(output)]))
                self.assertEqual(len(info['streams']), 1)
                self.assertEqual((info['streams'][0]['width'], info['streams'][0]['height']), resolution)
                self.assertAlmostEqual(float(info['format']['duration']), 1, places=1)
                def frame(seconds):
                    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-ss', str(seconds), '-i', str(output), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
                    return Image.frombytes('RGB', resolution, raw)
                first, later = frame(0), frame(.75)
                w, h = resolution
                difference = ImageChops.difference(first, later)
                self.assertIsNotNone(difference.crop((0, 0, w, 8)).getbbox())
                # The copied-background overlay must move the center as well as edges.
                center = difference.crop((w//3, h//3, w*2//3, h*2//3))
                self.assertGreater(sum(ImageStat.Stat(center).mean) / 3, .5)

    @unittest.skipUnless(shutil.which('ffmpeg'), 'FFmpeg required')
    def test_disabled_overlay_leaves_a_sharp_full_frame_image(self):
        project = self.project((160, 200))
        project.render_settings['image_video']['turbulence'] = False
        output = self.root / 'off.mp4'; render(project, str(output))
        raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(output), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
        actual = Image.frombytes('RGB', project.resolution, raw)
        with Image.open(self.image) as source: expected = ImageOps.fit(source, project.resolution)
        difference = ImageChops.difference(actual, expected)
        self.assertLess(sum(ImageStat.Stat(difference).mean) / 3, 8)



if __name__ == '__main__': unittest.main()
