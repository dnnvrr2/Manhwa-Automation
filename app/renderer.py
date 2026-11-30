from __future__ import annotations
import os, subprocess, sys, tempfile, threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import ExitStack, nullcontext
from pathlib import Path
from uuid import uuid4
from .core import write_ass
from .models import Project
from .image_video import images_only, settings_for, preview_resolution
from .alight import EffectWorker
from .core import missing_sources, validate_render
from .voice import voice_filter, mixed_voice_filter, music_track_filter, default_music_path

class RenderError(RuntimeError): pass

DEFAULT_BGM_RELATIVE_PATH = Path("assets") / "background_music.mp3"
DEFAULT_BGM_VOLUME = 0.16
YT_BACKGROUND_MUSIC = Path(__file__).resolve().parents[1] / DEFAULT_BGM_RELATIVE_PATH

def default_background_music_path() -> Path | None:
    return default_music_path()

def background_music_path(project: Project) -> Path | None:
    if project.background_music_enabled is False:
        return None
    if project.background_music_path:
        selected=Path(project.background_music_path)
        return selected if selected.is_file() else None
    return default_background_music_path()

def background_music_volume(project: Project) -> float:
    return max(0.0,min(1.0,float(getattr(project,"background_music_volume",DEFAULT_BGM_VOLUME))))

class _CancelGroup:
    def __init__(self, *events): self.events = [event for event in events if event is not None]
    def is_set(self): return any(event.is_set() for event in self.events)

def panel_render_workers(panel_count: int) -> int:
    """Use two clip jobs on CPUs with enough logical threads, otherwise keep one job."""
    if panel_count < 2: return 1
    return min(panel_count, 2 if (os.cpu_count() or 1) >= 6 else 1)

