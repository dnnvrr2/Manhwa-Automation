"""Measure the GPU sampler against the current CPU renderer without editing projects."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import statistics
import subprocess
import sys
import time
from PIL import Image, ImageChops, ImageStat

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.alight import EffectWorker
from app.core import load_project
from app.renderer import render, panel_render_timeline


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--export', action='store_true')
    args = parser.parse_args()
    project = load_project(str(args.project))
    if project.background_music_path and not Path(project.background_music_path).is_absolute():
        project.background_music_path = str(args.project.resolve().parent / project.background_music_path)
    sources = {args.project, *(Path(panel.render_path) for panel in project.panels)}
    if project.background_music_path:
        sources.add(Path(project.background_music_path))
    hashes = {path: hashlib.sha256(path.read_bytes()).hexdigest() for path in sources}
    args.output.mkdir(parents=True, exist_ok=False)
    width, height = project.resolution
    settings = project.render_settings['image_video']
    report = {'resolution': [width, height], 'fps': project.fps, 'panels': len(project.panels),
              'duration': panel_render_timeline(project)[-1][2], 'frames': [], 'encoderChanged': False}
    with EffectWorker('cpu') as cpu, EffectWorker('gpu') as gpu:
        source = project.panels[0].render_path
        for index, (strength, seconds) in enumerate(((48, 0), (48, .25), (100, 5), (100, 27.99))):
            config = {**settings, 'strength': strength}
            start = time.perf_counter()
            expected = cpu.frame(source, width, height, seconds, config)
            cpu_seconds = time.perf_counter()-start
            start = time.perf_counter()
            actual = gpu.frame(source, width, height, seconds, config)
            gpu_seconds = time.perf_counter()-start
            a, b = Image.frombytes('RGB', (width, height), expected), Image.frombytes('RGB', (width, height), actual)
            difference = ImageChops.difference(a, b)
            error = sum(ImageStat.Stat(difference).mean)/3
            maximum = max(high for low, high in difference.getextrema())
            assert error < .2, (strength, seconds, error)
            row = dict(strength=strength, seconds=seconds, cpuSeconds=cpu_seconds, gpuSeconds=gpu_seconds,
                       meanRgbError=error, maximumChannelError=maximum)
            report['frames'].append(row)
            print(json.dumps(row), flush=True)
            if index == 1:
                a.save(args.output/'cpu.png'); b.save(args.output/'gpu.png')
        report['hardware'] = json.loads(gpu.gpu.exchange('I\n'))
        report['warmCpuMedianSeconds'] = statistics.median(row['cpuSeconds'] for row in report['frames'][1:])
        report['warmGpuMedianSeconds'] = statistics.median(row['gpuSeconds'] for row in report['frames'][1:])
        report['frameSpeedup'] = report['warmCpuMedianSeconds']/report['warmGpuMedianSeconds']
    if args.export:
        output = args.output/'gpu.mp4'
        original_backend = os.environ.get('MANHWA_EFFECT_RENDERER')
        os.environ['MANHWA_EFFECT_RENDERER'] = 'gpu'
        try:
            start = time.perf_counter()
            render(project, str(output), stage=lambda stage: print(json.dumps(stage), flush=True))
            report['exportSeconds'] = time.perf_counter()-start
        finally:
            if original_backend is None:
                os.environ.pop('MANHWA_EFFECT_RENDERER', None)
            else:
                os.environ['MANHWA_EFFECT_RENDERER'] = original_backend
        info = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(output)]))
        video = next(stream for stream in info['streams'] if stream['codec_type'] == 'video')
        assert (video['width'], video['height']) == (width, height)
        assert int(video['nb_frames']) == round(report['duration']*project.fps)
        assert abs(float(info['format']['duration'])-report['duration']) < .1
        report['verifiedFrames'] = int(video['nb_frames'])
        report['audioPresent'] = any(stream['codec_type'] == 'audio' for stream in info['streams'])
    assert all(hashlib.sha256(path.read_bytes()).hexdigest() == digest for path, digest in hashes.items())
    report['sourcesUnchanged'] = True
    (args.output/'report.json').write_text(json.dumps(report, indent=2)+'\n', encoding='utf-8')
    print(json.dumps(report), flush=True)


if __name__ == '__main__':
    main()
