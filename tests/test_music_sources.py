import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from app.music_sources import inspect_oauth_client, verify_audio, youtube_video_id, prepare_editor_audio


class MusicSourceTests(unittest.TestCase):
    def test_one_canonical_recording(self):
        for url in ('aqz-KE-bpKQ', 'https://youtu.be/aqz-KE-bpKQ',
                    'https://www.youtube.com/watch?v=aqz-KE-bpKQ&list=ignored',
                    'https://www.youtube.com/shorts/aqz-KE-bpKQ'):
            self.assertEqual(youtube_video_id(url), 'aqz-KE-bpKQ')

    def test_reject_untrusted_or_ambiguous_input(self):
        for url in ('http://youtu.be/aqz-KE-bpKQ', 'https://youtube.com.evil.test/watch?v=aqz-KE-bpKQ',
                    'https://www.youtube.com/playlist?list=123',
                    'https://www.youtube.com/watch?v=aqz-KE-bpKQ&v=BaW_jenozKc',
                    'https://user@youtube.com/watch?v=aqz-KE-bpKQ'):
            with self.assertRaises(ValueError):
                youtube_video_id(url)

    def test_credential_result_contains_no_secrets(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'client.json'
            path.write_text(json.dumps({'installed': {'client_id': 'private-id', 'client_secret': 'private-secret',
                'auth_uri': 'https://accounts.google.com/o/oauth2/auth',
                'token_uri': 'https://oauth2.googleapis.com/token'}}))
            result = inspect_oauth_client(path)
            self.assertFalse(result['signedIn'])
            self.assertNotIn('private', json.dumps(result))
            path.write_text('{"web":{}}')
            with self.assertRaises(ValueError):
                inspect_oauth_client(path)

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'), 'FFmpeg required')
    def test_decode_evidence_and_corrupt_file(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'tone.wav'
            subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i',
                            'sine=frequency=440:duration=0.1', str(path)], check=True)
            result = verify_audio(path, shutil.which('ffprobe'), shutil.which('ffmpeg'))
            self.assertTrue(result['ready'] and result['fullDecodePassed'])
            path.write_bytes(b'not audio')
            with self.assertRaises(subprocess.CalledProcessError):
                verify_audio(path, shutil.which('ffprobe'), shutil.which('ffmpeg'))

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'), 'FFmpeg required')
    def test_download_container_is_accepted_by_real_editor_importer(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'download.webm'
            subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i',
                            'sine=frequency=440:duration=0.1', '-c:a', 'libopus', str(path)], check=True)
            result = prepare_editor_audio(path, Path(folder), shutil.which('ffprobe'), shutil.which('ffmpeg'))
            self.assertTrue(result['editorImportAccepted'])
            self.assertFalse(result['audioReencoded'])
            self.assertEqual(Path(result['path']).suffix, '.ogg')
            self.assertTrue(path.is_file())


if __name__ == '__main__':
    unittest.main()
