"""Set Windows identity on the disposable packaged EXE, never the npm runtime."""
import json
from pathlib import Path
import sys
from PyInstaller.utils.win32 import versioninfo

root = Path(__file__).absolute().parents[1]
target = Path(sys.argv[1]).absolute()
expected = root / 'dist' / 'ManhwaStudioPrototype-win32-x64' / 'ManhwaStudioPrototype.exe'
if target != expected or not target.is_file():
    raise SystemExit('Only the copied prototype executable can be branded.')
for entry in [target, *target.parents]:
    if entry.is_symlink() or entry.is_junction():
        raise SystemExit('Branding through links or junctions is not allowed.')
    if entry == root:
        break
version = json.loads((root / 'package.json').read_text(encoding='utf-8'))['version']
numbers = tuple(map(int, version.split('.'))) + (0,)
if len(numbers) != 4 or any(not 0 <= value <= 65535 for value in numbers):
    raise SystemExit('Invalid Windows file version.')
info = versioninfo.read_version_info_from_executable(str(target))
values = {'ProductName': 'Manhwa Studio Candidate', 'FileDescription': 'Manhwa Studio Candidate',
          'CompanyName': 'Local Manhwa Studio project', 'ProductVersion': version, 'FileVersion': version,
          'InternalName': 'ManhwaStudioCandidate', 'OriginalFilename': 'ManhwaStudioCandidate.exe'}
def strings(resource):
    for group in resource.kids:
        if isinstance(group, versioninfo.StringFileInfo):
            for table in group.kids:
                yield from table.kids
for string in strings(info):
    if string.name in values:
        string.val = values[string.name]
info.ffi.fileVersionMS = info.ffi.productVersionMS = (numbers[0] << 16) | numbers[1]
info.ffi.fileVersionLS = info.ffi.productVersionLS = (numbers[2] << 16) | numbers[3]
versioninfo.write_version_info_to_executable(str(target), info)
actual = {string.name: string.val for string in strings(versioninfo.read_version_info_from_executable(str(target)))}
if any(actual.get(name) != value for name, value in values.items()):
    raise SystemExit('Windows version resource verification failed.')
print(json.dumps({'copiedExecutable': str(target), 'productName': actual['ProductName'], 'version': actual['ProductVersion']}))
