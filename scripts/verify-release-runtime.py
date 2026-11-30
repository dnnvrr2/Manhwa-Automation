"""Verify pinned private archives/files before freezing; never repair them silently."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys


def sha256(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def verify(root):
    root = Path(root).resolve()
    lock = json.loads((root / 'scripts/release-runtime-lock.json').read_text(encoding='utf-8'))
    runtime = root / 'build/release-runtime'
    receipt = json.loads((runtime / 'runtime-receipt.json').read_text(encoding='utf-8-sig'))
    if receipt['lock'] != lock:
        raise ValueError('Private runtime pins changed; prepare a new verified runtime.')
    for component in ('python', 'ffmpeg'):
        if sha256(runtime / f'{component}.zip') != lock[component]['sha256']:
            raise ValueError(f'Pinned archive changed: {component}')
    for file in receipt['files']:
        relative = Path(file['path'])
        original = runtime / relative
        target = original.resolve()
        if relative.is_absolute() or '..' in relative.parts or not target.is_relative_to(runtime.resolve()):
            raise ValueError('Unsafe runtime receipt filename.')
        if any(parent.is_symlink() or parent.is_junction() for parent in (original, *original.parents) if parent.is_relative_to(root)):
            raise ValueError('Linked runtime paths are unsupported.')
        if not target.is_file() or target.stat().st_size != file['bytes'] or sha256(target) != file['sha256']:
            raise ValueError(f'Private runtime changed: {relative}')
    python = root / 'build/release-engine-venv/Scripts/python.exe'
    if not python.is_file():
        raise ValueError('Prepare the isolated release engine environment first.')
    config = dict(line.split('=', 1) for line in (python.parent.parent / 'pyvenv.cfg').read_text(encoding='utf-8').splitlines() if '=' in line)
    config = {key.strip(): value.strip().lower() for key, value in config.items()}
    if config.get('include-system-site-packages') != 'false':
        raise ValueError('Release environment must exclude system packages.')
    probe = "import platform,sys,ssl,pyexpat,json,importlib.metadata as m; from pathlib import Path; print(json.dumps({'python':platform.python_version(),'base':sys.base_prefix,'openssl':ssl.OPENSSL_VERSION,'expat':pyexpat.EXPAT_VERSION,'packages':{d.metadata['Name']:d.version for d in m.distributions()},'systemSitePackages':any('site-packages' in p and not Path(p).resolve().is_relative_to(Path(sys.prefix).resolve()) for p in sys.path)}))"
    info = json.loads(subprocess.check_output([str(python), '-I', '-c', probe], text=True))
    if info['python'] != lock['python']['version'] or Path(info['base']).resolve() != runtime / 'python' or info['systemSitePackages']:
        raise ValueError('Engine must use the pinned isolated interpreter without system packages.')
    requirement_files = [root / 'requirements-engine.txt', root / 'requirements-release-build.txt']
    installed = {name.casefold(): version for name, version in info['packages'].items()}
    for line in '\n'.join(path.read_text(encoding='utf-8') for path in requirement_files).splitlines():
        if '==' in line and not line.startswith('#'):
            name, version = line.split('==')
            if installed.get(name.casefold()) != version:
                raise ValueError(f'Engine dependency pin mismatch: {name}')
    candidates = list((runtime / 'ffmpeg').rglob('ffmpeg.exe'))
    probes = list((runtime / 'ffmpeg').rglob('ffprobe.exe'))
    if len(candidates) != 1 or len(probes) != 1:
        raise ValueError('Expected one pinned FFmpeg and FFprobe executable.')
    ffmpeg = candidates[0]
    ffprobe = probes[0]
    version = subprocess.check_output([str(ffmpeg), '-version'], text=True).splitlines()[0]
    if not version.startswith('ffmpeg version ' + lock['ffmpeg']['version'] + '-'):
        raise ValueError('Video version mismatch.')
    probe_version = subprocess.check_output([str(ffprobe), '-version'], text=True).splitlines()[0]
    if not probe_version.startswith('ffprobe version ' + lock['ffmpeg']['version'] + '-'):
        raise ValueError('Media probe version mismatch.')
    info.pop('base')
    report = {'python': str(python), 'ffmpeg': str(ffmpeg), 'ffprobe':str(ffprobe), 'components': info,
              'ffmpegVersion': version, 'ffmpegSHA256': sha256(ffmpeg), 'ffprobeSHA256':sha256(ffprobe), 'archivePins': lock}
    (root / 'build/release-runtime-verified.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps({'python': info['python'], 'ffmpeg': version, 'isolated': True}))
    return report


if __name__ == '__main__':
    verify(Path(__file__).resolve().parents[1])
