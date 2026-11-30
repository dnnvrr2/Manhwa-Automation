const { mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync } = require('node:fs');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { fixtures } = require('./playback-fixtures.cjs');
const root = path.resolve(__dirname, '..');
const acceptance = process.argv.includes('--acceptance');
const scaleArg = process.argv.find(arg => arg.startsWith('--scale='));
const scale = scaleArg ? Number(scaleArg.split('=')[1]) : 1;
if (![1,1.25,1.5,2].includes(scale)) throw new Error('Unsupported scale fixture');
const folder = path.join(root, 'build/layout-check-fixtures');
mkdirSync(folder, { recursive: true });
const source = fixtures(root)[0];
const audioFixture = JSON.parse(readFileSync(source, 'utf8'));
audioFixture.audio_path = path.resolve(path.dirname(source), audioFixture.audio_path);
audioFixture.panels = audioFixture.panels.map(panel => ({ ...panel, path: path.resolve(path.dirname(source), panel.path) }));
const filename = path.join(folder, 'layout.json');
const empty = path.join(folder, 'empty.json');
const missing = path.join(folder, 'missing.json');
for (const file of [filename, empty, missing]) {
  const sidecar = file + '.autosave.json';
  if (path.dirname(sidecar) !== folder) throw new Error('Unexpected fixture cleanup target');
  if (existsSync(sidecar)) unlinkSync(sidecar);
}
writeFileSync(filename, JSON.stringify({ ...audioFixture, name: 'Layout check', script_text: audioFixture.panels.map((_, i) => `Story paragraph ${i + 1}`).join('\n'),
  words: [{ text: 'Story', start: 0, end: 1 }], captions: [{ text: 'Story', start: 0, end: 1, words: [] }] }));
writeFileSync(empty, JSON.stringify({ name: 'Empty layout', panels: [] }));
writeFileSync(missing, JSON.stringify({ name: 'Missing layout', panels: [{ path: 'missing.png' }], audio_path: 'missing.wav', script_text: 'First\nSecond' }));
const packaged = process.argv.includes('--packaged');
const env = { ...process.env, MANHWA_CHECK_PROJECTS: JSON.stringify([filename, filename, empty, missing, ...(acceptance ? [filename] : [])]),
  MANHWA_CHECK_OUTPUT: path.join(root, acceptance ? `build/acceptance-${scale}-check` : 'build/packaged-layout-check') };
delete env.ELECTRON_RUN_AS_NODE; delete env.MANHWA_DEV_URL;
if (packaged) { env.PATH = path.join(process.env.SystemRoot, 'System32'); env.MANHWA_PYTHON = 'C:\\missing-python\\python.exe'; }
const child = spawn(packaged ? path.join(root, 'dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe') : require('electron'),
  [...(packaged ? [] : ['.']), '--startup-check', acceptance ? '--acceptance-check' : '--layout-check', `--force-device-scale-factor=${scale}`], { cwd: root, windowsHide: true, env, stdio: 'inherit' });
const timer = setTimeout(() => { child.kill(); process.exitCode = 1; }, 60000);
child.on('error', error => { clearTimeout(timer); console.error(error); process.exitCode = 1; });
child.on('exit', code => { clearTimeout(timer); process.exitCode = code ?? 1; });
