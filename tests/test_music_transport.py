import json
from pathlib import Path
import tempfile
import unittest
from app.service.music_library import MusicLibrary

class MusicTransportTests(unittest.TestCase):
    def test_unicode_download_titles_keep_library_pages_under_json_limit(self):
        with tempfile.TemporaryDirectory() as work:
            library=MusicLibrary(Path(work))
            for index in range(40):
                asset=f'{index:064x}';folder=library.assets/asset;folder.mkdir()
                (folder/'audio.mp3').write_bytes(b'x')
                (folder/'asset.json').write_text(json.dumps(dict(assetId=asset,sha256=asset,videoId='abcdefghijk',
                    title='\U0001f600'*300,filename='audio.mp3',bytes=1,durationSeconds=1)),encoding='utf-8')
            first=library.list(0,40)
            self.assertGreater(len(first['items']),0);self.assertLess(len(first['items']),40)
            self.assertLess(len(json.dumps(first,ensure_ascii=True).encode()),60000)
            second=library.list(len(first['items']),40)
            self.assertEqual(second['total'],40)
            self.assertNotEqual(first['items'][0]['assetId'],second['items'][0]['assetId'])

if __name__=='__main__':unittest.main()
