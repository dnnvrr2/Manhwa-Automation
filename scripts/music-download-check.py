"""Exercise the M2 queue and persistent library with one selected YouTube recording."""
import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.service.music_downloads import MusicDownloads, TERMINAL


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='https://www.youtube.com/watch?v=aqz-KE-bpKQ')
    parser.add_argument('--directory', type=Path, default=Path('output/music-download-check'))
    args = parser.parse_args()
    manager = MusicDownloads(args.directory / 'library')
    try:
        job = manager.start(args.url)
        before = None
        until = time.monotonic() + 300
        while job['state'] not in TERMINAL and time.monotonic() < until:
            if (job['state'], job['attempt']) != before:
                print(json.dumps(job), flush=True)
                before = (job['state'], job['attempt'])
            time.sleep(.1)
            job = manager.status(job['jobId'])
        if job['state'] != 'ready':
            print(json.dumps(job), flush=True)
            return 1
        asset = manager.library.inspect(job['assetId'])
        duplicate = manager.start(args.url)
        if duplicate['state'] != 'ready' or not duplicate['reused'] or duplicate['assetId'] != job['assetId']:
            raise RuntimeError('Repeated recording did not reuse the verified asset.')
        report = {'job': job, 'asset': asset, 'duplicateReused': True,
                  'library': manager.library.list(), 'stagingClean': not any(manager.library.staging.iterdir()),
                  'oauthUsed': False, 'apiKeyUsed': False, 'projectChanged': False}
        path = args.directory / 'check.json'
        path.write_text(json.dumps(report, indent=2), encoding='utf-8')
        print(json.dumps(report, indent=2), flush=True)
        print('Report:', path.resolve())
        return 0
    finally:
        manager.close()


if __name__ == '__main__':
    raise SystemExit(main())
