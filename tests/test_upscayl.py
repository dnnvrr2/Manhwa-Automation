import json
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
from PIL import Image
from app.service.projects import ProjectSession, ProjectReadError
from app.service.upscayl import UpscaylJobs


class UpscaylTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='manhwa-upscayl-test-')
        self.root = Path(self.tmp.name)
        Image.new('RGB', (16, 24), 'red').save(self.root / 'panel.png')
        self.original = (self.root / 'panel.png').read_bytes()
        self.file = self.root / 'project.json'
        self.file.write_text(json.dumps({'name': 'Upscayl', 'panels': [
            {'path': 'panel.png', 'original_file': 'panel.png', 'start_time': 0, 'end_time': 2},
            {'path': 'panel.png', 'original_file': 'panel.png', 'start_time': 2, 'end_time': 4}]}))
        self.session = ProjectSession()
        self.session.upscayl = UpscaylJobs(self.root / 'settings.json')
        self.session.open(str(self.file))
        self.id = self.session.store.project_id
        self.config = {'kind': 'upscayl-config', 'executable': 'fake-engine', 'modelsPath': str(self.root),
                       'models': ['digital-art-4x'], 'model': 'digital-art-4x', 'scale': 2, 'available': True}

    def tearDown(self):
        self.session.close(); self.tmp.cleanup()

    def action(self, action, changes):
        return self.session.upscale_action(self.id, self.session.store.revision, action, changes)

    def finish(self):
        self.session.upscayl.worker.join(timeout=5)
        job = self.session.upscayl.snapshot()
        self.assertNotEqual(job['state'], 'running')
        return job

    @staticmethod
    def engine(args, **kwargs):
        with Image.open(args[args.index('-i') + 1]) as image:
            scale = int(args[args.index('-s') + 1])
            image.resize((image.width * scale, image.height * scale)).save(args[args.index('-o') + 1])
        class Process:
            returncode = 0
            def poll(self): return 0
            def wait(self, **kwargs): return 0
        return Process()

    def start(self, selection):
        with patch.object(self.session.upscayl, 'config', return_value=self.config), patch('app.service.upscayl.subprocess.Popen', side_effect=self.engine):
            self.action('start', {'selection': selection, 'model': 'digital-art-4x', 'scale': 2})
            return self.finish()

    def test_selected_apply_undo_redo_and_original_bytes(self):
        job = self.start([1]); self.assertEqual(job['state'], 'ready', job)
        self.assertEqual(self.session.store.revision, 0)
        self.action('apply', {'jobId': job['jobId']})
        self.assertEqual(self.session.store.data['panels'][0]['path'], 'panel.png')
        output = self.session.store.data['panels'][1]['path']
        with Image.open(output) as image: self.assertEqual(image.size, (32, 48))
        self.assertEqual(self.session.store.data['panels'][1]['start_time'], 2)
        self.assertEqual(self.session.panels[1]['label'], 'panel.png')
        self.session.history(self.id, 1, 'undo')
        self.assertEqual(self.session.store.data['panels'][1]['path'], 'panel.png')
        self.session.history(self.id, 2, 'redo')
        self.assertEqual(self.session.store.data['panels'][1]['path'], output)
        self.assertEqual((self.root / 'panel.png').read_bytes(), self.original)

    def test_all_preserves_crops_and_save_as_reopens(self):
        self.session.command(self.id, 0, 'panel.crop', {'index': 0, 'rect': [0, 0, .5, .5]})
        job = self.start('all'); self.assertEqual(job['state'], 'ready', job)
        self.action('apply', {'jobId': job['jobId']})
        panels = self.session.store.data['panels']
        with Image.open(panels[0]['crop_path']) as image: self.assertEqual(image.size, (16, 24))
        with Image.open(panels[1]['path']) as image: self.assertEqual(image.size, (32, 48))
        elsewhere = self.root / 'elsewhere'; elsewhere.mkdir()
        self.session.save(self.id, 2, str(elsewhere / 'saved.json'))
        self.session.open(str(elsewhere / 'saved.json'))
        self.assertFalse(any(p['issue'] for p in self.session.panels))

    def test_stale_job_cannot_apply(self):
        job = self.start([0])
        self.session.command(self.id, 0, 'project.rename', {'name': 'Later'})
        with self.assertRaises(ProjectReadError): self.action('apply', {'jobId': job['jobId']})
        self.assertEqual(self.session.store.data['panels'][0]['path'], 'panel.png')

    def test_invalid_models_selection_and_scale_are_rejected(self):
        with patch.object(self.session.upscayl, 'config', return_value=self.config):
            for params in ({'selection': [0,0], 'model': 'digital-art-4x', 'scale': 2},
                           {'selection': [0], 'model': '../bad', 'scale': 2},
                           {'selection': [0], 'model': 'digital-art-4x', 'scale': True}):
                with self.assertRaises(ProjectReadError): self.action('start', params)

    def test_engine_failure_is_atomic_and_cleans_up(self):
        with patch.object(self.session.upscayl, 'config', return_value=self.config), patch('app.service.upscayl.subprocess.Popen', side_effect=OSError('GPU unavailable')):
            self.action('start', {'selection': 'all', 'model': 'digital-art-4x', 'scale': 2})
            self.assertEqual(self.finish()['state'], 'error')
        self.assertEqual(self.session.store.revision, 0)
        self.assertFalse(list(self.root.glob('.manhwa-upscayl-*')))

    def test_cancel_kills_child_and_keeps_project(self):
        class Process:
            returncode = None
            def poll(self): return self.returncode
            def kill(self): self.returncode = -1
            def wait(self, **kwargs): return self.returncode
        process = Process()
        with patch.object(self.session.upscayl, 'config', return_value=self.config), patch('app.service.upscayl.subprocess.Popen', return_value=process):
            job = self.action('start', {'selection': [0], 'model': 'digital-art-4x', 'scale': 2})
            time.sleep(.03)
            self.action('cancel', {'jobId': job['jobId']})
            self.assertEqual(self.finish()['state'], 'cancelled')
        self.assertEqual(self.session.store.revision, 0)
        self.assertFalse(list(self.root.glob('.manhwa-upscayl-*')))


if __name__ == '__main__': unittest.main()
