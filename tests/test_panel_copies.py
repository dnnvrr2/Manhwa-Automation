from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from uuid import UUID
from PIL import Image

from app.service.projects import ProjectSession, ProjectReadError
from app.service.panel_copies import PanelCopyJobs
from app.service.panel_edits import source_image


class PanelCopyTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='manhwa-copies-')
        self.root = Path(self.tmp.name)
        for name, color in (('red', 'red'), ('crop', 'blue')): Image.new('RGB', (20, 30), color).save(self.root / (name + '.png'))
        self.project = self.root / 'project.json'
        self.project.write_text(json.dumps({'name': 'Copy', 'panels': [{'path': 'red.png'}, {'path': 'red.png', 'crop_path': 'crop.png'}]}))
        self.session = ProjectSession(); self.summary = self.session.open(str(self.project))
        self.id = self.summary['projectId']
        self.originals = {p.name: p.read_bytes() for p in self.root.iterdir() if p.is_file()}

    def tearDown(self):
        self.session.close(); self.tmp.cleanup()

    def start(self): return self.session.panel_copies(self.id, self.session.store.revision, 'start', {'directory': str(self.root)})

    def finished(self):
        until = time.monotonic() + 5
        while self.session.copies.snapshot()['state'] == 'copying':
            if time.monotonic() > until: self.fail('Copy did not finish')
            time.sleep(.01)
        self.session.copies.worker.join(timeout=2)
        return self.session.copies.snapshot()

    def assert_originals(self):
        for name, raw in self.originals.items(): self.assertEqual((self.root / name).read_bytes(), raw)
        self.assertEqual(self.session.store.revision, 0)

    def test_numbered_copies_use_current_order_and_crops_without_project_edits(self):
        self.start(); job = self.finished(); self.assertEqual(job['state'], 'ready', job['message'])
        folder = Path(job['folderPath'])
        self.assertEqual((folder / '001.png').read_bytes(), self.originals['red.png'])
        self.assertEqual((folder / '002.png').read_bytes(), self.originals['crop.png'])
        entries = json.loads((folder / 'copies.json').read_text())['panels']
        self.assertTrue(entries[1]['cropped'])
        self.assertEqual(entries[0]['sha256'], hashlib.sha256(self.originals['red.png']).hexdigest())
        self.assertFalse(self.session.store.dirty); self.assert_originals()

    def test_missing_crop_is_rejected_before_creating_output(self):
        self.session.store.data['panels'][1]['crop_path'] = 'absent.png'; self.session.sync()
        with self.assertRaises(ProjectReadError): self.start()
        self.assertFalse(list(self.root.glob('.manhwa-copy-*')))

    def test_invalid_image_cleans_temporary_files(self):
        (self.root / 'red.png').write_text('invalid image')
        self.start(); job = self.finished()
        self.assertEqual(job['state'], 'error'); self.assertEqual(job['folderPath'], '')
        self.assertFalse(list(self.root.glob('.manhwa-copy-*'))); self.assertFalse(list(self.root.glob('Numbered panels-*')))

    def test_cancel_reaps_worker_and_removes_only_its_stage(self):
        entered = threading.Event(); release = threading.Event()
        @contextmanager
        def waiting(path):
            entered.set(); release.wait(3)
            with source_image(path) as image: yield image
        with patch('app.service.panel_copies.source_image', waiting):
            job = self.start(); self.assertTrue(entered.wait(1))
            result = []
            thread = threading.Thread(target=lambda: result.append(self.session.panel_copies(self.id, 0, 'cancel', {'jobId': job['jobId']})))
            thread.start(); self.assertTrue(self.session.copies.cancel.wait(1)); release.set(); thread.join(3)
        self.assertEqual(result[0]['state'], 'cancelled'); self.assertFalse(self.session.copies.worker.is_alive())
        self.assertFalse(list(self.root.glob('.manhwa-copy-*'))); self.assert_originals()

    def test_new_revision_rejects_old_copy_and_keeps_completed_files(self):
        self.start(); job = self.finished(); folder = Path(job['folderPath'])
        self.session.command(self.id, 0, 'project.rename', {'name': 'Changed'})
        with self.assertRaises(ProjectReadError): self.session.panel_copies(self.id, 1, 'status', {'jobId': job['jobId']})
        self.assertTrue((folder / '001.png').exists())

    def test_size_and_count_limits_prevent_partial_output(self):
        with patch.object(PanelCopyJobs, 'MAX_BYTES', 1):
            with self.assertRaises(ProjectReadError): self.start()
        self.session.panels *= 251
        with self.assertRaises(ProjectReadError): self.start()
        self.assertFalse(list(self.root.glob('.manhwa-copy-*')))

    def test_existing_destination_is_preserved(self):
        existing = self.root / 'Numbered panels-00000000'; existing.mkdir(); (existing / 'keep.txt').write_text('keep')
        with patch('app.service.panel_copies.uuid4', return_value=UUID(int=0)):
            self.start(); self.assertEqual(self.finished()['state'], 'error')
        self.assertEqual((existing / 'keep.txt').read_text(), 'keep'); self.assertFalse(list(self.root.glob('.manhwa-copy-*')))
        self.assert_originals()

    def test_source_changed_after_its_copy_prevents_final_publication(self):
        @contextmanager
        def external_change(path):
            if path.name == 'crop.png':
                (self.root / 'red.png').write_bytes(self.originals['red.png'] + b'changed externally')
            with source_image(path) as image: yield image
        with patch('app.service.panel_copies.source_image', external_change):
            self.start(); self.assertEqual(self.finished()['state'], 'error')
        self.assertFalse(list(self.root.glob('Numbered panels-*'))); self.assertFalse(list(self.root.glob('.manhwa-copy-*')))
        self.assertEqual(self.project.read_bytes(), self.originals['project.json'])
