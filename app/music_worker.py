"""YoutubeExplode stream fetch plus upstream youtube-mp3-downloader MP3 encoding."""
from __future__ import annotations

import json
import os
import sys
import subprocess
from pathlib import Path

from .music_sources import youtube_video_id, prepare_editor_audio

MAX_BYTES = 200 * 1024**2


def emit(stage, **fields):
    print(json.dumps({'stage': stage, **fields}, allow_nan=False), flush=True)


def main():
    child = None
    try:
        request = json.loads(sys.stdin.readline(16384))
        video = youtube_video_id(request['videoId'])
        directory = Path(request['directory']).resolve()
        emit('resolving')
        child = subprocess.Popen([request['resolver']], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        child.stdin.write(json.dumps({'videoId':video,'directory':str(directory)}).encode()+b'\n');child.stdin.close()
        metadata = None
        for line in child.stdout:
            if len(line)>65536: raise ValueError('WORKER_FAILED')
            event=json.loads(line)
            if event.get('stage')=='downloaded': metadata=event
            elif event.get('stage')=='error': raise ValueError(event.get('code','SOURCE_UNAVAILABLE'))
            elif event.get('stage')=='downloading': emit('downloading',downloadedBytes=event.get('downloadedBytes',0),totalBytes=event.get('totalBytes'))
        child.stdout.close()
        if child.wait(timeout=5) or metadata is None: raise ValueError('SOURCE_UNAVAILABLE')
        source=directory/'source.media'
        if not source.is_file() or source.stat().st_size>MAX_BYTES: raise ValueError('TRACK_SIZE_LIMIT')
        prepared={'sourcePath':str(source), 'videoDetails':{'title':str(metadata.get('title','Music'))[:300],'thumbnail':None},
                  'formats':[{'audioBitrate':192}]}
        emit('validating')
        payload = {'videoId':video, 'directory':str(directory), 'ffmpeg':str(Path(request['ffmpeg']).resolve()), 'info':prepared}
        command = [request['node'], request['downloader']]
        child = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        child.stdin.write(json.dumps(payload).encode()+b'\n');child.stdin.close()
        encoded=False
        for line in child.stdout:
            if len(line)>65536: child.kill();raise ValueError('WORKER_FAILED')
            event=json.loads(line)
            if event.get('stage')=='encoded': encoded=True
            elif event.get('stage')=='error': child.wait(timeout=5);raise ValueError(event.get('code','SOURCE_UNAVAILABLE'))
            elif event.get('stage')=='downloading': emit('validating')
        child.stdout.close()
        if child.wait(timeout=5) or not encoded: raise ValueError('SOURCE_UNAVAILABLE')
        files=[directory/'source.mp3']
        emit('validating')
        evidence = prepare_editor_audio(files[0], directory, request['ffprobe'], request['ffmpeg'])
        evidence['title']=str(metadata.get('title','Music'))[:300]
        emit('verified', evidence=evidence)
        return 0
    except Exception as error:
        # Raw downloader errors can contain signed URLs; only publish categories.
        message = str(error).lower()
        reason = ('DISK_FULL' if 'no space left' in message or 'disk full' in message else
                  'LIMIT_EXCEEDED' if 'limit' in message or 'too large' in message else
                  'DEPENDENCY_MISSING' if isinstance(error, ModuleNotFoundError) else
                  'NETWORK_ERROR' if any(s in message for s in ('network_error', 'timed out', 'connection', '429', '503', '502')) else
                  'SOURCE_UNAVAILABLE' if any(s in message for s in ('unavailable', 'private', 'sign in', 'removed', 'not available', '403')) else
                  'VALIDATION_FAILED')
        emit('error', code=reason)
        return 1
    finally:
        if child is not None:
            from .service.music_downloads import terminate_tree
            terminate_tree(child)
            if child.stdout and not child.stdout.closed: child.stdout.close()
            if child.stdin and not child.stdin.closed: child.stdin.close()


if __name__ == '__main__':
    raise SystemExit(main())
