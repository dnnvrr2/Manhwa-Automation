"""Music feasibility helpers; not yet connected to the editor or project state."""
from __future__ import annotations

import hashlib
import json
import math
import re
import subprocess
from pathlib import Path
from urllib.parse import parse_qs, urlsplit


def youtube_video_id(value: str) -> str:
    if re.fullmatch(r'[A-Za-z0-9_-]{11}', value):
        return value
    url = urlsplit(value)
    if url.scheme != 'https' or url.username or url.password or url.port not in (None, 443):
        raise ValueError('Choose an HTTPS YouTube video URL or video ID.')
    host = (url.hostname or '').lower()
    if host == 'youtu.be':
        candidate = url.path.removeprefix('/') if url.path.count('/') == 1 else ''
    elif host in ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'):
        if url.path == '/watch':
            ids = parse_qs(url.query).get('v', [])
            candidate = ids[0] if len(ids) == 1 else ''
        else:
            match = re.fullmatch(r'/(?:shorts|embed)/([A-Za-z0-9_-]{11})', url.path)
            candidate = match[1] if match else ''
    else:
        candidate = ''
    if not re.fullmatch(r'[A-Za-z0-9_-]{11}', candidate):
        raise ValueError('Choose one YouTube video, not a playlist or another website.')
    return candidate


def inspect_oauth_client(path: Path) -> dict:
    """Return status only: never client IDs, secrets, redirect URIs or tokens."""
    data = json.loads(path.read_text(encoding='utf-8-sig'))
    installed = data.get('installed', {})
    if not isinstance(installed, dict) or not all(isinstance(installed.get(k), str) and installed[k]
            for k in ('client_id', 'client_secret', 'auth_uri', 'token_uri')):
        raise ValueError('Choose a Google Desktop app OAuth client JSON file.')
    if installed['auth_uri'] != 'https://accounts.google.com/o/oauth2/auth' or installed['token_uri'] != 'https://oauth2.googleapis.com/token':
        raise ValueError('OAuth client must use the standard Google authorization endpoints.')
    return {'type': 'desktop-oauth-client', 'validStructure': True, 'containsApiKey': False,
            'signedIn': False, 'note': 'Client registration alone does not authorize API requests.'}


def verify_audio(path: Path, ffprobe: str, ffmpeg: str) -> dict:
    """A file is ready only after probing and a successful complete audio decode."""
    if not path.is_file() or not 0 < path.stat().st_size <= 200 * 1024**2:
        raise ValueError('Audio must exist, be nonempty and be at most 200 MiB.')
    flags = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
    result = subprocess.run([ffprobe, '-v', 'error', '-show_entries',
        'format=duration:stream=codec_type,codec_name,sample_rate,channels', '-of', 'json', str(path)],
        capture_output=True, text=True, check=True, timeout=30, creationflags=flags)
    info = json.loads(result.stdout)
    streams = [s for s in info.get('streams', []) if s.get('codec_type') == 'audio']
    duration = float(info.get('format', {}).get('duration', 0))
    if not streams or not math.isfinite(duration) or not 0 < duration <= 1200:
        raise ValueError('Audio must contain a playable stream lasting at most 20 minutes.')
    subprocess.run([ffmpeg, '-v', 'error', '-xerror', '-i', str(path), '-map', '0:a:0', '-f', 'null', '-'],
        capture_output=True, check=True, timeout=180, creationflags=flags)
    sha = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            sha.update(chunk)
    stream = streams[0]
    return {'ready': True, 'durationSeconds': duration, 'bytes': path.stat().st_size,
            'codec': stream.get('codec_name'), 'sampleRate': stream.get('sample_rate'),
            'channels': stream.get('channels'), 'sha256': sha.hexdigest(), 'fullDecodePassed': True}


def prepare_editor_audio(source: Path, directory: Path, ffprobe: str, ffmpeg: str) -> dict:
    """Prove compatibility with the existing importer without mutating a project."""
    from app.service.story import imported_audio
    from .service.documents import ProjectReadError
    evidence = verify_audio(source, ffprobe, ffmpeg)
    try:
        imported_audio(str(source))
        return {**evidence, 'path': str(source.resolve()), 'editorImportAccepted': True, 'converted': False}
    except ProjectReadError:
        pass
    # YouTube Opus commonly arrives in WebM, which the current editor rejects.
    # Remux supported codecs; use lossless FLAC for other decodable audio.
    codec = evidence['codec']
    extension = '.ogg' if codec in ('opus', 'vorbis') else '.m4a' if codec == 'aac' else '.flac'
    from uuid import uuid4
    directory.mkdir(parents=True, exist_ok=True)
    output = directory / ('editor-' + uuid4().hex + extension)
    subprocess.run([ffmpeg, '-v', 'error', '-nostdin', '-n', '-i', str(source), '-map', '0:a:0',
                    '-vn', '-c:a', 'copy' if extension != '.flac' else 'flac', str(output)],
                   capture_output=True, check=True, timeout=180,
                   creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    verified = verify_audio(output, ffprobe, ffmpeg)
    imported_audio(str(output))
    return {**verified, 'path': str(output.resolve()), 'editorImportAccepted': True,
            'converted': True, 'audioReencoded': extension == '.flac'}
