const { spawn, execFileSync } = require('node:child_process');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { fixtures } = require('./playback-fixtures.cjs');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const executable = path.join(root, 'dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe');
const folder = path.join(root, 'build/packaged-check');
const cwd = path.join(folder, 'unrelated-working-directory');
mkdirSync(cwd, { recursive: true });
const choices = fixtures(root);
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const before = choices.map(hash);
const env = { ...process.env, PATH: path.join(process.env.SystemRoot, 'System32'),
  MANHWA_CHECK_PROJECTS: JSON.stringify(choices), MANHWA_CHECK_OUTPUT: folder,
  MANHWA_PYTHON: 'C:\\missing-development-python\\python.exe', MANHWA_FFMPEG: 'C:\\missing-development-ffmpeg\\ffmpeg.exe',
  MANHWA_DEV_URL: 'http://127.0.0.1:1/', ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: '--require=C:\\missing-node-module\\blocked.js' };
delete env.PYTHONPATH; delete env.PYTHONHOME;

async function run(args, reportName) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const started = performance.now();
    let stdout = '', stderr = '';
    const timeout = setTimeout(() => { child.kill(); reject(new Error('Packaged check timed out')); }, 60000);
    child.stdout.on('data', value => { stdout = (stdout + value.toString()).slice(-50000); });
    child.stderr.on('data', value => { stderr = (stderr + value.toString()).slice(-5000); });
    child.on('error', error => { clearTimeout(timeout); reject(error); });
    child.on('exit', code => {
      clearTimeout(timeout);
      try {
        const report = JSON.parse(readFileSync(path.join(folder, reportName), 'utf8'));
        if (code !== 0 || !report.ok || report.details.packaged !== true) throw new Error(`Packaged check failed (${code}): ${stdout} ${stderr}`);
        resolve({ ...report.details, launcherToExitMs: Math.round(performance.now() - started) });
      } catch (error) { reject(error); }
    });
  });
}

(async () => {
  const startups = [];
  // Repeated cached starts; these are not disk-cold or clean-machine measurements.
  for (let i = 0; i < 3; i++) {
    const result = await run(['--inspect-brk=127.0.0.1:0', '--startup-check'], 'frontend-startup-check.json');
    const pins = JSON.parse(readFileSync(path.join(root, 'scripts/release-runtime-lock.json'), 'utf8'));
    if (result.status?.engine?.pythonVersion !== pins.python.version) throw new Error('The frozen Python does not match the runtime pin');
    if (!result.status?.engine?.diagnostics?.some(message => message.startsWith(`Video engine: ffmpeg version ${pins.ffmpeg.version}-`))) throw new Error('The frozen video engine does not match the runtime pin');
    if (result.mode !== 'compiled') throw new Error('A packaged app accepted the development URL override');
    if (result.runtimes?.electron !== require('../node_modules/electron/package.json').version) throw new Error('Wrong packaged Electron runtime');
    const pillow = readFileSync(path.join(root, 'requirements-engine.txt'), 'utf8').split(/\r?\n/).find(line => line.startsWith('Pillow==')).split('==')[1];
    if (!result.status?.engine?.diagnostics?.includes(`Image processing library: Pillow ${pillow}.`)) throw new Error('The frozen image library does not match the tested dependency pin');
    startups.push(result);
  }
  const playback = await run(['--startup-check', '--playback-check'], 'frontend-playback-check.json');
  if (!choices.every((file, i) => hash(file) === before[i])) throw new Error('Playback changed a fixture project');
  const size = JSON.parse(readFileSync(path.join(root, 'build/prototype-package-size.json'), 'utf8').replace(/^\uFEFF/, ''));
  const results = { machine: 'Available Windows development machine', pathRestricted: true, outsideCheckoutWorkingDirectory: true,
    invalidDevelopmentPythonAndFfmpeg: true, startupDefinition: 'Main module entry to rendered ready UI; excludes OS launch and memory probe',
    startupRunsMs: startups.map(value => value.startupMs),
    startupMemory: startups.map(value => ({ electronWorkingSetMiB: Math.round(value.memory.reduce((sum, process) => sum + process.workingSetKiB, 0) / 1024 * 10) / 10,
      engineWorkingSetMiB: value.engineWorkingSetBytes === null ? null : Math.round(value.engineWorkingSetBytes / 1024 ** 2 * 10) / 10 })),
    playback, unpackedMiB: Math.round(size.unpackedBytes / 1024 ** 2 * 10) / 10,
    cleanMachineVerified: false, sharedPagesMayBeCountedMoreThanOnce: true };
  results.runtimes = startups[0].runtimes;
  results.windowsExecutableIdentity = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-File', path.join(root, 'scripts/verify-package-brand.ps1'), '-Executable', executable], {encoding: 'utf8', windowsHide: true}));
  results.hostileLaunchOverridesIgnored = ['MANHWA_DEV_URL', 'ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', '--inspect-brk'];
  writeFileSync(path.join(folder, 'measurements.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
