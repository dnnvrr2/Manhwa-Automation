const { spawn } = require('node:child_process');
const { readFileSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const gpuCandidate = process.argv.includes('--gpu-candidate');
const packaged = process.argv.includes('--packaged') || gpuCandidate;
const directory = path.join(root, 'build', gpuCandidate ? 'alight-gpu-packaged-check' : packaged ? 'alight-packaged-check' : 'alight-desktop-check');
mkdirSync(directory, { recursive: true });
const fixture = path.join(root, 'build/alight-check/native-effects.json');
const before = readFileSync(fixture);
const env = { ...process.env, MANHWA_CHECK_OUTPUT: directory };
if (gpuCandidate) env.MANHWA_EFFECT_RENDERER = 'gpu';
delete env.ELECTRON_RUN_AS_NODE; delete env.MANHWA_DEV_URL;
if (packaged) env.PATH = `${process.env.SystemRoot}/System32;${process.env.SystemRoot}`;
const executable = packaged ? path.join(root, gpuCandidate ? 'dist/ManhwaStudioGpuRenderer-win32-x64/ManhwaStudioPrototype.exe' : 'dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe') : require('electron');
const child = spawn(executable, [...(packaged ? [] : ['.']), '--startup-check', '--launch-check', '--alight-check', '--project', fixture], { cwd: root, env, stdio: 'inherit', windowsHide: true });
const timeout = setTimeout(() => { child.kill(); process.exitCode = 1; }, 125000);
child.on('exit', code => {
  clearTimeout(timeout);
  const report = JSON.parse(readFileSync(path.join(packaged ? directory : path.join(root,'build'), 'frontend-launch-check.json'), 'utf8'));
  if (code || !report.ok || !readFileSync(fixture).equals(before)) { console.error(report); process.exitCode = 1; }
  else console.log(JSON.stringify({ ok: true, packaged, ...report.details.alight, samples: undefined }));
});
child.on('error', error => { clearTimeout(timeout); console.error(error); process.exitCode = 1; });
