"""Optional live smoke check using the installed Phonon runtime and supplied speech."""
import hashlib
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.service.projects import ProjectSession

root = Path(__file__).resolve().parents[1]
audio = Path(sys.argv[1]).resolve()
original = hashlib.sha256(audio.read_bytes()).hexdigest()
project = root / 'build' / 'live-transcription-project.json'
project.write_text(json.dumps({'name': 'Live local transcription', 'panels': [{'path': ''}, {'path': ''}],
                               'audio_path': str(audio), 'voice_speed': 1, 'script_text': 'The hero opened the door.\nHe walked into the garden.'}), encoding='utf-8')
session = ProjectSession()
started = time.monotonic()
try:
    summary = session.open(str(project)); project_id = summary['projectId']
    job = session.story(project_id, 0, 'start', {})
    while job['state'] in ('preparing', 'transcribing'):
        if time.monotonic() - started > 180:
            session.story(project_id, 0, 'cancel', {'jobId': job['jobId']})
            raise RuntimeError('Live smoke check exceeded three minutes.')
        time.sleep(.25)
        job = session.story(project_id, 0, 'status', {'jobId': job['jobId']})
    if job['state'] != 'ready': raise RuntimeError(job['message'])
    summary = session.story(project_id, 0, 'apply', {'jobId': job['jobId']})
    words = session.store.data['source_words']
    assert words and summary['revision'] == 1 and summary['readiness']['captionCount'] > 0
    assert hashlib.sha256(audio.read_bytes()).hexdigest() == original
    report = {'ok': True, 'recognizer': 'installed Phonon 2', 'elapsedSeconds': round(time.monotonic() - started, 2),
              'recognized': ' '.join(w['text'] for w in words), 'wordCount': len(words), 'duration': words[-1]['end'],
              'panelTimings': [[p['startTime'], p['endTime']] for p in session.panels], 'sourceUnchanged': True}
    (root / 'build' / 'frontend-transcription-live-check.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps(report))
finally:
    session.close()
