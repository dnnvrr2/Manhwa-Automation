"""Undoable script alignment and revision-bound local speech jobs."""
from __future__ import annotations

import copy
import math
import json
import threading
from dataclasses import asdict
from pathlib import Path
from uuid import uuid4

from app.core import script_mismatches, update_transcript_from_script
from app.models import Project, Panel, Word, TranscriptSegment, CaptionSettings
from app.phonon import find_fermion, transcribe_with_phonon
from app.voice import cut_time, merge_cuts
from .documents import ProjectReadError
from .history import Change

STORY_EDITS = ('script.replace', 'script.import', 'narration.import', 'transcript.import', 'transcription.apply')
SCRIPT_PAGE = 4000
MAX_WORDS = 12000


def imported_audio(filename):
    if not isinstance(filename, str):
        raise ProjectReadError('INVALID_PARAMS', 'Choose narration or music audio.')
    path = Path(filename).resolve()
    if not path.is_file() or path.suffix.lower() not in {'.wav', '.mp3', '.m4a', '.flac', '.ogg'} or path.stat().st_size > 2 * 1024**3:
        raise ProjectReadError('AUDIO_IMPORT_FAILED', 'Choose WAV, MP3, M4A, FLAC, or OGG audio under 2 GiB.')
    with path.open('rb') as stream:
        header = stream.read(12)
    valid = {'.wav': header[:4] == b'RIFF' and header[8:12] == b'WAVE', '.mp3': header[:3] == b'ID3' or (len(header) >= 2 and header[0] == 255 and header[1] & 224 == 224),
             '.m4a': header[4:8] == b'ftyp', '.flac': header[:4] == b'fLaC', '.ogg': header[:4] == b'OggS'}
    if not valid[path.suffix.lower()]:
        raise ProjectReadError('AUDIO_IMPORT_FAILED', 'The audio header does not match its format. Export a valid audio file and import it again.')
    return path


def words_from(data):
    if not isinstance(data, list) or len(data) > MAX_WORDS:
        raise ProjectReadError('TRANSCRIPT_LIMIT', 'Use a narration of at most 12,000 words. Split a longer chapter into projects.')
    result = []
    for item in data:
        if not isinstance(item, dict) or not isinstance(item.get('text'), str) or not item['text'].strip() or len(item['text']) > 1000:
            raise ProjectReadError('INVALID_TRANSCRIPT', 'A transcript word is invalid. Import narration and transcribe again.')
        start, end = item.get('start'), item.get('end')
        if any(type(t) not in (int, float) or not math.isfinite(t) for t in (start, end)) or start < 0 or end < start or (result and start < result[-1].start):
            raise ProjectReadError('INVALID_TRANSCRIPT', 'Transcript times are invalid. Import narration and transcribe again.')
        result.append(Word(item['text'], start, end))
    return result


def source_words(data):
    return words_from(data.get('source_words') or data.get('words', []))


def rebuild(data):
    if len(data.get('script_text', '').split()) > MAX_WORDS:
        raise ProjectReadError('SCRIPT_LIMIT', 'Use a script of at most 12,000 words. Split a longer chapter into projects.')
    words = source_words(data)
    if not words:
        return
    # Use only known fields in a temporary model; retain every unknown saved field.
    project = Project(script_text=data.get('script_text', ''), source_words=words,
                      voice_speed=data.get('voice_speed', 1), audio_cuts=data.get('audio_cuts', []))
    project.panels = [Panel(path=p.get('path', ''), original_file=p.get('original_file', '')) for p in data['panels']]
    segments = data.get('source_segments') or data.get('segments', [])
    project.source_segments = [TranscriptSegment(s['text'], s['start'], s['end']) for s in segments
                               if isinstance(s, dict) and isinstance(s.get('text'), str)
                               and all(type(s.get(k)) in (float, int) and math.isfinite(s[k]) and s[k] >= 0 for k in ('start', 'end'))
                               and s['end'] >= s['start']]
    settings = data.get('caption_settings', {})
    project.caption_settings = CaptionSettings(grouping=settings.get('grouping', '2'), all_caps=settings.get('all_caps', True))
    update_transcript_from_script(project)
    for key in ('source_words', 'source_segments'):
        if not data.get(key):
            data[key] = [asdict(item) for item in getattr(project, key)]
    for key in ('words', 'segments', 'captions'):
        data[key] = [asdict(item) for item in getattr(project, key)]
    for raw, timed in zip(data['panels'], project.panels):
        raw.update(start_time=timed.start_time, end_time=timed.end_time)


