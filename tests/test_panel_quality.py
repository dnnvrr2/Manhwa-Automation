import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
from PIL import Image, ImageDraw, ImageFilter
from app.service.panel_quality import image_quality
from app.service.projects import ProjectSession, ProjectReadError


class PanelQualityTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='manhwa-quality-')
        self.root = Path(self.tmp.name)
        self.sharp = Image.new('RGB', (1080, 1920), 'white')
        draw = ImageDraw.Draw(self.sharp)
        for y in range(0, 1920, 100):
            for x in range(0, 1080, 100): draw.rectangle((x, y, x + 50, y + 50), fill='black')
        self.sharp.save(self.root / 'sharp.png')
        self.sharp.resize((240, 426)).save(self.root / 'small.png')
        self.sharp.filter(ImageFilter.GaussianBlur(12)).save(self.root / 'blur.png')
        Image.new('RGB', (1080, 1920), 'white').save(self.root / 'flat.png')
        self.file = self.root / 'project.json'
        self.file.write_text(json.dumps({'name': 'Quality', 'resolution': [1080, 1920], 'panels': [
            {'path': name} for name in ('sharp.png', 'small.png', 'blur.png', 'flat.png', 'missing.png')]}))
        self.original = {p.name: p.read_bytes() for p in self.root.iterdir() if p.is_file()}
        self.session = ProjectSession()
        self.id = self.session.open(str(self.file))['projectId']

    def tearDown(self):
        self.session.close(); self.sharp.close(); self.tmp.cleanup()

    def scan(self):
        self.session.upscale_action(self.id, self.session.store.revision, 'scan-quality', {})
        self.session.panel_quality.worker.join(timeout=10)
        job = self.session.panel_quality.snapshot()
        self.assertEqual(job['state'], 'ready', job)
        return job

    def test_selects_small_and_strongly_blurred_but_not_sharp_or_flat(self):
        job = self.scan()
        self.assertEqual(job['indices'], [1, 2])
        self.assertEqual((job['lowResolution'], job['blurry'], job['skipped']), (1, 1, 1))
        self.assertEqual(self.session.store.revision, 0)
        self.assertFalse(self.session.store.dirty)
        for name, data in self.original.items(): self.assertEqual((self.root / name).read_bytes(), data)

    def test_uses_current_crop_and_project_output_size(self):
        self.session.command(self.id, 0, 'panel.crop', {'index': 0, 'rect': [0, 0, .2, .2]})
        self.assertIn(0, self.scan()['indices'])
        with Image.open(self.root / 'small.png') as small:
            self.assertEqual(image_quality(small, (240, 426)), (False, False))

    def test_no_matches_and_duplicate_images(self):
        self.session.panels = [self.session.panels[0], self.session.panels[3]]
        self.assertEqual(self.scan()['indices'], [])
        self.session.panels = [self.session.build_snapshot(self.session.store.data, self.file)[1][1]] * 3
        self.assertEqual(self.scan()['indices'], [0, 1, 2])

    def test_stale_scan_is_rejected_after_project_edit(self):
        job = self.scan()
        self.session.command(self.id, 0, 'project.rename', {'name': 'Changed'})
        with self.assertRaises(ProjectReadError):
            self.session.upscale_action(self.id, 1, 'quality-status', {'jobId': job['jobId']})

    def test_cancel_never_returns_a_selection(self):
        entered = threading.Event(); release = threading.Event()
        def slow(*args):
            entered.set(); release.wait(timeout=2)
            return True, False
        with patch('app.service.panel_quality.image_quality', side_effect=slow):
            job = self.session.upscale_action(self.id, 0, 'scan-quality', {})
            self.assertTrue(entered.wait(timeout=2))
            self.session.panel_quality.cancel.set(); release.set()
            self.session.panel_quality.worker.join(timeout=3)
        result = self.session.upscale_action(self.id, 0, 'cancel-quality', {'jobId': job['jobId']})
        self.assertEqual(result['state'], 'cancelled'); self.assertEqual(result['indices'], [])

    def test_selection_limit_keeps_result_transport_bounded(self):
        self.session.panels = [self.session.panels[1]] * 1100
        job = self.scan()
        self.assertEqual(job['flagged'], 1100)
        self.assertEqual(job['indices'], list(range(1000)))
        self.assertLess(len(json.dumps(job)), 16000)

    def test_invalid_request_and_empty_project(self):
        with self.assertRaises(ProjectReadError): self.session.upscale_action(self.id, 0, 'scan-quality', {'path': 'private.png'})
        self.session.panels = []
        with self.assertRaises(ProjectReadError): self.session.upscale_action(self.id, 0, 'scan-quality', {})


if __name__ == '__main__': unittest.main()
