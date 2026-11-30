"""Lossless legacy JSON migration and atomic, conflict-checked project writes."""
from __future__ import annotations

import copy
import hashlib
import json
import os
import tempfile
from pathlib import Path
from typing import Any

MAX_PROJECT_BYTES = 32 * 1024 * 1024
SCHEMA_VERSION = 1
RECOVERY_FIELD = "_manhwa_autosave"


class ProjectReadError(ValueError):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def project_path(filename: str) -> Path:
    if not isinstance(filename, str) or not filename or len(filename) > 8192 or '\x00' in filename:
        raise ProjectReadError('INVALID_PARAMS', 'Choose a valid project filename.')
    path = Path(filename).expanduser().resolve()
    if path.suffix.lower() != '.json':
        raise ProjectReadError('INVALID_PROJECT', 'Choose a Manhwa Studio project JSON file.')
    return path


def read_bytes(path: Path) -> bytes:
    with path.open('rb') as stream:
        raw = stream.read(MAX_PROJECT_BYTES + 1)
    if len(raw) > MAX_PROJECT_BYTES:
        raise ProjectReadError('PROJECT_TOO_LARGE', 'This project exceeds the 32 MiB limit.')
    return raw


def migrate(raw: bytes) -> dict[str, Any]:
    try:
        data = json.loads(raw.decode('utf-8-sig'))
        if not isinstance(data, dict) or not isinstance(data.get('panels'), list):
            raise ValueError('The file needs a project with a panels list.')
        version = data.get('schema_version', 0)
        if type(version) is not int or version not in (0, SCHEMA_VERSION):
            raise ProjectReadError('UNSUPPORTED_SCHEMA', 'This project uses a newer or unsupported format. Open it with its original editor.')
        # Version 0 is the original flat JSON layout. Only add its version marker;
        # do not rebuild dataclasses, renumber panels, or convert caption colors.
        data['schema_version'] = SCHEMA_VERSION
        metadata = data.get(RECOVERY_FIELD)
        if isinstance(metadata, dict) and metadata.get('format') == 'manhwa-autosave-v1':
            del data[RECOVERY_FIELD]
        encoded(data)
        return data
    except (UnicodeError, json.JSONDecodeError, ValueError) as error:
        if isinstance(error, ProjectReadError):
            raise
        raise ProjectReadError('INVALID_PROJECT', f'Cannot read the project: {error}') from error


def encoded(data: dict[str, Any]) -> bytes:
    try:
        raw = (json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(',', ':')) + '\n').encode('utf-8')
    except (ValueError, TypeError, UnicodeError) as error:
        raise ProjectReadError('INVALID_PROJECT', 'Project data must contain valid finite JSON values.') from error
    if len(raw) > MAX_PROJECT_BYTES:
        raise ProjectReadError('PROJECT_TOO_LARGE', 'Saving would exceed the 32 MiB project limit.')
    return raw


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def content_digest(data: dict[str, Any]) -> str:
    return digest(json.dumps(data, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode('utf-8'))


def file_digest(path: Path) -> str | None:
    try:
        return digest(read_bytes(path))
    except FileNotFoundError:
        return None


def atomic_write(path: Path, data: dict[str, Any], expected: str | None, create_only: bool = False) -> str:
    raw = encoded(data)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(mode='wb', dir=path.parent, prefix=f'.{path.name}.', suffix='.tmp', delete=False) as stream:
            temporary = Path(stream.name)
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
        if file_digest(path) != expected:
            raise ProjectReadError('FILE_CHANGED', 'This file changed outside the editor. Use Save as to keep your work in a separate project, or reload the changed file.')
        if create_only:
            try:
                # Windows rename fails if the destination exists. POSIX link
                # provides the same exclusive commit without replacing a file.
                if os.name == 'nt': os.rename(temporary, path)
                else:
                    os.link(temporary, path)
                    temporary.unlink()
            except FileExistsError as error:
                raise ProjectReadError('PROJECT_EXISTS', 'A file appeared at this location. Choose a new project filename.') from error
        else:
            os.replace(temporary, path)
        temporary = None
        return digest(raw)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def rebase_media(data: dict[str, Any], old_directory: Path, new_directory: Path) -> dict[str, Any]:
    result = copy.deepcopy(data)
    if old_directory == new_directory:
        return result
    def rebase(value: Any):
        if not isinstance(value, str) or not value or Path(value).is_absolute():
            return value
        absolute = (old_directory / Path(value).expanduser()).resolve()
        try:
            return os.path.relpath(absolute, new_directory)
        except ValueError:  # Different Windows drives.
            return str(absolute)
    for key in ('audio_path', 'transcript_path', 'background_music_path'):
        if key in result:
            result[key] = rebase(result[key])
    for panel in result['panels']:
        for key in ('path', 'crop_path'):
            if key in panel:
                panel[key] = rebase(panel[key])
    return result
