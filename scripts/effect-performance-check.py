"""Compare reference/optimized frames and optionally export a saved image project.

Usage: python scripts/effect-performance-check.py <project.json> [--export]
Creates evidence in build/effect-performance, preserving saved projects and media.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time
from PIL import Image, ImageChops, ImageStat

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.alight import EffectWorker, bundle_path
from app.core import load_project
from app.renderer import render, panel_render_timeline


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path)
    parser.add_argument('--export', action='store_true')
    args = parser.parse_args()
    project = load_project(str(args.project))
    if project.render_settings['image_video']['mode'] != 'images':
        parser.error('Select an images-only project.')
    if project.background_music_path and not Path(project.background_music_path).is_absolute():
        project.background_music_path = str(args.project.resolve().parent / project.background_music_path)
    sources = {args.project, *(Path(p.render_path) for p in project.panels)}
    if project.background_music_path:
        sources.add(Path(project.background_music_path))
    hashes = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in sources}
    folder = Path('build/effect-performance'); folder.mkdir(exist_ok=True, parents=True)
    settings = project.render_settings['image_video']
    width, height = project.resolution
    report = {'resolution': [width, height], 'fps': project.fps, 'panels': len(project.panels),
              'videoSeconds': panel_render_timeline(project)[-1][2], 'frames': []}
    with EffectWorker() as reference, EffectWorker() as fast:
        bundle = bundle_path()
        reference.process = subprocess.Popen([str(bundle/'runtime/bin/java.exe'), '-Djava.awt.headless=true',
            '-Dmanhwa.effects.reference=true', '-Xmx512m', '-cp', str(bundle/'manhwa-effects.jar'),
            'com.manhwa.EffectWorker'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == 'win32' else 0)
        for strength, seconds in ((48, 0), (48, .25), (100, 5), (100, 27.99)):
            config = {**settings, 'strength': strength}
            start = time.perf_counter()
            expected = reference.frame(project.panels[0].render_path, width, height, seconds, config)
            old = time.perf_counter()-start
            start = time.perf_counter()
            actual = fast.frame(project.panels[0].render_path, width, height, seconds, config)
            new = time.perf_counter()-start
            expected = Image.frombytes('RGB', (width, height), expected)
            actual = Image.frombytes('RGB', (width, height), actual)
            row = dict(strength=strength, seconds=seconds, referenceSeconds=old, optimizedSeconds=new,
                       meanPixelError=sum(ImageStat.Stat(ImageChops.difference(expected, actual)).mean)/3)
            report['frames'].append(row); print(json.dumps(row), flush=True)
            if seconds == .25:
                expected.save(folder/'reference.png'); actual.save(folder/'optimized.png')
    if args.export:
        start = time.perf_counter()
        output = folder/'optimized.mp4'
        render(project, str(output), stage=lambda stage: print(json.dumps(stage), flush=True))
        report['exportSeconds'] = time.perf_counter()-start
        report['output'] = str(output.resolve())
        metadata = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(output)]))
        video = next(s for s in metadata['streams'] if s['codec_type'] == 'video')
        assert (video['width'], video['height']) == (width, height)
        assert int(video['nb_frames']) == round(report['videoSeconds']*project.fps)
        assert abs(float(metadata['format']['duration'])-report['videoSeconds']) < .1
        report['verifiedFrames'] = int(video['nb_frames'])
        report['audioPresent'] = any(s['codec_type'] == 'audio' for s in metadata['streams'])
    assert all(hashlib.sha256(p.read_bytes()).hexdigest() == digest for p, digest in hashes.items())
    report['sourcesUnchanged'] = True
    (folder/'report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps(report), flush=True)


if __name__ == '__main__':
    main()
