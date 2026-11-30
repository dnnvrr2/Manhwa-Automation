"""Original-clock word cuts and processed-clock transcript pages."""
from __future__ import annotations

import bisect
import copy
import heapq
import json
import math
from pathlib import Path
from difflib import SequenceMatcher
import re
import hashlib
import os
import shutil
import subprocess
import json
import sys
import tempfile

from app.core import delete_transcript_words, normalized_word
from app.models import Project
from app.voice import cut_time, merge_cuts
from .documents import ProjectReadError
from .history import Change
from .story import source_words, rebuild, imported_audio

AUDIO_EDITS = ('transcript.cut', 'audio.settings', 'music.import', 'music.settings', 'music.remove')


def original_times(data):
    return bool(data.get('source_words')) or (data.get('voice_speed', 1) == 1 and not data.get('audio_cuts'))


def explicit_music(data):
    if data.get('background_music_enabled') is None:
        data['background_music_enabled'] = bool(data.get('background_music_path'))


def probe_audio_duration(path):
    import shutil
    ffprobe = os.environ.get('MANHWA_FFPROBE')
    if not ffprobe:
        ffmpeg = os.environ.get('MANHWA_FFMPEG')
        sibling = Path(ffmpeg).with_name('ffprobe.exe' if os.name == 'nt' else 'ffprobe') if ffmpeg else None
        ffprobe = str(sibling) if sibling and sibling.is_file() else shutil.which('ffprobe')
    if not ffprobe:
        raise ProjectReadError('FFPROBE_MISSING', 'FFprobe is required to inspect music. Restore the bundled media tools or install FFmpeg tools.')
    try:
        result = subprocess.run([ffprobe,'-v','error','-show_entries','format=duration','-of','json',str(path)],
                                capture_output=True, text=True, timeout=20, check=True)
        duration = float(json.loads(result.stdout)['format']['duration'])
        if not math.isfinite(duration) or not 0 < duration <= 3600: raise ValueError()
        return duration
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError, json.JSONDecodeError):
        raise ProjectReadError('AUDIO_IMPORT_FAILED', 'Could not read the music duration. Check the audio file and retry.') from None


def rescale_legacy(data, ratio):
    # Processed-only legacy projects cannot recover cut coordinates, but their
    # existing processed timeline can be rescaled without inventing raw words.
    for key in ('words', 'segments', 'captions', 'panels'):
        for item in data.get(key, []):
            names = ('start_time', 'end_time') if key == 'panels' else ('start', 'end')
            for name in names:
                if name in item:
                    value = item[name]
                    if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
                        raise ProjectReadError('INVALID_TRANSCRIPT', 'Saved timing is invalid. Transcribe narration again before changing speed.')
                    item[name] = value * ratio
            if key == 'captions':
                for word in item.get('words', []):
                    for name in ('start', 'end'):
                        value = word.get(name)
                        if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
                            raise ProjectReadError('INVALID_TRANSCRIPT', 'Saved caption timing is invalid. Transcribe narration again.')
                        word[name] = value * ratio


