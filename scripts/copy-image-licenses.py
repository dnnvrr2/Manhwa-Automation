"""Include notices for the image libraries collected into the portable engine."""
from importlib.metadata import distribution
from pathlib import Path
import shutil
import sys

target = Path(sys.argv[1]).resolve()
if target.name != 'ManhwaStudioPrototype-win32-x64' or target.parent.name != 'dist' or not target.is_dir():
    raise ValueError('Expected the existing portable prototype output folder.')
for package, label in [('Pillow', 'Pillow'), ('numpy', 'NumPy')]:
    installed = distribution(package)
    notice = next(file for file in installed.files if '.dist-info/' in str(file)
                  and Path(str(file)).name in ('LICENSE', 'LICENSE.txt'))
    shutil.copyfile(installed.locate_file(notice), target / f'{label}-LICENSE.txt')
