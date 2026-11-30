"""Validated caption edits and immutable, cancellable render jobs."""
from __future__ import annotations

import json
import subprocess
import copy
import math
import os
import re
import shutil
import tempfile
import threading
import time
from dataclasses import asdict, fields, replace
from pathlib import Path
from uuid import uuid4

from app.models import Project, Panel, Caption, CaptionSettings, TranscriptSegment
from app.image_video import image_video_settings, images_only, settings_for, preview_resolution
from app.core import captions_for_project, validate_render
from app.renderer import render, preview_validation, panel_render_duration, panel_render_timeline, export_youtube_copy, _run
from .documents import ProjectReadError
from .history import Change
from .story import words_from

CAPTION_KEYS = {field.name for field in fields(CaptionSettings)}


def caption_settings(data, strict=False):
    raw = data if strict else data.get('caption_settings', {})
    if not isinstance(raw, dict) or (strict and set(raw) != CAPTION_KEYS):
        raise ProjectReadError('INVALID_CAPTIONS', 'Apply a complete caption style.')
    values = asdict(CaptionSettings())
    values.update({key: value for key, value in raw.items() if key in CAPTION_KEYS})
    if not strict and data.get('caption_color_format') != 'rgb':
        for key in ('normal_color', 'highlight_color', 'outline_color', 'shadow_color'):
            if key in raw and isinstance(values[key], str):
                color = values[key].upper().replace('#', '').zfill(6)[-6:]
                values[key] = color[4:6] + color[2:4] + color[0:2]
    for key in ('normal_color', 'highlight_color', 'outline_color', 'shadow_color'):
        if not isinstance(values[key], str) or not re.fullmatch('[0-9a-fA-F]{6}', values[key]):
            raise ProjectReadError('INVALID_CAPTIONS', 'Use six hexadecimal digits for caption colors.')
        values[key] = values[key].upper()
    for key, low, high in (('font_size', 16, 180), ('vertical_position', 0, 1919), ('horizontal_margin', 0, 540), ('outline', 0, 20), ('shadow', 0, 20)):
        if type(values[key]) is not int or not low <= values[key] <= high:
            raise ProjectReadError('INVALID_CAPTIONS', f'{key.replace("_", " ").capitalize()} must be between {low} and {high}.')
    if not isinstance(values['font'], str) or not values['font'].strip() or len(values['font']) > 128 or any(c in values['font'] for c in ',{}\\\r\n\x00'):
        raise ProjectReadError('INVALID_CAPTIONS', 'Use a font family name without special control characters.')
    for key, allowed in (('grouping', ('auto', '2', '3', '4')), ('horizontal_alignment', ('left', 'center', 'right')),
                         ('font_weight', ('Regular', 'Medium', 'Bold', 'Extra Bold')), ('highlight_mode', ('word', 'line'))):
        if values[key] not in allowed:
            raise ProjectReadError('INVALID_CAPTIONS', f'Choose a supported {key.replace("_", " ")}.')
    if type(values['all_caps']) is not bool or type(values['timing_offset']) not in (int, float) or not math.isfinite(values['timing_offset']) or not -10 <= values['timing_offset'] <= 10:
        raise ProjectReadError('INVALID_CAPTIONS', 'Choose capitalization and a timing offset from -10 to +10 seconds.')
    return CaptionSettings(**values)


def output_settings(resolution, fps):
    if not isinstance(resolution, list) or len(resolution) != 2 or any(type(v) is not int or v < 160 or v % 2 for v in resolution) or resolution[0] > 2160 or resolution[1] > 3840 or resolution[0] * resolution[1] > 8294400 or type(fps) is not int or not 1 <= fps <= 60:
        raise ProjectReadError('INVALID_OUTPUT', 'Use even video dimensions from 160 up to 2160 × 3840 (at most 8.3 million pixels) and 1–60 fps.')


def segments_from(data):
    result = []
    raw = data.get('segments', [])
    if not isinstance(raw, list) or len(raw) > 12000:
        raise ProjectReadError('INVALID_TIMING', 'Narration segments need valid timing. Apply the script or retranscribe.')
    for segment in raw:
        if not isinstance(segment, dict) or not isinstance(segment.get('text'), str) or any(type(segment.get(k)) not in (float, int) or not math.isfinite(segment[k]) or segment[k] < 0 for k in ('start', 'end')) or segment['end'] < segment['start']:
            raise ProjectReadError('INVALID_TIMING', 'Narration segments need valid timing. Apply the script or retranscribe.')
        result.append(TranscriptSegment(segment['text'], segment['start'], segment['end']))
    return result


