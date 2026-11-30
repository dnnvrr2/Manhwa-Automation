"""Local synthetic loading/paging observations, not image or export benchmarks."""
import argparse
import json
from pathlib import Path
import platform
import sys
import time

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from app.service.projects import ProjectSession

parser = argparse.ArgumentParser()
parser.add_argument('--counts', type=int, nargs='+', default=[1000, 10000, 50000])
parser.add_argument('--unique', action='store_true')
args = parser.parse_args()
if any(not 1 <= n <= 50000 for n in args.counts): parser.error('Use 1 to 50,000 panels.')
folder = root / 'build/library-performance'; folder.mkdir(parents=True, exist_ok=True)
runs = []
for count in args.counts:
    source = folder / f'{count}-{"unique" if args.unique else "shared"}.json'
    source.write_text(json.dumps({'name': 'Synthetic library', 'panels': [
        {'id': str(i), 'path': str(folder / (f'missing-{i}.png' if args.unique else 'missing.png')),
         'original_file': f'{i}.png'} for i in range(count)]}), encoding='utf-8')
    session = ProjectSession()
    started = time.perf_counter(); summary = session.open(str(source)); opened = (time.perf_counter() - started) * 1000
    samples = []
    for i in range(30):
        started = time.perf_counter(); page = session.page(summary['projectId'], (i * 40) % count, 40); samples.append((time.perf_counter() - started) * 1000)
    runs.append({'panels': count, 'projectBytes': source.stat().st_size, 'openMs': round(opened, 2), 'pageP95Ms': round(sorted(samples)[28], 3), 'pageBytes': len(json.dumps(page).encode())})
    session.close()
report = {'machine': platform.platform(), 'coldMachine': False, 'uniqueMissingPaths': args.unique, 'noImageDecodeOrElectronPaintMeasured': True, 'runs': runs}
target = root / f'build/library-benchmark-{"unique" if args.unique else "shared"}.json'
target.write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps(report))