def render_threads(workers: int = 1) -> int:
    """Bound codec/filter buffers and leave CPU capacity for the editor."""
    return max(1, min(4, (os.cpu_count() or 1) // max(1, workers)))

def render(project: Project, output: str, preview: bool = False, progress=None, cancel: threading.Event | None = None, stage=None) -> None:
    problems = preview_validation(project) if preview else validate_render(project)
    if problems: raise RenderError("\n".join(problems))
    if not (os.environ.get('MANHWA_FFMPEG') or shutil_which("ffmpeg")): raise RenderError("FFmpeg was not found. Keep bundled tools with the app or install FFmpeg.")
    width, height = preview_resolution(project.resolution) if preview else project.resolution
    image_mode = images_only(project)
    with tempfile.TemporaryDirectory(prefix="manhwa_render_") as work:
        clips = []; jobs = []
        timeline = panel_render_timeline(project)
        for panel, (_, start, end) in zip(project.panels, timeline):
            frame_count = round((end - start) * project.fps)
            duration = frame_count / project.fps
            clip = Path(work) / f"{len(clips):04}.mp4"; clips.append(clip)
            jobs.append((panel, duration, clip, frame_count, start))
        video_duration = timeline[-1][2]
        music_options = {'sourceStart': project.background_music_source_start, 'sourceEnd': project.background_music_source_end,
                         'sourceDuration': project.background_music_duration,
                         'placementStart': project.background_music_start, 'placementEnd': project.background_music_end,
                         'loop': project.background_music_loop, 'fadeIn': project.background_music_fade_in,
                         'fadeOut': project.background_music_fade_out, 'ducking': project.background_music_ducking,
                         'duration': video_duration}
        workers = panel_render_workers(len(jobs)); threads = render_threads(workers)
        internal_cancel = threading.Event(); clip_cancel = _CancelGroup(cancel, internal_cancel)
        effect_local = threading.local(); effect_lock = threading.Lock()
        def render_clip(job):
            panel, duration, clip, frame_count, start = job
            if image_mode:
                if not hasattr(effect_local, 'worker'):
                    with effect_lock:
                        effect_local.worker = effect_lifetime.enter_context(EffectWorker())
                render_image_clip(panel.render_path, clip, width, height, project.fps, frame_count,
                                  start, settings_for(project), preview, threads, clip_cancel, effects=effect_local.worker)
                return
            vf = motion_filter(panel.effect, panel.zoom_anchor, width, height, project.fps, duration)
            cmd = ["ffmpeg", "-y", "-threads", str(threads), "-filter_threads", str(threads),
                   "-framerate", str(project.fps), "-loop", "1", "-i", panel.render_path,
                   "-t", f"{duration:.5f}", '-frames:v', str(frame_count), '-vf', vf,
                   "-r", str(project.fps), "-an", "-c:v", "libx264", "-threads", str(threads),
                   "-preset", "veryfast" if preview else "medium", "-pix_fmt", "yuv420p", str(clip)]
            _run(cmd, clip_cancel)
        completed = 0
        with ExitStack() as effect_lifetime, ThreadPoolExecutor(max_workers=workers, thread_name_prefix="panel_render") as executor:
            futures = [executor.submit(render_clip, job) for job in jobs]
            try:
                for future in as_completed(futures):
                    future.result(); completed += 1
                    if progress: progress(completed / (len(project.panels) + 2) * 80)
                    if stage: stage({'stage': 'panels', 'completed': completed, 'message': 'Rendering panel motion…'})
            except Exception:
                internal_cancel.set()
                for future in futures: future.cancel()
                raise
        if stage: stage({'stage': 'joining', 'message': 'Joining the panel timeline…'})
        concat = Path(work) / "list.txt"; concat.write_text("\n".join(f"file '{p.as_posix()}'" for p in clips), encoding="utf-8")
        if image_mode:
            if stage: stage({'stage': 'encoding', 'message': 'Finishing the image video...'})
            # Preserve the image-only video stream, adding only the selected music.
            command = ['ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', str(concat)]
            background_music = background_music_path(project); music_volume = background_music_volume(project)
            if background_music:
                if project.background_music_loop and not project.background_music_duration: command.extend(['-stream_loop', '-1'])
                command.extend(['-i', str(background_music), '-filter_complex', music_track_filter(music_volume, music_options, input_label='1:a', duration=video_duration, output='music'),
                                '-map', '0:v:0', '-map', '[music]', '-c:v', 'copy', '-c:a', 'aac', '-t', f'{video_duration:.5f}'])
            else:
                command.extend(['-map', '0:v:0', '-c:v', 'copy', '-an'])
            command.extend(['-movflags', '+faststart', '-fs', str(2 * 1024**3), output]); _run(command, cancel)
            if progress: progress(100)
            return
        video = Path(work) / "video.mp4"; _run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat), "-c", "copy", str(video)], cancel)
        command = ["ffmpeg", "-y", "-i", str(video)]
        has_voice = bool(not image_mode and project.audio_path and Path(project.audio_path).exists())
        background_music = None if image_mode else background_music_path(project); music_volume = background_music_volume(project)
        if has_voice: command.extend(["-i", project.audio_path])
        if background_music:
            if project.background_music_loop and not project.background_music_duration: command.extend(["-stream_loop", "-1"])
            command.extend(["-i", str(background_music)])
        if project.captions and not image_mode:
            ass = Path(work) / "captions.ass"; write_ass(project, str(ass)); ass_path = str(ass).replace("\\", "/").replace(":", "\\:")
            command.extend(["-vf", f"ass='{ass_path}'"])
        command.extend(["-c:v", "libx264", "-preset", "veryfast" if preview else "slow", "-crf", "30" if preview else "18"])
        if background_music:
            if has_voice:
                command.extend(["-filter_complex", mixed_voice_filter(project.voice_speed, project.voice_pitch, project.audio_cuts, music_volume, '1:a', '2:a', music_options), "-map", "0:v:0", "-map", "[mixed]"])
            else:
                command.extend(["-filter_complex", music_track_filter(music_volume, music_options, input_label='1:a', duration=video_duration, output='music'), "-map", "0:v:0", "-map", "[music]"])
            command.extend(["-c:a", "aac", "-t", f"{video_duration:.5f}"])
        elif has_voice:
            if project.voice_speed != 1.0 or project.voice_pitch or project.audio_cuts:
                command.extend(["-filter:a", voice_filter(project.voice_speed, project.voice_pitch, project.audio_cuts)])
            command.extend(["-map", "0:v:0", "-map", "1:a:0", "-c:a", "aac", "-t", f"{video_duration:.5f}"])
        if stage: stage({'stage': 'encoding', 'message': 'Encoding captions, video, and audio…'})
        command.extend(['-threads', str(render_threads()), '-filter_threads', str(render_threads()), '-filter_complex_threads', str(render_threads()), "-movflags", "+faststart", '-fs', str(2 * 1024**3), output]); _run(command, cancel)
        if progress: progress(100)