def model_for_render(data, source, panels, audio):
    project = Project(name=data.get('name', ''), resolution=tuple(data.get('resolution', [1080, 1920])), fps=data.get('fps', 30),
                      script_text=data.get('script_text', ''), audio_path=audio['path'], audio_cuts=audio['cuts'],
                      voice_speed=audio['speed'], voice_pitch=audio['pitch'], background_music_enabled=audio['musicEnabled'],
                      background_music_path=audio['musicPath'], background_music_volume=audio['musicVolume'], caption_settings=caption_settings(data),
                      background_music_source_start=audio['musicOptions']['sourceStart'], background_music_source_end=audio['musicOptions']['sourceEnd'],
                      background_music_start=audio['musicOptions']['placementStart'], background_music_end=audio['musicOptions']['placementEnd'],
                      background_music_loop=audio['musicOptions']['loop'], background_music_fade_in=audio['musicOptions']['fadeIn'],
                      background_music_fade_out=audio['musicOptions']['fadeOut'], background_music_ducking=audio['musicOptions']['ducking'])
    project.background_music_duration=audio['musicOptions']['sourceDuration']
    project.render_settings = copy.deepcopy(data.get('render_settings', {}))
    image_mode = images_only(project)
    project.words = [] if image_mode else words_from(data.get('words', []))
    project.source_words = [] if image_mode else words_from(data.get('source_words') or data.get('words', []))
    project.segments = [] if image_mode else segments_from(data)
    for raw, view in zip(data['panels'], panels):
        # Require the saved render source; do not silently fall back from a missing crop.
        path = view['sourcePath']
        crop = raw.get('crop_path', '')
        if crop and not Path(crop).is_absolute(): crop = str(source.parent / crop)
        project.panels.append(Panel(path=path, original_file=raw.get('original_file', ''), id=view['id'], sequence=view['index'] + 1,
                                    start_time=view['startTime'], end_time=view['endTime'], marker_time=raw.get('marker_time'), effect=view['effect'], zoom_anchor=view['zoomAnchor'], crop_path=crop))
    if image_mode:
        # Images Only omits narration and captions, while retaining any selected music.
        project.audio_path = ''; project.audio_cuts = []
        return project
    captions = data.get('captions', [])
    if not isinstance(captions, list) or len(captions) > 12000:
        raise ProjectReadError('INVALID_CAPTIONS', 'Caption data is invalid. Apply a caption style again.')
    total_words = 0
    for item in captions:
        if not isinstance(item, dict) or any(type(item.get(k)) not in (float, int) or not math.isfinite(item[k]) or item[k] < 0 for k in ('start', 'end')) or item['end'] < item['start'] or not isinstance(item.get('text'), str):
            raise ProjectReadError('INVALID_CAPTIONS', 'Caption timing is invalid. Apply the script or caption style again.')
        words = words_from(item.get('words', []))
        total_words += len(words)
        if total_words > 12000: raise ProjectReadError('INVALID_CAPTIONS', 'Caption words exceed the chapter limit. Apply caption settings again.')
        project.captions.append(Caption(item['text'], item['start'], item['end'], words))
    return project


def caption_change(store, params):
    if set(params) not in ({'settings', 'resolution', 'fps'}, {'settings', 'resolution', 'fps', 'imageVideo'}):
        raise ProjectReadError('INVALID_PARAMS', 'Apply caption and video settings together.')
    style = caption_settings(params['settings'], strict=True)
    output_settings(params['resolution'], params['fps'])
    before, after = store.data, copy.deepcopy(store.data)
    if 'imageVideo' in params:
        try: image_settings = image_video_settings(params['imageVideo'])
        except ValueError as error: raise ProjectReadError('INVALID_OUTPUT', str(error)) from error
        after['render_settings'] = {**after.get('render_settings', {}), 'image_video': image_settings}
    model = Project(caption_settings=style, words=words_from(before.get('words', [])))
    model.segments = segments_from(before)
    known = asdict(style)
    after['caption_settings'] = {**before.get('caption_settings', {}), **known}
    after.update(caption_color_format='rgb', captions=[asdict(c) for c in captions_for_project(model)], resolution=params['resolution'], fps=params['fps'])
    return Change('Apply caption and video settings', (), before, after)


