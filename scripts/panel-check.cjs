const { mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync, mkdtempSync } = require('node:fs');
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
mkdirSync(path.join(root, 'build'), { recursive: true });
// Each run has its own disposable project and immutable crop assets.
const folder = mkdtempSync(path.join(root, 'build/panel-check-fixtures-'));
const python = path.join(root, '.venv/Scripts/python.exe');
execFileSync(python, ['-c', `from PIL import Image, ImageDraw
from pathlib import Path
import sys
folder = Path(sys.argv[1])
for index, color in enumerate(('red', 'blue', 'green')):
    image = Image.new('RGB', (240, 480), color)
    draw = ImageDraw.Draw(image)
    draw.rectangle((30, 50, 210, 420), outline='white', width=8)
    draw.text((60, 200), 'PANEL ' + str(index + 1), fill='white')
    image.save(folder / (str(index) + '.png'))
    if index == 1: image.save(folder / '1.jpg')
    if index == 2: image.save(folder / '2.webp')
    if index == 0:
        exif = Image.Exif(); exif[274] = 6
        image.save(folder / 'rotated.jpg', exif=exif)`, folder], { windowsHide: true });
const sources = [0, 1, 2].map(i => path.join(folder, i + '.png'));
const filename = path.join(folder, 'project.json');
const saveAs = path.join(folder, 'elsewhere/saved.json');
writeFileSync(filename, JSON.stringify({ name: 'Panel editing check', panels: [], script_text: 'First\nSecond\nThird', future: { keep: true } }));
writeFileSync(path.join(folder, 'bad.png'), 'broken image');
const packaged = process.argv.includes('--packaged');
const packageFolder = process.argv.includes('--gpu') ? 'ManhwaStudioGpuRenderer-win32-x64' : 'ManhwaStudioPrototype-win32-x64';
const env = { ...process.env, MANHWA_CHECK_PROJECTS: JSON.stringify([filename, saveAs]),
  MANHWA_CHECK_PANEL_FIXTURE: folder, MANHWA_CHECK_IMPORTS: JSON.stringify([null, [sources[0], path.join(folder, 'bad.png')], [path.join(folder, '1.jpg'), path.join(folder, '2.webp'), path.join(folder, 'rotated.jpg')]]),
  MANHWA_CHECK_DECISIONS: JSON.stringify({ save: [saveAs], unsaved: [], recovery: [] }),
  MANHWA_CHECK_OUTPUT: path.join(root, 'build/packaged-panel-check') };
delete env.ELECTRON_RUN_AS_NODE; delete env.MANHWA_DEV_URL;
if (packaged) { env.PATH = path.join(process.env.SystemRoot, 'System32'); env.MANHWA_PYTHON = 'C:\\missing-python\\python.exe'; }
const child = spawn(packaged ? path.join(root, 'dist', packageFolder, 'ManhwaStudioPrototype.exe') : require('electron'),
  [...(packaged ? [] : ['.']), '--startup-check', '--panel-check'], { cwd: root, windowsHide: true, env, stdio: 'inherit' });
const timer = setTimeout(() => { child.kill(); process.exitCode = 1; }, 120000);
child.on('error', error => { clearTimeout(timer); console.error(error); process.exitCode = 1; });
child.on('exit', code => {
  clearTimeout(timer);
  if (code === 0) {
    try {
      const report = JSON.parse(readFileSync(path.join(packaged ? env.MANHWA_CHECK_OUTPUT : path.join(root, 'build'), 'frontend-panel-check.json'), 'utf8'));
      if (!report.ok || report.details.packaged !== packaged || report.details.engineVersion !== require('../package.json').version) throw new Error('Panel check did not use the matching M8 runtime.');
    } catch (error) { console.error(error); process.exitCode = 1; return; }
  }
  process.exitCode = code ?? 1;
});
