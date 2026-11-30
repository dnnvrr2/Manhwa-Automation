const { mkdirSync, writeFileSync, existsSync, unlinkSync, readFileSync, utimesSync } = require('node:fs');
const { spawn } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const folder = path.join(root, 'build/state-check-fixtures');
mkdirSync(path.join(folder, 'nested'), { recursive: true });
for (const file of ['base.json', 'recovery.json', 'rescued.json', 'nested/copy.json']) {
  for (const suffix of ['', '.autosave.json']) {
    const filename = path.resolve(folder, file + suffix);
    if (!filename.startsWith(folder + path.sep)) throw new Error('Invalid fixture cleanup path');
    if (existsSync(filename)) unlinkSync(filename);
  }
}
writeFileSync(path.join(folder, 'image.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
const data = { name: 'State fixture', panels: [{ id: 'first', path: 'image.png', sequence: 7, start_time: 0, end_time: 1, effect: 'slide_up', crop_rect: [0, 0, 1, 1] }],
  script_text: 'A project edit survives save and reopen.', future_metadata: { keep: ['unknown', 9] }, voice_speed: 1.25, voice_pitch: 2, audio_cuts: [[1, 2]],
  caption_settings: { normal_color: 'FF0000' }, render_settings: { quality: 'original' } };
const base = path.join(folder, 'base.json'), copy = path.join(folder, 'nested/copy.json'), recovered = path.join(folder, 'recovery.json');
writeFileSync(base, JSON.stringify(data)); writeFileSync(recovered, JSON.stringify({ ...data, name: 'Before recovery' }));
writeFileSync(recovered + '.autosave.json', JSON.stringify({ ...data, name: 'Recovered title' }));
const future = new Date(Date.now() + 2000); utimesSync(recovered + '.autosave.json', future, future);
const packaged = process.argv.includes('--packaged');
const reportFolder = packaged ? path.join(root, 'build/packaged-state-check') : path.join(root, 'build');
mkdirSync(reportFolder, { recursive: true });
const env = { ...process.env, MANHWA_CHECK_PROJECTS: JSON.stringify([base, copy, recovered]), MANHWA_CHECK_STATE_DIR: folder,
  MANHWA_CHECK_DECISIONS: JSON.stringify({ save: [copy, null, path.join(folder, 'rescued.json')], unsaved: ['cancel', 'save'], recovery: ['recover'] }),
  MANHWA_CHECK_OUTPUT: reportFolder };
delete env.ELECTRON_RUN_AS_NODE; delete env.MANHWA_DEV_URL;
if (packaged) { env.PATH = path.join(process.env.SystemRoot, 'System32'); env.MANHWA_PYTHON = 'C:\\missing-python\\python.exe'; }
const child = spawn(packaged ? path.join(root, 'dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe') : require('electron'),
  [...(packaged ? [] : ['.']), '--startup-check', '--state-check'], { cwd: root, windowsHide: true, env, stdio: 'inherit' });
const timer = setTimeout(() => { child.kill(); process.exitCode = 1; }, 60000);
child.on('error', error => { clearTimeout(timer); console.error(error); process.exitCode = 1; });
child.on('exit', code => { clearTimeout(timer); process.exitCode = code ?? 1; });