def preflight(project):
    image_mode = images_only(project)
    common = []
    ffmpeg = os.environ.get('MANHWA_FFMPEG') or shutil.which('ffmpeg')
    if not ffmpeg or not Path(ffmpeg).is_file(): common.append('FFmpeg is unavailable. Restore the bundled tools folder or install FFmpeg, then restart the app.')
    try: output_settings(list(project.resolution), project.fps)
    except ProjectReadError as error: common.append(str(error))
    if len(project.panels) > 500: common.append('Render up to 500 panels at a time. Split this chapter into projects.')
    duration = (max((p.end_time for p in project.panels), default=0) if len(project.panels) > 500
                else sum(panel_render_duration(project, i) for i in range(len(project.panels))))
    if duration > 3600: common.append('Render up to one hour at a time. Split this chapter into projects.')
    invalid = sum(not Path(p.render_path).is_file() for p in project.panels)
    if invalid: common.append(f'{invalid} saved panel image/crop files are missing. Restore them or reset the affected crops.')
    if not image_mode and any(b.start_time < a.end_time - 1e-6 for a, b in zip(project.panels, project.panels[1:])):
        common.append('Panel times overlap or are out of order. Review exact panel timing in Edit before rendering.')
    if not image_mode and any(p.duration > 0 for p in project.panels) and any(p.duration <= 0 for p in project.panels):
        common.append('Some panels have no duration. Align the script or set valid panel timing in Edit.')
    if not image_mode and len(project.panels) <= 500 and any(p.duration > 0 for p in project.panels):
        boundaries = [(0 if i == 0 else p.start_time, project.panels[i + 1].start_time if i + 1 < len(project.panels) else max(p.end_time, project.words[-1].end if project.words else p.end_time)) for i, p in enumerate(project.panels)]
        if any(end - start < max(.1, 1 / project.fps) - 1e-6 for start, end in boundaries):
            common.append('Each rendered panel needs at least 0.1 seconds and one video frame. Review panel timing or frame rate.')
    if not image_mode and any(p.effect not in ('zoom_in', 'slide_left', 'slide_right', 'slide_up', 'slide_down') for p in project.panels): common.append('Some panel motion settings are unsupported. Choose a supported motion in Edit.')
    if not image_mode and project.audio_path and not Path(project.audio_path).is_file(): common.append('Narration is missing. Restore it or import another recording.')
    music_issues = []
    if project.background_music_enabled and (not project.background_music_path or not Path(project.background_music_path).is_file()):
        music_issues.append('Music is missing. Restore its file, choose another track, or use no music.')
    if not image_mode and project.audio_path and project.audio_cuts and not project.words: common.append('The audio has no remaining timed words. Undo the last cut or import new narration.')
    preview = list(dict.fromkeys(common + music_issues + preview_validation(project)))
    final = list(dict.fromkeys(common + (music_issues if image_mode else []) + validate_render(project)))
    paragraphs = [line for line in project.script_text.splitlines() if line.strip()]
    if not image_mode and paragraphs and len(paragraphs) != len(project.panels): final.append('Script paragraph count must match panel count. Review script alignment before exporting.')
    if image_mode:
        size = preview_resolution(project.resolution)
        audio_note = 'with selected music, without narration or captions' if project.background_music_enabled else 'without audio or captions'
        return {'previewIssues': preview[:12], 'exportIssues': final[:12], 'warnings': [f'Images-only video: {settings_for(project)["duration"]:g} seconds per image, {audio_note}.', f'Rendered preview uses {size[0]} x {size[1]} pixels. Render a preview to check the wavy background.'], 'duration': duration}
    warnings = ['Rendered preview uses 240 × 426 pixels; final export uses the saved video size.', 'Fonts use installed system families; a missing font may be substituted. Check the rendered preview.']
    if not project.captions: warnings.append('No captions are saved. Apply a caption style after aligning the script to add them.')
    if not project.audio_path: warnings.append('Preview has no narration. Final export requires narration and timed words.')
    if project.panels and not any(p.duration > 0 for p in project.panels): warnings.append('Untimed panels use three seconds each in preview. Align the script before final export.')
    if any(c.start + project.caption_settings.timing_offset < 0 or c.end + project.caption_settings.timing_offset > duration + 1e-6 for c in project.captions):
        warnings.append('The caption offset extends past the video boundaries; text outside the video is clipped.')
    return {'previewIssues': preview[:12], 'exportIssues': final[:12], 'warnings': warnings, 'duration': duration}


def fingerprint(path):
    try:
        stat = path.stat()
        return (stat.st_size, stat.st_mtime_ns, stat.st_ino)
    except FileNotFoundError: return None


