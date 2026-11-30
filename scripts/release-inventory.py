"""Record actual candidate materials without selecting licenses or approving release."""
import hashlib
import json
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
payload = Path(sys.argv[1]).resolve()
if payload.parent.parent != root / 'dist' or payload.name != 'Payload' or not payload.parent.name.startswith('ManhwaStudio-'):
    raise ValueError('Expected the candidate Payload under this checkout dist folder.')
provenance = json.loads((payload / 'RUNTIME_PROVENANCE.json').read_text(encoding='utf-8-sig'))
package = json.loads((payload / 'resources/app/package.json').read_text(encoding='utf-8-sig'))
lock = json.loads((root / 'package-lock.json').read_text(encoding='utf-8'))
native = []
for file in sorted(payload.rglob('*')):
    if file.is_file() and file.suffix.lower() in ('.exe', '.dll', '.pyd'):
        with file.open('rb') as stream:
            native.append({'path': file.relative_to(payload).as_posix(), 'bytes': file.stat().st_size,
                           'sha256': hashlib.file_digest(stream, 'sha256').hexdigest()})
notices = [file.relative_to(payload).as_posix() for file in sorted(payload.rglob('*')) if file.is_file() and ('license' in file.name.lower() or file.name == 'FFmpeg-build.txt')]
build_info = (payload / 'resources/tools/FFmpeg-build.txt').read_text(encoding='utf-8-sig')
inventory = {'version': package['version'], 'runtimes': provenance,
             'audience': 'personal-local-use',
             'frontend': {name: lock['packages']['node_modules/' + name]['version'] for name in ('electron', 'react', 'react-dom')},
             'nativeFiles': native, 'noticeFiles': notices,
             'ffmpeg': {'gplEnabled': '--enable-gpl' in build_info, 'version3Enabled': '--enable-version3' in build_info,
                        'nonfreeEnabled': '--enable-nonfree' in build_info, 'completeCorrespondingSourcesIncluded': False},
             'userDefaultMusicExcluded': not (payload / 'resources/app/assets/background_music.mp3').exists(),
             'applicationDistributionLicenseSelected': False, 'externallyPublished': False,
             'scope': 'Observed payload materials and version/hash evidence; incomplete license/source/security review and native user acceptance.'}
(payload / 'RELEASE_INVENTORY.json').write_text(json.dumps(inventory, indent=2), encoding='utf-8')
(root / 'build/release-dependency-inventory.json').write_text(json.dumps(inventory, indent=2), encoding='utf-8')
print(f'Candidate inventory recorded: {len(native)} native files, {len(notices)} notice/build files.')