def story_change(store, command, params):
    before = store.data
    after = copy.deepcopy(before)
    if command == 'script.replace':
        if set(params) != {'offset', 'length', 'text'} or any(type(params[k]) is not int or params[k] < 0 for k in ('offset', 'length')) or not isinstance(params['text'], str):
            raise ProjectReadError('INVALID_PARAMS', 'Edit a script page from the current project.')
        script = before.get('script_text', '')
        offset, length, value = params['offset'], params['length'], params['text']
        if offset > len(script) or offset + length > len(script) or length > SCRIPT_PAGE or len(value) > SCRIPT_PAGE or '\x00' in value:
            raise ProjectReadError('INVALID_PARAMS', 'Each script page can contain up to 4,000 characters. Apply before moving to another page.')
        after['script_text'] = script[:offset] + value + script[offset + length:]
        if after['script_text'] == script:
            return Change('Apply script', (), before, before)
    elif command == 'script.import':
        if set(params) != {'path'} or not isinstance(params['path'], str):
            raise ProjectReadError('INVALID_PARAMS', 'Choose a plain text script.')
        path = Path(params['path']).resolve()
        if path.suffix.lower() != '.txt' or not path.is_file() or path.stat().st_size > 1024 * 1024:
            raise ProjectReadError('SCRIPT_IMPORT_FAILED', 'Choose a .txt file under 1 MiB, encoded as UTF-8, UTF-16 with BOM, or Windows ANSI.')
        raw = path.read_bytes()
        if raw.startswith((b'\xff\xfe', b'\xfe\xff')):
            value = raw.decode('utf-16')
        else:
            try:
                value = raw.decode('utf-8-sig')
            except UnicodeDecodeError:
                value = raw.decode('cp1252')
        if '\x00' in value:
            raise ProjectReadError('SCRIPT_IMPORT_FAILED', 'Save the script as UTF-8 plain text and import it again.')
        after['script_text'] = value.replace('\r\n', '\n').replace('\r', '\n')
    elif command == 'narration.import':
        if set(params) != {'path'} or not isinstance(params['path'], str):
            raise ProjectReadError('INVALID_PARAMS', 'Choose narration audio.')
        path = imported_audio(params['path'])
        after.update(audio_path=str(path), audio_cuts=[], transcript_path='', source_words=[], source_segments=[], words=[], segments=[], captions=[])
        for panel in after['panels']:
            panel.update(start_time=0, end_time=0)
    elif command == 'transcript.import':
        if set(params) != {'path'} or not isinstance(params['path'], str):
            raise ProjectReadError('INVALID_PARAMS', 'Choose an ElevenLabs JSON transcript.')
        path = Path(params['path']).resolve()
        if path.suffix.lower() != '.json' or not path.is_file() or path.stat().st_size > 8 * 1024 * 1024:
            raise ProjectReadError('TRANSCRIPT_IMPORT_FAILED', 'Choose an ElevenLabs transcript JSON under 8 MiB.')
        try:
            raw = path.read_bytes()
            if len(raw) > 8 * 1024 * 1024:
                raise ValueError('The transcript exceeds 8 MiB.')
            data = json.loads(raw.decode('utf-8-sig'))
            if not isinstance(data, dict) or not isinstance(data.get('segments'), list):
                raise ValueError('Expected ElevenLabs segments with word timestamps.')
            imported, segments = [], []
            for segment in data['segments']:
                if not isinstance(segment, dict) or not isinstance(segment.get('words', []), list):
                    raise ValueError('Invalid transcript segment.')
                for word in segment.get('words', []):
                    if not isinstance(word, dict): raise ValueError('Invalid transcript word.')
                    imported.append({'text': word.get('text'), 'start': word.get('start_time'), 'end': word.get('end_time')})
                    if len(imported) > MAX_WORDS: raise ValueError('Use at most 12,000 words.')
                if segment.get('text'):
                    start, end = segment.get('start_time'), segment.get('end_time')
                    if not isinstance(segment['text'], str) or len(segment['text']) > 100000 or any(type(t) not in (int, float) or not math.isfinite(t) for t in (start, end)) or start < 0 or end < start:
                        raise ValueError('Invalid transcript segment timing or text.')
                    segments.append(asdict(TranscriptSegment(segment['text'].strip(), start, end)))
            words = words_from(imported)
            if not words: raise ValueError('No timestamped spoken words found.')
        except (ValueError, UnicodeError, KeyError, TypeError) as error:
            raise ProjectReadError('TRANSCRIPT_IMPORT_FAILED', f'Cannot import transcript: {str(error)[:300]}') from error
        after.update(transcript_path=str(path), audio_cuts=[], source_words=[asdict(w) for w in words], source_segments=segments,
                     words=[], segments=[], captions=[])
    elif command == 'transcription.apply':
        if set(params) != {'words'}:
            raise ProjectReadError('INVALID_PARAMS', 'Apply a completed transcription job.')
        words = words_from(params['words'])
        if not words:
            raise ProjectReadError('INVALID_TRANSCRIPT', 'No words were recognized. Check the audio and retry.')
        after.update(source_words=[asdict(w) for w in words], source_segments=[], words=[], segments=[], captions=[])
    rebuild(after)
    label = {'script.replace': 'Apply script', 'script.import': 'Import script', 'narration.import': 'Import narration', 'transcript.import': 'Import transcript', 'transcription.apply': 'Transcribe narration'}[command]
    return Change(label, (), before, after)


