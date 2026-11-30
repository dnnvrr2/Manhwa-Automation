"""Exercise the installed GPU engine with disposable project assets."""
import json
from pathlib import Path
import sys
import time
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.service.projects import ProjectSession
from app.service.upscayl import UpscaylJobs

root = Path(__file__).resolve().parents[1] / 'build' / 'upscayl-smoke'
root.mkdir(parents=True, exist_ok=True)
image = Image.new('RGB', (96, 128), '#c6bda7')
draw = ImageDraw.Draw(image)
draw.rectangle((10, 10, 86, 118), outline='#202124', width=2)
draw.ellipse((24, 20, 72, 68), fill='#f5dbc2', outline='black', width=2)
draw.line((20, 110, 40, 70, 60, 70, 80, 110), fill='black', width=3)
image.save(root / 'panel.png')
original = (root / 'panel.png').read_bytes()
filename = root / 'project.json'
filename.write_text(json.dumps({'name': 'Upscayl GPU check', 'panels': [{'path': 'panel.png', 'original_file': 'panel.png'}]}))
session = ProjectSession()
session.upscayl = UpscaylJobs(root / 'config.json')
try:
    project = session.open(str(filename)); config = session.upscayl.config()
    assert config['available'], config
    began = time.monotonic()
    job = session.upscale_action(project['projectId'], 0, 'start', {'selection': 'all', 'model': 'digital-art-4x', 'scale': 2})
    while job['state'] == 'running':
        if time.monotonic() - began > 120: raise TimeoutError('Upscayl GPU check timed out')
        time.sleep(.2)
        job = session.upscale_action(project['projectId'], 0, 'status', {'jobId': job['jobId']})
    assert job['state'] == 'ready', job
    session.upscale_action(project['projectId'], 0, 'apply', {'jobId': job['jobId']})
    output = session.store.data['panels'][0]['path']
    with Image.open(output) as result: assert result.size == (192, 256), result.size
    session.history(project['projectId'], 1, 'undo')
    assert session.store.data['panels'][0]['path'] == 'panel.png'
    session.history(project['projectId'], 2, 'redo')
    assert session.store.data['panels'][0]['path'] == output
    assert (root / 'panel.png').read_bytes() == original
    report = {'ok': True, 'models': config['models'], 'model': 'digital-art-4x', 'scale': 2, 'output': output,
              'seconds': round(time.monotonic() - began, 2), 'originalIntact': True, 'undoRedo': True}
    (root / 'report.json').write_text(json.dumps(report, indent=2))
    print(json.dumps(report))
finally:
    session.close()