def audio_change(store, command, params):
    before = store.data
    after = copy.deepcopy(before)
    if command == 'transcript.cut':
        first, last = params.get('first'), params.get('last')
        words = source_words(before)
        if set(params) != {'first', 'last'} or type(first) is not int or type(last) is not int or not 0 <= first < last <= len(words) or last - first > 1000:
            raise ProjectReadError('INVALID_PARAMS', 'Select a range of up to 1,000 recognized words from this project.')
        if not original_times(before):
            raise ProjectReadError('ORIGINAL_TIMES_REQUIRED', 'This older project has processed timestamps only. Transcribe narration again before cutting words.')
        start, end = words[first].start, max(w.end for w in words[first:last])
        if end > start and ((first and max(w.end for w in words[:first]) > start + 1e-6) or (last < len(words) and words[last].start < end - 1e-6)):
            raise ProjectReadError('OVERLAPPING_WORDS', 'The selected audio overlaps neighboring words. Extend the selection to include the overlapping words, or transcribe again.')
        target = [normalized_word(m.group()) for m in re.finditer(r'\S+', before.get('script_text', ''))]
        for op, a, b, c, d in SequenceMatcher(None, [normalized_word(w.text) for w in words], target, autojunk=False).get_opcodes():
            if op == 'replace' and b - a != d - c and first < b and last > a and not (first <= a and last >= b):
                raise ProjectReadError('AMBIGUOUS_SCRIPT_CUT', 'These words map to a different-length script passage. Select the whole changed passage or correct the script before cutting.')
        model = Project(script_text=before.get('script_text', ''), source_words=words,
                        audio_cuts=merge_cuts(before.get('audio_cuts', [])), voice_speed=before.get('voice_speed', 1))
        delete_transcript_words(model, first, last)
        model.audio_cuts = merge_cuts([*before.get('audio_cuts', []), (start, end)])
        raw = before.get('source_words') or before.get('words', [])
        after.update(script_text=model.script_text, source_words=copy.deepcopy(raw[:first] + raw[last:]), source_segments=[],
                     audio_cuts=[list(cut) for cut in model.audio_cuts], words=[], segments=[], captions=[])
        for panel in after['panels']:
            panel.update(start_time=0, end_time=0)
        explicit_music(after)
        rebuild(after)
    elif command == 'audio.settings':
        speed, pitch = params.get('speed'), params.get('pitch')
        volume, enabled = params.get('volume'), params.get('enabled')
        base_keys = {'speed', 'pitch', 'volume', 'enabled'}
        music_keys = {'musicSourceStart','musicSourceEnd','musicStart','musicEnd','musicLoop','musicFadeIn','musicFadeOut','musicDucking'}
        if set(params) not in (base_keys, base_keys | music_keys) or type(speed) not in (int, float) or not math.isfinite(speed) or not .5 <= speed <= 2 or type(pitch) is not int or not -12 <= pitch <= 12 or type(volume) not in (int, float) or not math.isfinite(volume) or not 0 <= volume <= 1 or type(enabled) is not bool:
            raise ProjectReadError('INVALID_PARAMS', 'Choose speed from 0.5 to 2 and pitch from -12 to +12 semitones.')
        music_defaults = {
            'background_music_source_start':0.0, 'background_music_source_end':0.0, 'background_music_start':0.0,
            'background_music_end':0.0, 'background_music_loop':True, 'background_music_fade_in':0.0,
            'background_music_fade_out':0.0, 'background_music_ducking':False}
        music = {key: before.get(key, default) for key, default in music_defaults.items()}
        if music_keys <= set(params):
            numeric = ('musicSourceStart','musicSourceEnd','musicStart','musicEnd','musicFadeIn','musicFadeOut')
            if any(type(params[key]) not in (int,float) or not math.isfinite(params[key]) or not 0 <= params[key] <= 3600 for key in numeric):
                raise ProjectReadError('INVALID_PARAMS', 'Music timing values must be between 0 and 3,600 seconds.')
            if type(params['musicLoop']) is not bool or type(params['musicDucking']) is not bool:
                raise ProjectReadError('INVALID_PARAMS', 'Music loop and ducking must be enabled or disabled.')
            if (params['musicSourceEnd'] and params['musicSourceEnd'] <= params['musicSourceStart']) or (params['musicEnd'] and params['musicEnd'] <= params['musicStart']):
                raise ProjectReadError('INVALID_PARAMS', 'Music end times must follow their start times.')
            if params['musicFadeIn'] > 30 or params['musicFadeOut'] > 30:
                raise ProjectReadError('INVALID_PARAMS', 'Music fades may not exceed 30 seconds.')
            music = {'background_music_source_start':params['musicSourceStart'], 'background_music_source_end':params['musicSourceEnd'],
                     'background_music_start':params['musicStart'], 'background_music_end':params['musicEnd'],
                     'background_music_loop':params['musicLoop'], 'background_music_fade_in':params['musicFadeIn'],
                     'background_music_fade_out':params['musicFadeOut'], 'background_music_ducking':params['musicDucking']}
        old_speed, old_pitch = before.get('voice_speed', 1), before.get('voice_pitch', 0)
        old_enabled = before.get('background_music_enabled')
        if old_enabled is None:
            old_enabled = bool(before.get('background_music_path'))
        if (speed, pitch, volume, enabled) == (old_speed, old_pitch, before.get('background_music_volume', .16), old_enabled) and all(before.get(key, music_defaults[key]) == value for key, value in music.items()):
            return Change('Change voice settings', (), before, before)
        after.update(voice_speed=speed, voice_pitch=pitch, background_music_volume=volume, background_music_enabled=enabled, **music)
        if speed != old_speed:
            if before.get('source_words'):
                after['audio_cuts'] = [list(cut) for cut in merge_cuts(before.get('audio_cuts', []))]
                rebuild(after)
            else:
                rescale_legacy(after, old_speed / speed)
    elif command == 'music.import':
        if set(params) != {'path'}:
            raise ProjectReadError('INVALID_PARAMS', 'Choose music through the audio picker.')
        source = imported_audio(params['path'])
        source_duration = probe_audio_duration(source)
        digest = hashlib.sha256()
        with source.open('rb') as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b''):
                digest.update(block)
        asset_id = digest.hexdigest()
        assert store.path is not None
        sidecar = Path(str(store.path.with_suffix('')) + '.media')
        sidecar.mkdir(parents=True, exist_ok=True)
        if sidecar.resolve() != sidecar:
            raise ProjectReadError('INVALID_PROJECT', 'Project media folder may not redirect outside its project directory.')
        folder = sidecar / 'music'; folder.mkdir(parents=True, exist_ok=True)
        if folder.resolve().parent != sidecar.resolve():
            raise ProjectReadError('INVALID_PROJECT', 'Project music folder may not redirect outside project media.')
        destination = folder / f'{asset_id}{source.suffix.lower()}'
        destination_ok = False
        if destination.is_file():
            if destination.resolve().parent != folder.resolve():
                raise ProjectReadError('INVALID_PROJECT', 'Project music asset may not redirect outside its music folder.')
            existing = hashlib.sha256()
            with destination.open('rb') as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b''): existing.update(block)
            destination_ok = existing.hexdigest() == asset_id
        if not destination_ok:
            pending = None
            try:
                with tempfile.NamedTemporaryFile(dir=folder, prefix='.music-', suffix='.tmp', delete=False) as temp:
                    pending = Path(temp.name)
                    with source.open('rb') as input_stream:
                        shutil.copyfileobj(input_stream, temp, 1024 * 1024)
                    temp.flush(); os.fsync(temp.fileno())
                check = hashlib.sha256()
                with pending.open('rb') as stream:
                    for block in iter(lambda: stream.read(1024 * 1024), b''):
                        check.update(block)
                if check.hexdigest() != asset_id:
                    raise ProjectReadError('MUSIC_COPY_FAILED', 'Music copy failed its integrity check.')
                os.replace(pending, destination)
            finally:
                if pending: pending.unlink(missing_ok=True)
        relative = os.path.relpath(destination, store.path.parent)
        after.update(background_music_path=relative, background_music_enabled=True,
                     background_music_managed=True, background_music_sha256=asset_id, background_music_duration=source_duration,
                     background_music_source_start=0, background_music_source_end=0, background_music_start=0, background_music_end=0,
                     background_music_loop=True, background_music_fade_in=0, background_music_fade_out=0)
    elif command == 'music.settings':
        volume, enabled = params.get('volume'), params.get('enabled')
        if set(params) != {'volume', 'enabled'} or type(volume) not in (int, float) or not math.isfinite(volume) or not 0 <= volume <= 1 or type(enabled) is not bool:
            raise ProjectReadError('INVALID_PARAMS', 'Choose music volume from 0% to 100%, and whether to include music.')
        after.update(background_music_volume=volume, background_music_enabled=enabled)
    elif command == 'music.remove':
        if params:
            raise ProjectReadError('INVALID_PARAMS', 'Remove the music configured for this project.')
        after.update(background_music_path='', background_music_enabled=False,
                     background_music_managed=False, background_music_sha256='', background_music_duration=0,
                     background_music_source_start=0, background_music_source_end=0, background_music_start=0, background_music_end=0,
                     background_music_loop=True, background_music_fade_in=0, background_music_fade_out=0, background_music_ducking=False)
    label = {'transcript.cut': 'Cut transcript words', 'audio.settings': 'Change voice settings', 'music.import': 'Import music',
             'music.settings': 'Change music settings', 'music.remove': 'Remove music'}[command]
    return Change(label, (), before, after)


