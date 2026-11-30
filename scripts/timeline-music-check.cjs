const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const packaged = process.argv.includes('--packaged');
const folder = path.join(root, 'build/music-timeline-check');
const reports = path.join(root, 'build', packaged ? 'music-timeline-packaged-check' : 'music-timeline-desktop-check');
fs.mkdirSync(reports, { recursive: true });
const fixture = path.join(folder, 'native.json');
const before = fs.readFileSync(fixture);
const env = { ...process.env, MANHWA_CHECK_OUTPUT: reports,
  MANHWA_CHECK_MUSIC_CHOICES: JSON.stringify([null, path.join(folder, 'music.wav')]) };
delete env.ELECTRON_RUN_AS_NODE; delete env.MANHWA_DEV_URL;
const executable = packaged ? path.join(root, 'dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe') : require('electron');
// Retain a real log file for the GUI process. A detached PowerShell pipe can
// close early and cause Electron's own IPC-error diagnostics to throw EPIPE.
const log = fs.openSync(path.join(reports, 'desktop.log'), 'w');
const child = spawn(executable, [...(packaged ? [] : ['.']), '--startup-check', '--launch-check', '--timeline-music-check', '--project', fixture],
  { cwd: root, env, stdio: ['ignore', log, log], windowsHide: true });
const timeout = setTimeout(() => { child.kill(); process.exitCode = 1; }, 125000);
child.on('exit', code => {
  clearTimeout(timeout); fs.closeSync(log);
  const result = JSON.parse(fs.readFileSync(path.join(packaged ? reports : path.join(root, 'build'), 'frontend-launch-check.json'), 'utf8'));
  if (code || !result.ok || !before.equals(fs.readFileSync(fixture))) { console.error(result); process.exitCode = 1; }
  else console.log(JSON.stringify({ ok: true, packaged, ...result.details.musicTimeline }));
});
child.on('error', error => { clearTimeout(timeout); fs.closeSync(log); console.error(error); process.exitCode = 1; });
