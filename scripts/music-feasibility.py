r"""Run M1 source checks. No project edits or persistent OAuth tokens.

Examples:
  .venv\Scripts\python scripts/music-feasibility.py --audio output/music-feasibility/test-audio.webm
  .venv\Scripts\python scripts/music-feasibility.py --video aqz-KE-bpKQ --download
  Add --oauth-client PATH --authorize to open Google read-only consent and check API metadata.
"""
from __future__ import annotations

import argparse
import importlib.metadata
import json
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.music_sources import inspect_oauth_client, verify_audio, youtube_video_id, prepare_editor_audio


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--oauth-client', type=Path)
    parser.add_argument('--authorize', action='store_true')
    parser.add_argument('--video', default='aqz-KE-bpKQ')
    parser.add_argument('--download', action='store_true')
    parser.add_argument('--audio', type=Path)
    parser.add_argument('--prepare-import', action='store_true')
    parser.add_argument('--output', type=Path, default=Path('output/music-feasibility'))
    args = parser.parse_args()
    video = youtube_video_id(args.video)
    args.output.mkdir(parents=True, exist_ok=True)
    report = {'checkedAtUtc': datetime.now(timezone.utc).isoformat(), 'videoId': video,
              'projectChanged': False, 'tokensPersisted': False}
    failure = False
    tools = {name: shutil.which(name) for name in ('ffmpeg', 'ffprobe', 'node')}
    report['tools'] = {name: bool(path) for name, path in tools.items()}
    try:
        report['ytDlpVersion'] = importlib.metadata.version('yt-dlp')
        report['ytDlpEjsVersion'] = importlib.metadata.version('yt-dlp-ejs')
        if args.oauth_client:
            report['credential'] = inspect_oauth_client(args.oauth_client)
        if args.authorize:
            if not args.oauth_client:
                raise ValueError('--authorize requires --oauth-client.')
            from google_auth_oauthlib.flow import InstalledAppFlow
            from google.auth.transport.requests import AuthorizedSession
            flow = InstalledAppFlow.from_client_secrets_file(str(args.oauth_client),
                ['https://www.googleapis.com/auth/youtube.readonly'], autogenerate_code_verifier=True)
            print('Complete Google sign-in in your browser. Requesting read-only YouTube access.', flush=True)
            credentials = flow.run_local_server(host='127.0.0.1', port=0, open_browser=True,
                timeout_seconds=180, authorization_prompt_message='',
                success_message='YouTube read-only check authorized. You can close this tab.',
                access_type='online')
            report['credential']['signedIn'] = True
            with AuthorizedSession(credentials) as session:
                response = session.get('https://www.googleapis.com/youtube/v3/videos',
                    params={'part': 'snippet,contentDetails,status', 'id': video}, timeout=30)
                report['metadataHttpStatus'] = response.status_code
                if response.ok:
                    report['metadata'] = [{'videoId': item['id'], 'title': item['snippet']['title'],
                        'duration': item['contentDetails']['duration']} for item in response.json().get('items', [])]
                else:
                    report['metadataErrorReasons'] = [e.get('reason') for e in response.json().get('error', {}).get('errors', [])]
                    failure = True
        source = args.audio
        if args.download:
            if not all(tools.values()):
                raise ValueError('FFmpeg, ffprobe and Node must be available before the download check.')
            # Unique staging directory avoids accepting a stale pre-existing output.
            from uuid import uuid4
            staging = args.output / ('job-' + uuid4().hex)
            staging.mkdir()
            command = [sys.executable, '-m', 'yt_dlp', '--ignore-config', '--no-plugin-dirs',
                '--no-playlist', '--js-runtimes', 'node:' + tools['node'], '--no-remote-components',
                '--socket-timeout', '15', '--retries', '1', '--fragment-retries', '1',
                '--max-filesize', '200M', '--match-filters', 'duration <= 1200 & !is_live',
                '-f', 'bestaudio', '-o', str(staging / (video + '.%(ext)s')),
                'https://www.youtube.com/watch?v=' + video]
            subprocess.run(command, check=True, timeout=180,
                creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            sources = [p for p in staging.iterdir() if p.suffix not in ('.part', '.ytdl')]
            if len(sources) != 1:
                raise ValueError('Download did not produce exactly one complete audio file.')
            source = sources[0]
        if source:
            if not tools['ffmpeg'] or not tools['ffprobe']:
                raise ValueError('FFmpeg and ffprobe are required to verify audio.')
            report['audio'] = verify_audio(source, tools['ffprobe'], tools['ffmpeg'])
            report['audio']['path'] = str(source.resolve())
            if args.download or args.prepare_import:
                report['editorAudio'] = prepare_editor_audio(source, args.output, tools['ffprobe'], tools['ffmpeg'])
    except Exception as error:
        # Do not serialize exception text: OAuth/request errors may contain credentials.
        waiting_for_sign_in = args.authorize and not report.get('credential', {}).get('signedIn')
        report['error'] = {'type': type(error).__name__,
                           'message': ('Google sign-in did not complete. Rerun --authorize and finish browser consent.'
                                       if waiting_for_sign_in else
                                       'Check failed. No project was changed and no OAuth token was saved.')}
        failure = True
    destination = args.output / ('report-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ') + '.json')
    destination.write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps(report, indent=2))
    print('Report:', destination.resolve())
    return int(failure)


if __name__ == '__main__':
    raise SystemExit(main())
