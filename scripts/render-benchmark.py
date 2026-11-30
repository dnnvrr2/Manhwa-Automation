"""Bounded local 1080p render/cancellation observations, using generated media."""
from dataclasses import asdict
import hashlib
import json
from pathlib import Path
import shutil
import struct
import sys
import tempfile
import time
import wave

import psutil
from PIL import Image

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from app.models import CaptionSettings
from app.service.projects import ProjectSession

folder = Path(tempfile.mkdtemp(prefix='render-benchmark-', dir=root / 'build'))
Image.new('RGB', (1080, 1920), (40, 80, 160)).save(folder / 'panel.png')
with wave.open(str(folder / 'voice.wav'), 'wb') as audio:
    audio.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
    audio.writeframes(b''.join(struct.pack('<h', 1200 if (i % 80) < 40 else -1200) for i in range(12 * 16000)))
words = [{'text': f'panel{i + 1}', 'start': i, 'end': i + 1} for i in range(12)]
data = {'name': 'Synthetic 1080p performance', 'resolution': [1080, 1920], 'fps': 30,
        'voice_speed': 1, 'voice_pitch': 0, 'background_music_enabled': False,
        'script_text': '\n'.join(w['text'] for w in words), 'audio_path': 'voice.wav',
        'source_words': words, 'words': words,
        'segments': [{'text': w['text'], 'start': w['start'], 'end': w['end']} for w in words],
        'panels': [{'id': str(i), 'path': 'panel.png', 'original_file': 'panel.png', 'start_time': i, 'end_time': i + 1,
                    'effect': 'zoom_in', 'zoom_anchor': 'center'} for i in range(12)],
        'caption_settings': asdict(CaptionSettings(font='Arial')), 'caption_color_format': 'rgb'}
project = folder / 'project.json'; project.write_text(json.dumps(data), encoding='utf-8')
sources = [project, folder / 'panel.png', folder / 'voice.wav']
before = [hashlib.sha256(p.read_bytes()).hexdigest() for p in sources]
session = ProjectSession(); summary = session.open(str(project)); identifier = summary['projectId']
process = psutil.Process()

def sample():
    children = process.children(recursive=True)
    alive = []
    for child in children:
        try: alive.append(child.memory_info().rss)
        except psutil.NoSuchProcess: pass
    return process.memory_info().rss + sum(alive)

try:
    start = time.perf_counter(); job = session.export_action(identifier, 0, 'export', {'path': str(folder / 'full.mp4')})
    peaks = [sample()]
    while job['state'] == 'rendering':
        if time.perf_counter() - start > 240: raise RuntimeError('Render benchmark exceeded four minutes')
        time.sleep(.15); peaks.append(sample()); job = session.export_action(identifier, 0, 'status', {'jobId': job['jobId']})
    if job['state'] != 'ready': raise RuntimeError(job['message'])
    elapsed = time.perf_counter() - start
    probe = shutil.which('ffprobe')
    if not probe: raise RuntimeError('The benchmark needs the installed ffprobe for verification')
    import subprocess
    metadata = json.loads(subprocess.check_output([probe, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,nb_frames,r_frame_rate:format=duration', '-of', 'json', str(folder / 'full.mp4')], creationflags=subprocess.CREATE_NO_WINDOW))
    video = metadata['streams'][0]
    assert (video['width'], video['height'], video['nb_frames'], video['r_frame_rate']) == (1080, 1920, '360', '30/1')
    assert abs(float(metadata['format']['duration']) - 12) < .1
    prior = folder / 'cancel.mp4'; prior.write_bytes(b'previous output')
    cancelled = session.export_action(identifier, 0, 'export', {'path': str(prior)})
    time.sleep(.8); cancel_start = time.perf_counter()
    cancelled = session.export_action(identifier, 0, 'cancel', {'jobId': cancelled['jobId']})
    assert cancelled['state'] == 'cancelled' and prior.read_bytes() == b'previous output'
    assert not list(folder.glob('.*.partial.mp4'))
    assert before == [hashlib.sha256(p.read_bytes()).hexdigest() for p in sources]
    report = {'syntheticMedia': True, 'representativeUserChapterTested': False, 'width': 1080, 'height': 1920, 'fps': 30, 'panels': 12, 'videoSeconds': 12,
              'renderSeconds': round(elapsed, 2), 'observedPeakProcessTreeMiB': round(max(peaks) / 1024 ** 2, 1), 'samplingSeconds': .15,
              'sharedPagesMayBeCountedTwice': True, 'electronNotIncluded': True, 'cancelSeconds': round(time.perf_counter() - cancel_start, 2),
              'previousOutputAndSourcesPreserved': True, 'outputBytes': (folder / 'full.mp4').stat().st_size, 'fixture': str(folder)}
    (root / 'build/render-benchmark.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps(report))
finally: session.close()