def story_page(store, offset, mismatch_offset, cache):
    script = store.data.get('script_text', '')
    if type(offset) is not int or not 0 <= offset <= len(script) or type(mismatch_offset) is not int or mismatch_offset < 0:
        raise ProjectReadError('INVALID_PARAMS', 'Choose a script or review page in this project.')
    if len(script.split()) > MAX_WORDS:
        raise ProjectReadError('SCRIPT_LIMIT', 'This script exceeds the 12,000-word alignment limit. Import a shorter chapter script.')
    if cache.get('revision') != store.revision:
        recognized = source_words(store.data)
        mismatches = script_mismatches(script, recognized)
        cache.update(revision=store.revision, words=recognized, mismatches=mismatches)
    mismatches = cache['mismatches']
    if mismatch_offset > len(mismatches):
        raise ProjectReadError('INVALID_PARAMS', 'The review changed. Return to the first mismatch.')
    speed, cuts = store.data.get('voice_speed', 1), merge_cuts(store.data.get('audio_cuts', []))
    entries = []
    for index, item in enumerate(mismatches[mismatch_offset:mismatch_offset + 5], mismatch_offset):
        entries.append({'index': index, 'kind': item.kind, 'script': item.script_text[:300], 'recognized': item.transcript_text[:300],
                        'excerpt': len(item.script_text) > 300 or len(item.transcript_text) > 300,
                        'start': cut_time(item.start, cuts) / speed, 'end': cut_time(item.end, cuts) / speed,
                        'panelIndex': min(item.paragraph_start - 1, len(store.data['panels']) - 1), 'scriptOffset': item.script_start})
    audio = store.data.get('audio_path', '')
    audio_path = (store.path.parent / audio).resolve() if audio else None
    result = {'kind': 'story-page', 'projectId': store.project_id, 'revision': store.revision,
            'offset': offset, 'length': len(script[offset:offset + SCRIPT_PAGE]), 'total': len(script), 'text': script[offset:offset + SCRIPT_PAGE],
            'paragraphCount': len([line for line in script.splitlines() if line.strip()]), 'wordCount': len(cache['words']),
            'narration': Path(audio).name, 'audioAvailable': bool(audio_path and audio_path.is_file()), 'transcriptionAvailable': bool(find_fermion()),
            'mismatchOffset': mismatch_offset, 'mismatchTotal': len(mismatches), 'mismatches': entries}
    while len(json.dumps(result, ensure_ascii=True).encode()) > 59000 and len(entries) > 1:
        entries.pop()
    return result


class TranscriptionJobs:
    def __init__(self, transcriber=transcribe_with_phonon):
        self.transcriber = transcriber
        self.job = None
        self.words = None
        self.worker = None
        self.cancel = threading.Event()
        self.lock = threading.Lock()

    def close(self):
        self.cancel.set()
        with self.lock:
            if self.job and self.job['state'] in ('preparing', 'transcribing', 'ready'):
                self.job.update(state='cancelled', message='Transcription cancelled. Your previous transcript is unchanged.')
            self.words = None
        if self.worker:
            self.worker.join(timeout=7)

    def start(self, project_id, revision, audio_path):
        self.close()
        cancel = threading.Event()
        job = {'kind': 'transcription-job', 'projectId': project_id, 'revision': revision, 'jobId': str(uuid4()),
               'state': 'preparing', 'message': 'Preparing narration for local transcription.'}
        self.cancel, self.job = cancel, job

        def progress(message):
            with self.lock:
                if not cancel.is_set():
                    job.update(state='transcribing' if message.startswith('Recognizing') else 'preparing', message=message)

        def work():
            try:
                words = self.transcriber(audio_path, cancel=cancel, progress=progress)
                validated = words_from([asdict(w) for w in words])
                if not validated:
                    raise ValueError('No speech was recognized. Check the audio and retry.')
                with self.lock:
                    if not cancel.is_set() and self.job is job:
                        self.words = [asdict(w) for w in validated]
                        job.update(state='ready', message='Transcription ready. Apply it to update alignment and captions.')
            except Exception as error:
                with self.lock:
                    if not cancel.is_set() and self.job is job:
                        job.update(state='error', message=str(error)[:1200] + ' Your previous transcript is unchanged.')

        self.worker = threading.Thread(target=work, name='local-transcription', daemon=True)
        self.worker.start()
        return self.snapshot()

    def snapshot(self):
        with self.lock:
            return dict(self.job)
