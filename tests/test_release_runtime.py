import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('release_runtime_verifier', Path(__file__).resolve().parents[1] / 'scripts/verify-release-runtime.py')
runtime_verifier = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runtime_verifier)


class ReleaseRuntimeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.runtime = self.root / 'build/release-runtime'
        self.runtime.mkdir(parents=True)
        (self.root / 'scripts').mkdir()
        self.lock = {}
        for name, version in [('python', '3.13.16'), ('ffmpeg', '9.0.2')]:
            archive = self.runtime / f'{name}.zip'
            archive.write_bytes(name.encode())
            self.lock[name] = {'version': version, 'sha256': runtime_verifier.sha256(archive)}
        (self.root / 'scripts/release-runtime-lock.json').write_text(json.dumps(self.lock))
        self.tool = self.runtime / 'ffmpeg/bin/ffmpeg.exe'
        self.tool.parent.mkdir(parents=True)
        self.tool.write_bytes(b'verified-tool')
        self.receipt = {'lock': self.lock, 'files': [{'path': 'ffmpeg/bin/ffmpeg.exe', 'bytes': self.tool.stat().st_size, 'sha256': runtime_verifier.sha256(self.tool)}]}
        self.write_receipt()
        python = self.root / 'build/release-engine-venv/Scripts/python.exe'
        python.parent.mkdir(parents=True)
        python.write_bytes(b'fixture')
        (python.parent.parent / 'pyvenv.cfg').write_text('include-system-site-packages = false\n')
        (self.root / 'requirements-engine.txt').write_text('Pillow==12.3.0\n')
        (self.root / 'requirements-release-build.txt').write_text('Pillow==12.3.0\n')
        self.probe = {'python': '3.13.16', 'base': str(self.runtime / 'python'), 'packages': {'Pillow': '12.3.0'}, 'systemSitePackages': False}

    def tearDown(self):
        self.temp.cleanup()

    def write_receipt(self):
        (self.runtime / 'runtime-receipt.json').write_text(json.dumps(self.receipt))

    def run_verifier(self):
        with patch.object(runtime_verifier.subprocess, 'check_output', side_effect=[json.dumps(self.probe), 'ffmpeg version 9.0.2-test\n']):
            return runtime_verifier.verify(self.root)

    def test_pinned_runtime_produces_build_receipt(self):
        self.assertEqual(self.run_verifier()['components']['python'], '3.13.16')
        self.assertTrue((self.root / 'build/release-runtime-verified.json').is_file())

    def test_archive_and_extracted_file_tampering_stop_packaging(self):
        for target in [self.runtime / 'python.zip', self.tool]:
            original = target.read_bytes()
            try:
                target.write_bytes(b'changed')
                with self.assertRaisesRegex(ValueError, 'changed'):
                    self.run_verifier()
            finally:
                target.write_bytes(original)

    def test_receipt_path_cannot_escape_runtime(self):
        self.receipt['files'][0]['path'] = '../outside.exe'
        self.write_receipt()
        with self.assertRaisesRegex(ValueError, 'Unsafe'):
            self.run_verifier()

    def test_wrong_or_system_interpreter_and_dependency_pins_stop_packaging(self):
        config = self.root / 'build/release-engine-venv/pyvenv.cfg'
        config.write_text('include-system-site-packages = true\n')
        with self.assertRaisesRegex(ValueError, 'exclude system'):
            self.run_verifier()
        config.write_text('include-system-site-packages = false\n')
        for change in [{'python': '3.13.1'}, {'systemSitePackages': True}, {'base': str(self.root)}, {'packages': {'Pillow': '11.3.0'}}]:
            before = dict(self.probe)
            try:
                self.probe.update(change)
                with self.assertRaises(ValueError):
                    self.run_verifier()
            finally:
                self.probe = before
