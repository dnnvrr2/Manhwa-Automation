"""Voice speed and pitch processing shared by preview and final render."""

from __future__ import annotations

import shutil
import os
import subprocess
import sys
from threading import Event
from pathlib import Path


def cut_time(seconds: float, cuts) -> float:
    # Callers merge cuts first. Use a fixed anchor inside a removed interval,
    # avoiding tiny backwards timestamps from floating point cancellation.
    removed, anchor = 0.0, None
    for start, end in cuts:
        if start <= seconds <= end:
            anchor = start
        elif end < seconds:
            removed += end - start
    return max(0.0, (seconds if anchor is None else anchor) - removed)


def default_music_path() -> Path | None:
    for root in (Path.cwd(), Path(sys.executable).resolve().parent, Path(__file__).resolve().parent.parent):
        candidate = root / 'assets' / 'background_music.mp3'
        if candidate.is_file():
            return candidate
    return None


def merge_cuts(cuts):
    merged = []
    for start, end in sorted((start, end) for start, end in cuts):
        if end <= start:
            continue
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(end, merged[-1][1]))
        else:
            merged.append((start, end))
    return merged


def voice_filter(speed: float, pitch: int, cuts=()) -> str:
    """Change pitch in semitones, then change tempo without shifting pitch again."""
    if not 0.5 <= speed <= 2.0 or not -12 <= pitch <= 12:
        raise ValueError("Voice speed or pitch is outside the supported range.")
    filters = []
    if pitch:
        ratio = 2 ** (pitch / 12)
        filters.extend(("aresample=48000", f"asetrate={48000 * ratio:.6f}",
                        "aresample=48000", f"atempo={1 / ratio:.6f}"))
    if speed != 1.0:
        filters.append(f"atempo={speed:.6f}")
    chain = ",".join(filters) if filters else "anull"
    cuts = merge_cuts(cuts)
    if not cuts:
        return chain
    keeps, cursor = [], 0.0
    for start, end in cuts:
        if start > cursor:
            keeps.append((cursor, start))
        cursor = end
    keeps.append((cursor, None))
    count = len(keeps)
    parts = [f"asplit={count}" + "".join(f"[cut_src{i}]" for i in range(count))]
    for i, (start, end) in enumerate(keeps):
        trim = f"atrim=start={start:.9f}" + (f":end={end:.9f}" if end is not None else "")
        parts.append(f"[cut_src{i}]{trim},asetpts=PTS-STARTPTS[cut_keep{i}]")
    parts.append("".join(f"[cut_keep{i}]" for i in range(count)) + f"concat=n={count}:v=0:a=1,{chain}")
    return ";".join(parts)


def music_track_filter(volume: float, options=None, *, input_label='0:a', duration=0.0, loop=True, output='music') -> str:
    options = options or {}
    loop = options.get('loop', loop)
    source_start = float(options.get('sourceStart', 0)); source_end = float(options.get('sourceEnd', 0)); source_duration=float(options.get('sourceDuration',0))
    placement_start = float(options.get('placementStart', 0)); placement_end = float(options.get('placementEnd', 0))
    fade_in = float(options.get('fadeIn', 0)); fade_out = float(options.get('fadeOut', 0))
    values = (volume, source_start, source_end, source_duration, placement_start, placement_end, fade_in, fade_out, duration)
    if any(not isinstance(value, (int, float)) or not 0 <= value <= 3600 for value in values) or volume > 1:
        raise ValueError('Music timing or volume is outside the supported range.')
    if source_end and source_end <= source_start: raise ValueError('Music source end must follow source start.')
    excerpt_end = source_end or source_duration
    if source_duration and (source_start >= source_duration or (excerpt_end and excerpt_end > source_duration)):
        raise ValueError('Music source excerpt is outside the audio duration.')
    if placement_end and placement_end <= placement_start: raise ValueError('Music end must follow its chapter start.')
    if fade_in > 30 or fade_out > 30 or (placement_end and fade_in + fade_out > placement_end - placement_start):
        raise ValueError('Music fades must fit inside the selected chapter interval.')
    chain = [f'atrim=start={source_start:.6f}' + (f':end={excerpt_end:.6f}' if excerpt_end else ''), 'asetpts=PTS-STARTPTS', 'aresample=48000']
    if loop and excerpt_end:
        samples=round((excerpt_end-source_start)*48000)
        if samples < 1: raise ValueError('Music excerpt is too short to loop.')
        chain.append(f'aloop=loop=-1:size={samples}')
    chain.append(f'volume={volume:.6f}')
    if fade_in: chain.append(f'afade=t=in:st=0:d={fade_in:.6f}')
    interval_end = placement_end or duration
    interval_length = max(0.0, interval_end - placement_start) if interval_end else 0.0
    if fade_out and interval_length > 0:
        chain.append(f'afade=t=out:st={max(0.0, interval_length-fade_out):.6f}:d={fade_out:.6f}')
    if placement_start: chain.append(f'adelay={round(placement_start*1000)}|{round(placement_start*1000)}')
    if interval_end: chain.append(f'atrim=duration={interval_end:.6f}')
    chain.append(f'anull[{output}]')
    return f'[{input_label}]' + ','.join(chain)


