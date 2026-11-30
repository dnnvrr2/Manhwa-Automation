"""Query exact engine/build package versions; a database check is not certification."""
import importlib.metadata
import json
from pathlib import Path
import urllib.request

root = Path(__file__).resolve().parents[1]
results = []
for name in ('Pillow', 'numpy', 'PyInstaller'):
    version = importlib.metadata.version(name)
    try:
        request = urllib.request.Request('https://api.osv.dev/v1/query',
            data=json.dumps({'package': {'name': name, 'ecosystem': 'PyPI'}, 'version': version}).encode(),
            headers={'Content-Type': 'application/json'})
        with urllib.request.urlopen(request, timeout=15) as response:
            answer = json.load(response)
        results.append({'package': name, 'version': version, 'checked': True,
            'advisories': [{'id': v['id'], 'summary': v.get('summary', ''), 'references': v.get('references', [])} for v in answer.get('vulns', [])]})
    except Exception as error:
        results.append({'package': name, 'version': version, 'checked': False, 'error': str(error)})
report = {'source': 'https://api.osv.dev/v1/query', 'results': results,
          'scope': 'Exact Pillow/NumPy/PyInstaller package advisories; CPython, Chromium, FFmpeg and speech models require separate review.'}
(root / 'build').mkdir(exist_ok=True)
(root / 'build/engine-advisory-audit.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps([{'package': r['package'], 'version': r['version'], 'checked': r['checked'], 'advisories': len(r.get('advisories', []))} for r in results]))
raise SystemExit(0 if all(r['checked'] and not r['advisories'] for r in results) else 1)
