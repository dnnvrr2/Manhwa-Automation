const { mkdirSync, readFileSync, mkdtempSync } = require('node:fs');
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
mkdirSync(path.join(root, 'build'), { recursive: true });
const folder = mkdtempSync(path.join(root, 'build/story-check-fixtures-'));
execFileSync(path.join(root, '.venv/Scripts/python.exe'), ['scripts/story-fixtures.py', folder], { cwd: root, windowsHide: true });
const packaged = process.argv.includes('--packaged');
const env = { ...process.env, MANHWA_CHECK_PROJECTS: JSON.stringify([path.join(folder, 'project.json')]),
  MANHWA_CHECK_STORY_FIXTURE: folder, MANHWA_FERMION: path.join(folder, 'fixture-fermion.exe'),
  MANHWA_CHECK_STORY_CHOICES: JSON.stringify([path.join(folder, 'script.txt'), null, path.join(folder, 'bad.txt'), path.join(folder, 'voice.wav')]),
  MANHWA_CHECK_DECISIONS: JSON.stringify({ save: [path.join(folder, 'elsewhere/saved.json')], unsaved: [], recovery: [] }),
  MANHWA_CHECK_OUTPUT: path.join(root, 'build/packaged-story-check') };
delete env.ELECTRON_RUN_AS_NODE; delete env.MANHWA_DEV_URL;
if (packaged) { env.PATH = path.join(process.env.SystemRoot, 'System32'); env.MANHWA_PYTHON = 'C:\\missing-python\\python.exe'; }
const child = spawn(packaged ? path.join(root, 'dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe') : require('electron'),
  [...(packaged ? [] : ['.']), '--startup-check', '--story-check'], { cwd: root, windowsHide: true, env, stdio: 'inherit' });
const timer = setTimeout(() => { child.kill(); process.exitCode = 1; }, 120000);
child.on('error', error => { clearTimeout(timer); console.error(error); process.exitCode = 1; });
child.on('exit', code => {
  clearTimeout(timer);
  if (code === 0) {
    const report = JSON.parse(readFileSync(path.join(packaged ? env.MANHWA_CHECK_OUTPUT : path.join(root, 'build'), 'frontend-story-check.json'), 'utf8'));
    if (!report.ok || report.details.engineVersion !== require('../package.json').version || report.details.packaged !== packaged) { console.error('Wrong M8 runtime.'); process.exitCode = 1; return; }
  }
  process.exitCode = code ?? 1;
});