class RenderJobs:
    def __init__(self):
        self.job = None
        self.cancel = threading.Event()
        self.worker = None
        self.lock = threading.Lock()
        self.started = 0

    def close(self):
        with self.lock: self.cancel.set()
        if self.worker: self.worker.join(timeout=8)

    def snapshot(self):
        with self.lock:
            if not self.job: raise ProjectReadError('JOB_MISSING', 'Start a rendered preview or export first.')
            result = dict(self.job)
            if result['state'] == 'rendering': result['elapsed'] = round(time.monotonic() - self.started, 2)
            return result

    def cancel_job(self):
        self.close()
        return self.snapshot()

    def start(self, project_id, revision, project, mode, destination=None, protected=(), fill_source=None, fill_duration=None):
        if self.job and self.snapshot()['state'] == 'rendering':
            raise ProjectReadError('RENDER_BUSY', 'Cancel or finish the current render before starting another.')
        checks = preflight(project)
        issues = checks[mode + 'Issues']
        if issues and not fill_source: raise ProjectReadError('PREFLIGHT_FAILED', '\n'.join(issues))
        youtube_copy = mode == 'export' and not fill_source and not images_only(project)
        if youtube_copy:
            project = replace(project, background_music_enabled=False)
        job_id = str(uuid4())
        if mode == 'preview':
            folder = Path(os.environ.get('MANHWA_RENDER_CACHE', str(Path(tempfile.gettempdir()) / 'manhwa-studio-renders')))
            folder.mkdir(parents=True, exist_ok=True)
            output = folder / f'{job_id}.mp4'
        else:
            if not isinstance(destination, str): raise ProjectReadError('INVALID_OUTPUT', 'Choose an MP4 output through the desktop file picker.')
            output = Path(destination).resolve()
            if output.suffix.lower() != '.mp4' or not output.parent.is_dir(): raise ProjectReadError('INVALID_OUTPUT', 'Choose an MP4 file in an existing folder.')
            if output in {Path(p).resolve() for p in protected if p}: raise ProjectReadError('SOURCE_PROTECTED', 'Choose an output distinct from your project and source files.')
        expected = fingerprint(output)
        inputs = {Path(p.render_path).resolve() for p in project.panels}
        inputs.update(Path(p).resolve() for p in (project.audio_path, project.background_music_path if project.background_music_enabled else '') if p)
        if fill_source: inputs = {Path(fill_source).resolve()}
        source_state = {p: fingerprint(p) for p in inputs}
        partial = output.with_name(f'.{output.stem}-{job_id}.partial.mp4')
        cancel = threading.Event(); self.cancel = cancel; self.started = time.monotonic()
        job = {'kind': 'render-job', 'projectId': project_id, 'revision': revision, 'jobId': job_id, 'mode': mode, 'state': 'rendering',
               'stage': 'panels', 'completed': 0, 'total': len(project.panels), 'elapsed': 0, 'message': 'Rendering panel motion…',
               'outputName': output.name[:256], 'videoPath': '', 'duration': fill_duration if fill_duration is not None else checks['duration']}
        job['resolution'] = list(project.resolution)
        if fill_source:
            width = math.ceil(project.resolution[0] / 18) * 18
            job.update(resolution=[width, width * 16 // 9], stage='encoding', message='Making 9:16 with fill behind...')
        self.job = job
        def stage(value):
            with self.lock:
                if self.job is job and not cancel.is_set(): job.update(value)
        def work():
            try:
                if fill_source:
                    width, height = job['resolution']
                    graph = (f'[0:v:0]split=2[bg][fg];[bg]scale={width}:{height}:force_original_aspect_ratio=increase,'
                             f'crop={width}:{height},setsar=1,gblur=sigma=30[back];'
                             f'[fg]scale={width}:{height}:force_original_aspect_ratio=decrease,setsar=1[front];'
                             '[back][front]overlay=(W-w)/2:(H-h)/2,format=yuv420p[out]')
                    _run(['ffmpeg', '-y', '-i', str(fill_source), '-filter_complex_threads', '2', '-filter_complex', graph,
                          '-map', '[out]', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'fast', '-crf', '18',
                          '-c:a', 'copy', '-movflags', '+faststart', '-fs', str(2 * 1024**3), str(partial)], cancel)
                else:
                    render(project, str(partial), preview=mode == 'preview', cancel=cancel, stage=stage)
                if cancel.is_set(): raise RuntimeError('Rendering cancelled.')
                if not partial.is_file() or partial.stat().st_size < 32: raise RuntimeError('The renderer did not create a playable video. Retry after checking your media.')
                if partial.stat().st_size >= 2 * 1024**3: raise RuntimeError('Rendered output exceeds 2 GiB. Split the chapter into shorter projects.')
                if fingerprint(output) != expected: raise RuntimeError('The output changed during rendering. Choose another filename and retry.')
                if any(fingerprint(p) != stamp for p, stamp in source_state.items()): raise RuntimeError('Source media changed during rendering. Reload the project and render again.')
                # Commit/cancel are serialized: cancellation cannot publish a partial output.
                with self.lock:
                    if cancel.is_set() or self.job is not job: raise RuntimeError('Rendering cancelled.')
                    os.replace(partial, output)
                message = 'Rendered preview ready.' if mode == 'preview' else 'Video exported.'
                if youtube_copy:
                    stage({'stage': 'encoding', 'message': 'Adding music to the exported video...'})
                    try:
                        music_output = export_youtube_copy(output, panel_render_timeline(project)[-1][2], cancel)
                        message = f'Saved {output.name} and {music_output.name}.'
                    except Exception as error:
                        reason = str(error).strip()
                        if cancel.is_set(): reason = 'Cancelled.'
                        message = f'Original exported. Music copy could not be saved. {reason}'[:1200]
                with self.lock:
                    job.update(state='ready', stage='complete', message=message, videoPath=str(output), elapsed=round(time.monotonic() - self.started, 2))
            except Exception as error:
                with self.lock:
                    job.update(state='cancelled' if cancel.is_set() else 'error', stage='stopped', message=str(error)[-1200:], videoPath='', elapsed=round(time.monotonic() - self.started, 2))
            finally: partial.unlink(missing_ok=True)
        self.worker = threading.Thread(target=work, name='video-render', daemon=True)
        self.worker.start()
        return self.snapshot()


class VideoConversions:
    """Convert an existing video without opening or changing a project."""
    def __init__(self):
        self.renders = RenderJobs()

    def command(self, params):
        action = params.get('action')
        if action == 'start' and set(params) == {'action', 'source', 'path'}:
            if not isinstance(params['source'], str) or not isinstance(params['path'], str):
                raise ProjectReadError('INVALID_PARAMS', 'Choose source and output MP4 files.')
            source = Path(params['source']).resolve()
            if source.suffix.lower() != '.mp4' or not source.is_file():
                raise ProjectReadError('INVALID_VIDEO', 'Choose an existing 4:5 MP4 video.')
            try:
                probe = subprocess.run([os.environ.get('MANHWA_FFPROBE') or 'ffprobe', '-v', 'error', '-select_streams', 'v:0',
                                        '-show_entries', 'stream=width,height,avg_frame_rate:stream_tags=rotate:stream_side_data=rotation:format=duration',
                                        '-of', 'json', str(source)], capture_output=True, check=True, timeout=15,
                                       creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
                info = json.loads(probe.stdout); video = info['streams'][0]
                width, height = int(video['width']), int(video['height'])
                rotation = float(video.get('tags', {}).get('rotate', 0))
                for side in video.get('side_data_list', []): rotation = float(side.get('rotation', rotation))
                if abs(rotation) % 180 == 90: width, height = height, width
                numerator, denominator = map(float, video['avg_frame_rate'].split('/'))
                fps = numerator / denominator
                duration = float(info['format']['duration'])
            except (OSError, ValueError, KeyError, IndexError, ZeroDivisionError, subprocess.SubprocessError) as error:
                raise ProjectReadError('INVALID_VIDEO', 'Cannot read this video. Choose a playable 4:5 MP4.') from error
            if width * 5 != height * 4 or width < 160 or width > 2160:
                raise ProjectReadError('INVALID_VIDEO', 'Choose a 4:5 video, such as 1080 x 1350.')
            if not math.isfinite(duration) or not 0 < duration <= 3600 or not math.isfinite(fps) or not 0 < fps <= 60:
                raise ProjectReadError('INVALID_VIDEO', 'Use a video up to one hour and 60 fps.')
            project = Project(resolution=(width, height), fps=fps)
            return self.renders.start(str(uuid4()), 0, project, 'export', params['path'], [str(source)], str(source), duration)
        if action in ('status', 'cancel') and set(params) == {'action', 'jobId'}:
            job = self.renders.snapshot()
            if params['jobId'] != job['jobId']: raise ProjectReadError('STALE_JOB', 'Choose the current video conversion.')
            return self.renders.cancel_job() if action == 'cancel' else job
        raise ProjectReadError('INVALID_PARAMS', 'Choose a video conversion action.')