def mixed_voice_filter(speed: float, pitch: int, cuts, volume: float, voice_input='0:a', music_input='1:a', music_options=None) -> str:
    if type(volume) not in (float, int) or not 0 <= volume <= 1:
        raise ValueError('Music volume must be between 0 and 1.')
    options = music_options or {}
    voice = f'[{voice_input}]{voice_filter(speed, pitch, cuts)}[voice]'
    music = music_track_filter(volume, options, input_label=music_input, duration=options.get('duration', 0), output='bgm')
    if options.get('ducking'):
        duck = f'[bgm][voice]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=250[ducked]'
        mix = '[voice][ducked]'
    else:
        duck = ''; mix = '[voice][bgm]'
    return f'{voice};{music};{duck}{mix}amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.98:level=false:latency=true[mixed]'


def render_voice_preview(audio_path: str, output_path: str, speed: float, pitch: int, cuts=(), *, cancel: Event | None = None,
                         music_path: str = '', music_volume: float = .16, music_options=None) -> str:
    """Create a temporary processed voice file for synchronized timeline playback."""
    ffmpeg = os.environ.get("MANHWA_FFMPEG") or shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("FFmpeg was not found on PATH; voice preview cannot be prepared.")
    output = Path(output_path)
    output.parent.mkdir(parents=True, exist_ok=True)
    flags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
    command = [ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-i', audio_path]
    if music_path:
        if not Path(music_path).is_file():
            raise RuntimeError('Music is missing. Restore its file or remove music from the project.')
        options = music_options or {}
        if options.get('loop', True) and not options.get('sourceDuration'): command.extend(['-stream_loop', '-1'])
        command.extend(['-i', music_path, '-filter_complex', mixed_voice_filter(speed, pitch, cuts, music_volume, music_options=options), '-map', '[mixed]'])
    else:
        command.extend(['-af', voice_filter(speed, pitch, cuts)])
    command.extend(['-vn', '-ac', '2', '-c:a', 'pcm_s16le', '-fs', str(2 * 1024**3), str(output)])
    process = subprocess.Popen(
        command,
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace", creationflags=flags,
    )
    while True:
        if cancel is not None and cancel.is_set():
            process.kill()
            process.communicate()
            output.unlink(missing_ok=True)
            raise RuntimeError("Narration preparation was cancelled.")
        try:
            _, stderr = process.communicate(timeout=0.2)
            break
        except subprocess.TimeoutExpired:
            continue
    if process.returncode:
        output.unlink(missing_ok=True)
        raise RuntimeError(f"Could not prepare voice preview: {stderr.strip()[-800:]}")
    if output.stat().st_size >= 2 * 1024**3:
        output.unlink(missing_ok=True)
        raise RuntimeError('Prepared audio exceeds 2 GiB. Use a shorter recording or split the chapter.')
    return str(output)