def audio_page(store, audio, panels, offset, seconds, cache):
    if cache.get('revision') != store.revision:
        raw = source_words(store.data)
        cuts, speed = audio['cuts'], audio['speed']
        is_original = original_times(store.data)
        mapped = [(cut_time(w.start, cuts) / speed, cut_time(w.end, cuts) / speed) if is_original else (w.start, w.end) for w in raw]
        intervals = sorted((p['startTime'], p['index'], p['endTime']) for p in panels if p['endTime'] > p['startTime'])
        active, cursor, entries = [], 0, []
        for index, (word, (start, end)) in enumerate(zip(raw, mapped)):
            clock = start + .000001
            while cursor < len(intervals) and intervals[cursor][0] <= clock:
                _, panel_index, panel_end = intervals[cursor]; heapq.heappush(active, (panel_index, panel_end)); cursor += 1
            while active and active[0][1] <= clock:
                heapq.heappop(active)
            entries.append({'index': index, 'text': word.text, 'start': start, 'end': end,
                            'originalStart': word.start if is_original else None, 'originalEnd': word.end if is_original else None,
                            'panelIndex': active[0][0] if active else -1})
        cache.update(revision=store.revision, words=entries, original=is_original, starts=[e['start'] for e in entries])
    entries = cache['words']
    if seconds is not None:
        if type(seconds) not in (int, float) or not math.isfinite(seconds) or seconds < 0:
            raise ProjectReadError('INVALID_PARAMS', 'Choose a finite playback time.')
        index = next((e['index'] for e in entries if e['end'] > e['start'] and e['start'] <= seconds + .000001 < e['end']),
                     max(0, min(len(entries) - 1, bisect.bisect_right(cache['starts'], seconds) - 1)))
        offset = index
    if type(offset) is not int or not 0 <= offset <= len(entries):
        raise ProjectReadError('INVALID_PARAMS', 'Choose a transcript page from this project.')
    music = audio['musicPath']
    result = {'kind': 'audio-page', 'projectId': store.project_id, 'revision': store.revision, 'offset': offset, 'total': len(entries),
              'canCut': bool(entries) and cache['original'], 'cutReason': '' if cache['original'] else 'Original timestamps are missing. Transcribe narration again before cutting.',
              'speed': audio['speed'], 'pitch': audio['pitch'], 'cutCount': len(audio['cuts']), 'music': Path(music).name[:256],
              'musicEnabled': audio['musicEnabled'], 'musicVolume': audio['musicVolume'], 'musicMissing': bool(audio['musicEnabled'] and (not music or not Path(music).is_file())),
              'legacyMusic': store.data.get('background_music_enabled') is None and not store.data.get('background_music_path'),
              'musicSourceStart':store.data.get('background_music_source_start',0), 'musicSourceEnd':store.data.get('background_music_source_end',0),
              'musicSourceDuration':audio.get('musicOptions',{}).get('sourceDuration',store.data.get('background_music_duration',0)),
              'musicStart':store.data.get('background_music_start',0), 'musicEnd':store.data.get('background_music_end',0),
              'musicLoop':store.data.get('background_music_loop',True), 'musicFadeIn':store.data.get('background_music_fade_in',0),
              'musicFadeOut':store.data.get('background_music_fade_out',0), 'musicDucking':store.data.get('background_music_ducking',False),
              'musicPath':music,
              'words': []}
    for entry in entries[offset:offset + 100]:
        result['words'].append(entry)
        if len(json.dumps(result, ensure_ascii=True).encode()) > 59000:
            result['words'].pop(); break
    return result
