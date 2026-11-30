"""Authoritative project state, revision-safe commands, saves and autosave recovery."""
from __future__ import annotations

import copy
import hashlib
import json
import os
import shutil
import time
from pathlib import Path
from typing import Any, Callable
from uuid import uuid4

from app.models import EFFECTS, ANCHORS
from .documents import (RECOVERY_FIELD, ProjectReadError, atomic_write, content_digest,
                        digest, encoded, file_digest, migrate, project_path, read_bytes, rebase_media)
from .history import Change, EditHistory
from .panel_edits import EDIT_COMMANDS, panel_change
from .story import STORY_EDITS, story_change
from .audio_edits import AUDIO_EDITS, audio_change


class ProjectStore:
    def __init__(self, validate: Callable):
        self.validate = validate
        self.data: dict[str, Any] | None = None
        self.path: Path | None = None
        self.project_id = ''
        self.revision = 0
        self.history = EditHistory()
        self.saved_content: str | None = None
        self.disk_digest: str | None = None
        self.autosave_digest: str | None = None
        self.autosave_state = 'none'
        self.autosave_message = ''
        self.recovered = False

    @staticmethod
    def autosave_path(path: Path) -> Path:
        return Path(str(path) + '.autosave.json')

    def create(self, filename: str):
        from app.models import Project
        path = project_path(filename)
        if path.exists() or self.autosave_path(path).exists():
            raise ProjectReadError('PROJECT_EXISTS', 'Choose a new filename. An existing project or recovery copy is already at this location.')
        data = json.loads(encoded(Project(name=path.stem, background_music_enabled=False).to_dict()))
        data['schema_version'] = 1
        self.validate(data, path)
        atomic_write(path, data, None, create_only=True)
        self.open(str(path))

    def inspect_recovery(self, filename: str):
        path = project_path(filename)
        candidate = self.autosave_path(path)
        result = {'kind': 'recovery', 'available': False, 'token': '', 'name': '', 'timestamp': 0,
                  'conflict': False, 'message': ''}
        if not candidate.exists():
            return result
        try:
            raw = read_bytes(candidate)
            data = migrate(raw)
            summary, _, _ = self.validate(data, path)
            metadata = json.loads(raw.decode('utf-8-sig')).get(RECOVERY_FIELD, {})
            if not isinstance(metadata, dict):
                metadata = {}
            original = read_bytes(path) if path.exists() else None
            try:
                saved = migrate(original) if original is not None else None
            except ProjectReadError:
                saved = None
            if saved is not None and (candidate.stat().st_mtime_ns <= path.stat().st_mtime_ns or content_digest(data) == content_digest(saved)):
                return result
            if metadata.get('format') == 'manhwa-autosave-v1':
                if metadata.get('sourcePath') != str(path) or metadata.get('dataDigest') != content_digest(data):
                    raise ProjectReadError('INVALID_RECOVERY', 'The recovery file does not match this project.')
                conflict = original is None or metadata.get('baseDigest') != digest(original)
            else:
                # Legacy Qt autosaves are ordinary project JSON files.
                if path.exists() and candidate.stat().st_mtime_ns <= path.stat().st_mtime_ns:
                    return result
                conflict = saved is None
            result.update(available=True, token=digest(raw), name=summary['name'], timestamp=candidate.stat().st_mtime,
                          conflict=conflict, message='Recovered work is available.' if not conflict else 'The saved project changed after this recovery copy was created. Review the recovered work and use Save as if needed.')
        except (OSError, ValueError, KeyError) as error:
            result['message'] = f'The recovery file could not be read. Your saved project is still available. {str(error)[:400]}'
        return result

    def open(self, filename: str, recovery_token: str | None = None):
        path = project_path(filename)
        original = read_bytes(path) if path.exists() else None
        if recovery_token is not None:
            candidate = self.inspect_recovery(filename)
            if not candidate['available'] or candidate['token'] != recovery_token:
                raise ProjectReadError('RECOVERY_CHANGED', 'The recovery copy changed. Choose the project again to review the latest copy.')
            recovery_raw = read_bytes(self.autosave_path(path))
            if digest(recovery_raw) != recovery_token:
                raise ProjectReadError('RECOVERY_CHANGED', 'The recovery copy changed while opening it. Try again.')
            data = migrate(recovery_raw)
        else:
            if original is None:
                raise ProjectReadError('PROJECT_READ_FAILED', 'The project file is missing. Choose an existing project or its recovery copy.')
            data = migrate(original)
        self.validate(data, path)
        try:
            autosave_fingerprint = file_digest(self.autosave_path(path))
            autosave_error = ''
        except (OSError, ValueError):
            autosave_fingerprint = None
            autosave_error = 'The existing recovery file is unreadable. Use Save as for a new recovery location.'
        try:
            saved_content = content_digest(migrate(original)) if original is not None else None
        except ProjectReadError:
            saved_content = None
        # Commit after complete validation. Failed opens leave current work/history intact.
        self.data, self.path = data, path
        self.project_id, self.revision = str(uuid4()), 0
        self.history = EditHistory()
        self.disk_digest = digest(original) if original is not None else None
        self.saved_content = saved_content
        self.autosave_digest = autosave_fingerprint
        self.autosave_state, self.autosave_message = ('error' if autosave_error else 'saved' if recovery_token else 'none'), autosave_error
        self.recovered = recovery_token is not None

    @property
    def dirty(self):
        return self.data is not None and content_digest(self.data) != self.saved_content

    def require(self, project_id: str, revision: int):
        if self.data is None or project_id != self.project_id:
            raise ProjectReadError('STALE_PROJECT', 'The project changed. Refresh before applying this action.')
        if type(revision) is not int or revision != self.revision:
            raise ProjectReadError('REVISION_CONFLICT', 'The project changed before this action completed. Refresh and try again.')

    def status(self):
        return {'revision': self.revision, 'dirty': self.dirty, 'canUndo': bool(self.history.undo), 'canRedo': bool(self.history.redo),
                'undoLabel': self.history.undo[-1].label if self.history.undo else '',
                'redoLabel': self.history.redo[-1].label if self.history.redo else '',
                'autosaveState': self.autosave_state, 'autosaveMessage': self.autosave_message,
                'recovered': self.recovered, 'schemaVersion': 1}

    def execute(self, project_id: str, revision: int, command: str, params: dict):
        self.require(project_id, revision)
        assert self.data is not None
        if command == 'caption.settings':
            from .exports import caption_change
            change = caption_change(self, params)
        elif command in AUDIO_EDITS:
            change = audio_change(self, command, params)
        elif command in STORY_EDITS:
            change = story_change(self, command, params)
        elif command in EDIT_COMMANDS:
            change = panel_change(self, command, params)
        elif command == 'project.rename':
            name = params.get('name')
            if set(params) != {'name'} or not isinstance(name, str) or not name.strip() or len(name) > 512 or '\x00' in name:
                raise ProjectReadError('INVALID_PARAMS', 'Use a nonempty project name of at most 512 characters.')
            change = Change('Rename project', ('name',), self.data.get('name'), name.strip(), 'name' in self.data)
        elif command == 'panel.motion':
            index, field, value = params.get('index'), params.get('field'), params.get('value')
            if set(params) != {'index', 'field', 'value'} or type(index) is not int or not 0 <= index < len(self.data['panels']):
                raise ProjectReadError('INVALID_PARAMS', 'Choose a panel in the current project.')
            if not isinstance(value, str) or (field == 'effect' and value not in EFFECTS) or (field == 'zoom_anchor' and value not in ANCHORS) or field not in ('effect', 'zoom_anchor'):
                raise ProjectReadError('INVALID_PARAMS', 'Choose a supported panel motion setting.')
            panel = self.data['panels'][index]
            updated = copy.deepcopy(panel)
            updated[field] = value
            if field == 'effect':
                updated['effect_source'] = 'manual'
            change = Change('Change panel motion', ('panels', index), panel, updated)
        elif command == 'panel.move':
            start, end = params.get('from'), params.get('to')
            if set(params) != {'from', 'to'} or any(type(v) is not int or not 0 <= v < len(self.data['panels']) for v in (start, end)):
                raise ProjectReadError('INVALID_PARAMS', 'Use valid panel positions.')
            before = self.data['panels']
            after = copy.deepcopy(before)
            after.insert(end, after.pop(start))
            change = Change('Move panel', ('panels',), before, after)
        else:
            raise ProjectReadError('UNKNOWN_COMMAND', 'This project edit is not available yet.')
        self.apply_change(change)

    def apply_change(self, change):
        if change.existed and change.before == change.after:
            return
        if change.size > EditHistory.MAX_BYTES:
            raise ProjectReadError('HISTORY_LIMIT', 'This edit is too large to keep undoable. Use a smaller project.')
        draft = copy.deepcopy(self.data)
        change.apply(draft, True)
        encoded(draft); self.validate(draft, self.path)
        self.history.push(change)
        self.data = draft
        self.revision += 1
        self.autosave()

    def step_history(self, project_id: str, revision: int, direction: str):
        self.require(project_id, revision)
        if direction not in ('undo', 'redo'):
            raise ProjectReadError('INVALID_PARAMS', 'Choose undo or redo.')
        origin, destination = (self.history.undo, self.history.redo) if direction == 'undo' else (self.history.redo, self.history.undo)
        if not origin:
            return
        change = origin[-1]
        draft = copy.deepcopy(self.data)
        change.apply(draft, direction == 'redo')
        self.validate(draft, self.path)
        origin.pop(); destination.append(change)
        self.data = draft
        self.revision += 1
        self.autosave()

    def autosave(self):
        assert self.data is not None and self.path is not None
        try:
            self.require_separate_destination(self.path)
            self.disk_digest = atomic_write(self.path, self.data, self.disk_digest)
            self.saved_content = content_digest(self.data)
            self.autosave_state, self.autosave_message, self.recovered = 'saved', '', False
        except (OSError, ValueError) as error:
            self.autosave_state = 'error'
            self.autosave_message = f'Project could not be autosaved. Keep the editor open and retry Save or use Save as. {str(error)[:400]}'

    def require_separate_destination(self, destination: Path):
        assert self.data is not None and self.path is not None
        paths = [self.data.get(key, '') for key in ('audio_path', 'transcript_path', 'background_music_path')]
        paths += [panel.get(key, '') for panel in self.data['panels'] for key in ('path', 'crop_path')]
        resolved_destination = destination.resolve()
        for value in paths:
            if isinstance(value, str) and value and (self.path.parent / Path(value).expanduser()).resolve() == resolved_destination:
                raise ProjectReadError('SOURCE_OVERWRITE', 'Choose a project filename that is separate from your source media.')

    def save(self, project_id: str, revision: int, filename: str | None = None):
        self.require(project_id, revision)
        assert self.data is not None and self.path is not None
        destination = project_path(filename) if filename is not None else self.path
        self.require_separate_destination(destination)
        def rebase_project(raw):
            result = rebase_media(raw, self.path.parent, destination.parent)
            if raw.get('background_music_managed') is not True: return result
            old_music = Path(raw.get('background_music_path', ''))
            if not old_music.is_absolute(): old_music = self.path.parent / old_music
            old_music = old_music.resolve(); digest = raw.get('background_music_sha256')
            old_sidecar = Path(str(self.path.with_suffix('')) + '.media')
            expected_source = (old_sidecar / 'music' / f'{digest}{old_music.suffix.lower()}').resolve() if isinstance(digest, str) else Path()
            if not isinstance(digest, str) or len(digest) != 64 or not old_music.is_file():
                raise ProjectReadError('MUSIC_MISSING', 'Managed project music is missing. Restore the sidecar file before saving or use no music.')
            if old_sidecar.resolve() != old_sidecar or old_music != expected_source or old_music.suffix.lower() not in {'.wav','.mp3','.m4a','.flac','.ogg'}:
                raise ProjectReadError('INVALID_PROJECT', 'Managed music must remain inside this project’s music folder.')
            folder = Path(str(destination.with_suffix('')) + '.media') / 'music'; folder.mkdir(parents=True, exist_ok=True)
            target = folder / f'{digest}{old_music.suffix.lower()}'
            if folder.resolve().parent != Path(str(destination.with_suffix('')) + '.media').resolve():
                raise ProjectReadError('INVALID_PROJECT', 'The destination music folder may not redirect outside project media.')
            def file_hash(path):
                hasher = hashlib.sha256()
                with path.open('rb') as stream:
                    for block in iter(lambda: stream.read(1024 * 1024), b''): hasher.update(block)
                return hasher.hexdigest()
            if file_hash(old_music) != digest:
                raise ProjectReadError('MUSIC_COPY_FAILED', 'Managed music failed its integrity check. Restore it before saving.')
            if target.exists() and target.resolve().parent != folder.resolve():
                raise ProjectReadError('INVALID_PROJECT', 'The destination music asset may not redirect outside its music folder.')
            if old_music != target.resolve() and (not target.is_file() or file_hash(target) != digest):
                temporary = target.with_name(target.name + '.' + uuid4().hex + '.tmp')
                try:
                    shutil.copy2(old_music, temporary)
                    if file_hash(temporary) != digest: raise ProjectReadError('MUSIC_COPY_FAILED', 'Music copy failed its integrity check.')
                    os.replace(temporary, target)
                finally:
                    temporary.unlink(missing_ok=True)
            result['background_music_path'] = os.path.relpath(target, destination.parent)
            return result
        data = rebase_project(self.data)
        self.validate(data, destination)
        expected = self.disk_digest if destination == self.path else file_digest(destination)
        fingerprint = atomic_write(destination, data, expected)
        if destination.parent != self.path.parent:
            # Rebase every retained history value too, so undo after Save as still
            # resolves the same media. Name-only values need no path conversion.
            for change in self.history.undo + self.history.redo:
                if not change.path:
                    change.before = rebase_project(change.before)
                    change.after = rebase_project(change.after)
                elif change.path == ('panels',):
                    change.before = rebase_media({'panels': change.before}, self.path.parent, destination.parent)['panels']
                    change.after = rebase_media({'panels': change.after}, self.path.parent, destination.parent)['panels']
                elif len(change.path) == 2 and change.path[0] == 'panels':
                    change.before = rebase_media({'panels': [change.before]}, self.path.parent, destination.parent)['panels'][0]
                    change.after = rebase_media({'panels': [change.after]}, self.path.parent, destination.parent)['panels'][0]
        old_path = self.path
        self.data, self.path, self.disk_digest = data, destination, fingerprint
        self.saved_content = content_digest(data)
        self.revision += 1
        if destination != old_path:
            try:
                self.autosave_digest = file_digest(self.autosave_path(destination))
            except (OSError, ValueError):
                self.autosave_digest = None
        self.autosave_state, self.autosave_message, self.recovered = 'none', '', False
        # Autosave writes to this same project on subsequent applied edits.