def export_youtube_copy(source: Path, duration: float, cancel=None) -> Path:
    """Mix the YouTube music into a finished narration export, copying its video stream."""
    destination = source.with_name(f"{source.stem}-yt.mp4")
    if destination.exists():
        raise RenderError(f"{destination.name} already exists.")
    if not YT_BACKGROUND_MUSIC.is_file():
        raise RenderError(f"Background music is missing: {YT_BACKGROUND_MUSIC}")
    partial = destination.with_name(f".{destination.stem}-{uuid4()}.partial.mp4")
    limit = 2 * 1024**3
    try:
        mix = (f"[1:a:0]volume={DEFAULT_BGM_VOLUME}[music];"
               "[0:a:0][music]amix=inputs=2:duration=longest:normalize=0,"
               "alimiter=limit=0.98:level=false:latency=true[mixed]")
        _run(["ffmpeg", "-y", "-i", str(source), "-stream_loop", "-1", "-i", str(YT_BACKGROUND_MUSIC),
              "-filter_complex", mix, "-map", "0:v:0", "-map", "[mixed]", "-c:v", "copy", "-c:a", "aac",
              "-t", f"{duration:.6f}", "-movflags", "+faststart", "-fs", str(limit), str(partial)], cancel)
        if cancel is not None and cancel.is_set():
            raise RenderError("Music export cancelled.")
        if not partial.is_file() or not 32 <= partial.stat().st_size < limit:
            raise RenderError("The music copy could not be saved as a playable MP4 under 2 GiB.")
        # Publish without replacing any file created while FFmpeg was running.
        if os.name == "nt":
            partial.rename(destination)
        else:
            os.link(partial, destination)
        return destination
    finally:
        partial.unlink(missing_ok=True)


def render_image_clip(source, output, width, height, fps, frames, start, settings, preview, threads, cancel, effects=None):
    """Stream authoritative RGB frames into the existing audio-free panel clip stage."""
    command = [os.environ.get('MANHWA_FFMPEG') or 'ffmpeg', '-v', 'error', '-y',
               '-f', 'rawvideo', '-pixel_format', 'rgb24', '-video_size', f'{width}x{height}',
               '-framerate', str(fps), '-i', '-', '-an', '-c:v', 'libx264', '-threads', str(threads),
               '-preset', 'veryfast' if preview else 'medium', '-crf', '30' if preview else '18',
               '-pix_fmt', 'yuv420p', str(output)]
    # File-backed diagnostics cannot fill a pipe while the encoder consumes RGB.
    with tempfile.TemporaryFile() as errors, (nullcontext(effects) if effects is not None else EffectWorker()) as effects:
        process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=errors,
            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == 'win32' else 0)
        finished = threading.Event()
        def guard():
            while not finished.wait(.05):
                if cancel and cancel.is_set():
                    process.kill(); return
        watcher = threading.Thread(target=guard, daemon=True); watcher.start()
        try:
            for index in range(frames):
                raw = effects.frame(source, width, height, start + index / fps, settings, cancel)
                if cancel and cancel.is_set(): raise RenderError('Rendering cancelled.')
                process.stdin.write(raw)
            process.stdin.close()
            process.wait(timeout=120)
            if process.returncode:
                errors.seek(0); raise RenderError(errors.read().decode('utf-8', errors='replace')[-1500:])
        finally:
            finished.set()
            if process.poll() is None: process.kill(); process.wait()
            if not process.stdin.closed: process.stdin.close()
            watcher.join(timeout=1)

