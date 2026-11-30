"""Copy a real saved chapter and its available media into an isolated test folder."""
import copy
import hashlib
import json
from pathlib import Path
import shutil
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from app.service.projects import ProjectSession


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def prepare(source):
    source = Path(source).resolve()
    if source.parent != root / 'projects' or source.suffix != '.json' or source.name.endswith('.autosave.json'):
        raise ValueError('Choose a saved chapter JSON from this checkout projects folder.')
    data = json.loads(source.read_text(encoding='utf-8-sig'))
    session = ProjectSession()
    try:
        summary = session.open(str(source))
        page = session.export_action(summary['projectId'], summary['revision'], 'read', {})
        if page['exportIssues']:
            raise ValueError('This saved chapter needs attention before export: ' + '; '.join(page['exportIssues']))
    finally:
        session.close()
    fixture = Path(tempfile.mkdtemp(prefix='real-chapter-check-fixtures-', dir=root / 'build')).resolve()
    if fixture.parent != (root / 'build').resolve():
        raise ValueError('Invalid chapter test folder.')
    (fixture / 'media').mkdir()
    original_files = {p.resolve() for p in (root / 'projects').glob('*.json')}
    mapping = {}

    def rebase(value):
        if not value:
            return value
        path = Path(value)
        path = (source.parent / path).resolve() if not path.is_absolute() else path.resolve()
        if not path.is_file():
            return str(path)
        if path not in mapping:
            target = fixture / 'media' / f'{len(mapping) + 1:03d}-{path.name}'
            shutil.copyfile(path, target)
            mapping[path] = target
            original_files.add(path)
        return mapping[path].relative_to(fixture).as_posix()

    cloned = copy.deepcopy(data)
    for key in ('audio_path', 'transcript_path', 'background_music_path'):
        if key in cloned:
            cloned[key] = rebase(cloned[key])
    for panel in cloned['panels']:
        for key in ('path', 'crop_path'):
            if key in panel:
                panel[key] = rebase(panel[key])
        original = panel.get('original_file', '')
        if original and Path(original).is_absolute() and Path(original).is_file():
            panel['original_file'] = rebase(original)
    (fixture / 'chapter.json').write_text(json.dumps(cloned, ensure_ascii=False, indent=2), encoding='utf-8')
    manifest = {'name': data['name'], 'sourceProject': str(source), 'panelCount': len(data['panels']),
                'wordCount': len(data.get('words', [])), 'duration': page['duration'], 'resolution': page['resolution'], 'fps': page['fps'],
                'originals': [{'path': str(p), 'sha256': digest(p)} for p in sorted(original_files)],
                'copiedMedia': [{'file': p.relative_to(fixture).as_posix(), 'sha256': digest(p)} for p in mapping.values()],
                'sourceCopyMap': [{'source': str(s), 'copy': p.relative_to(fixture).as_posix()} for s, p in mapping.items()]}
    (fixture / 'real-chapter-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    print(str(fixture))


if __name__ == '__main__':
    prepare(sys.argv[1])
