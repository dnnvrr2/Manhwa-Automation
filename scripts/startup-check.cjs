const { spawn } = require('node:child_process');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.MANHWA_DEV_URL;
const args = ['.', '--startup-check'];
if (process.argv.includes('--expect-service-error')) {
  args.push('--expect-service-error');
  env.MANHWA_PYTHON = 'C:\\manhwa-startup-test-missing\\python.exe';
}
const child = spawn(require('electron'), args, { stdio: 'inherit', env, windowsHide: true });
const timeout = setTimeout(() => { child.kill(); process.exitCode = 1; }, 30000);
child.on('exit', code => { clearTimeout(timeout); process.exitCode = code ?? 1; });
child.on('error', error => { clearTimeout(timeout); console.error(error); process.exitCode = 1; });