def panel_render_duration(project: Project, index: int, *, untimed: bool | None = None) -> float:
    """Keep segment pauses in the output timeline instead of concatenating them away."""
    panel = project.panels[index]
    if images_only(project):
        if not any(item.marker_time is not None for item in project.panels):
            return settings_for(project)["duration"]
        return max(.05, panel.duration or settings_for(project)["duration"])
    if untimed is None:
        untimed = not any(item.duration > 0 for item in project.panels)
    if untimed:
        return 3.0
    timeline_start = 0.0 if index == 0 else panel.start_time
    if index + 1 < len(project.panels):
        timeline_end = project.panels[index + 1].start_time
    else:
        narration_end = project.words[-1].end if project.words else panel.end_time
        timeline_end = max(panel.end_time, narration_end)
    return max(.1, timeline_end - timeline_start)

def preview_validation(project: Project) -> list[str]:
    if not project.panels:
        return ["Add at least one panel before rendering a preview."]
    return [f"Panel source is missing: {Path(path).name}" for path in missing_sources(project) if path != project.audio_path]

def panel_render_timeline(project: Project) -> list[tuple[int, float, float]]:
    """The frame-rounded clip boundaries shared by live preview and export."""
    cursor = 0.0; end_frame = 0; result = []
    untimed = not any(panel.duration > 0 for panel in project.panels)
    for index in range(len(project.panels)):
        cursor += panel_render_duration(project, index, untimed=untimed)
        next_frame = max(end_frame + 1, round(cursor * project.fps))
        result.append((index, end_frame / project.fps, next_frame / project.fps))
        end_frame = next_frame
    return result


def motion_filter(effect, anchor, w, h, fps, duration):
    frames = max(1, round(duration * fps))
    frame_count = max(1, frames - 1)
    progress = f"(on/{frame_count})"
    eased = f"({progress})*({progress})*(3-2*({progress}))"
    z = f"1+0.08*{progress}" if effect == "zoom_in" else "1.15"
    x = "(iw-iw/zoom)/2"; y = "(ih-ih/zoom)/2"
    if anchor == 'left': x = '0'
    elif anchor == 'right': x = 'iw-iw/zoom'
    elif anchor == 'top': y = '0'
    elif anchor == 'bottom': y = 'ih-ih/zoom'
    if effect == "slide_left": x = f"(iw-iw/zoom)*(1-{eased})"
    if effect == "slide_right": x = f"(iw-iw/zoom)*{eased}"
    if effect == "slide_up": y = f"(ih-ih/zoom)*(1-{eased})"
    if effect == "slide_down": y = f"(ih-ih/zoom)*{eased}"
    # Work on a 4x canvas so zoompan's whole-pixel rounding is invisible.
    big_w, big_h = w * 4, h * 4
    scale = (f"scale={big_w}:{big_h}:force_original_aspect_ratio=increase:flags=lanczos,"
             f"crop={big_w}:{big_h}")
    return f"{scale},zoompan=z='{z}':x='{x}':y='{y}':d=1:s={w}x{h}:fps={fps}"

def _run(cmd, cancel=None):
    # FFmpeg's default progress stream can fill a pipe during long renders;
    # limit it to errors so the worker never deadlocks while polling cancellation.
    if cancel and cancel.is_set(): raise RenderError("Rendering cancelled.")
    command = [os.environ.get('MANHWA_FFMPEG') or cmd[0], "-loglevel", "error", *cmd[1:]]
    # The desktop shortcut uses pythonw, so console FFmpeg children need this flag.
    creationflags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
    process = subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, creationflags=creationflags)
    while True:
        if cancel and cancel.is_set():
            process.terminate()
            try: process.communicate(timeout=2)
            except subprocess.TimeoutExpired: process.kill(); process.communicate()
            raise RenderError("Rendering cancelled.")
        try:
            _, stderr = process.communicate(timeout=.1)
            break
        except subprocess.TimeoutExpired: continue
    if process.returncode: raise RenderError(stderr[-1500:])

def shutil_which(name):
    import shutil; return shutil.which(name)
