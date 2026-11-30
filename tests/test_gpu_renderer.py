import json
from pathlib import Path
import tempfile
import threading
import unittest
from multiprocessing.shared_memory import SharedMemory
from unittest.mock import patch
from PIL import Image, ImageDraw, ImageChops, ImageStat
from app.alight import EffectWorker
from app.models import Project, Panel
from app.renderer import render


class GpuRendererTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.source = Path(self.temp.name)/'card.png'
        image = Image.new('RGB', (193, 117), '#154671')
        draw = ImageDraw.Draw(image)
        for x in range(0, 193, 7):
            draw.rectangle((x, 10, x+3, 95), fill=(x%255, 225, 61))
        image.save(self.source)
        self.settings = {'turbulence': True, 'strength': 100, 'speed': 3}

    def tearDown(self):
        self.temp.cleanup()

    def test_hardware_sampling_matches_cpu_at_edges_and_size_changes(self):
        with EffectWorker('cpu') as cpu, EffectWorker('gpu') as gpu:
            for width, height, seconds in ((181, 183, 0), (1080, 1350, .25), (1080, 1920, 27.99)):
                a = cpu.frame(self.source, width, height, seconds, self.settings)
                b = gpu.frame(self.source, width, height, seconds, self.settings)
                diff = ImageChops.difference(Image.frombytes('RGB', (width, height), a), Image.frombytes('RGB', (width, height), b))
                self.assertLess(sum(ImageStat.Stat(diff).mean)/3, .1)
                self.assertLessEqual(max(high for low, high in diff.getextrema()), 1)
            info = json.loads(gpu.gpu.exchange('I\n'))
            self.assertNotIn('software', info['GL_RENDERER'].lower())
            self.assertEqual(gpu.backend_name, 'gpu')
            java, gl = gpu.process, gpu.gpu.process
            shared_name = gpu.gpu.shared.name
        self.assertIsNotNone(java.poll()); self.assertIsNotNone(gl.poll())
        with self.assertRaises(FileNotFoundError):
            SharedMemory(name=shared_name)

    def test_effect_bypass_source_switch_and_cached_cancellation(self):
        with EffectWorker('cpu') as cpu, EffectWorker('gpu') as gpu:
            for source in (self.source, self.source):
                settings = {**self.settings, 'strength': 0}
                self.assertEqual(cpu.frame(source, 181, 183, 0, settings), gpu.frame(source, 181, 183, 0, settings))
            cancelled = threading.Event(); cancelled.set()
            with self.assertRaisesRegex(RuntimeError, 'cancelled'):
                gpu.frame(self.source, 181, 183, 0, settings, cancelled)
            with self.assertRaises(ValueError):
                gpu.frame(self.source, 181, 183, float('nan'), settings)

    def test_auto_falls_back_on_gpu_failure_and_strict_gpu_reports_error(self):
        with patch('app.alight.GpuProcess', side_effect=RuntimeError('GPU unavailable')):
            with EffectWorker('auto') as auto, EffectWorker('cpu') as cpu:
                actual = auto.frame(self.source, 181, 183, .25, self.settings)
                self.assertEqual(actual, cpu.frame(self.source, 181, 183, .25, self.settings))
                self.assertEqual(auto.backend_name, 'cpu')
                self.assertEqual(auto.gpu_error, 'GPU unavailable')
            with EffectWorker('gpu') as strict:
                with self.assertRaisesRegex(RuntimeError, 'GPU unavailable'):
                    strict.frame(self.source, 181, 183, .25, self.settings)

    def test_panel_jobs_reuse_bounded_workers_and_close_both_processes(self):
        workers = []
        def create():
            worker = EffectWorker('gpu'); workers.append(worker); return worker
        model = Project(name='GPU pool', resolution=(180, 180), fps=4,
            panels=[Panel(str(self.source), str(self.source)) for _ in range(5)],
            background_music_enabled=False, render_settings={'image_video': {
                'mode': 'images', 'duration': .5, **self.settings}})
        with patch('app.renderer.EffectWorker', side_effect=create):
            render(model, str(Path(self.temp.name)/'pooled.mp4'))
        self.assertGreaterEqual(len(workers), 1)
        self.assertLessEqual(len(workers), 2)
        for worker in workers:
            self.assertIsNone(worker.process)
            self.assertIsNone(worker.gpu)
