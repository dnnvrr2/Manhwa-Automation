const { spawn } = require('node:child_process');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.MANHWA_DEV_URL;
const child = spawn(require('electron'), ['.', '--startup-check', '--home-check'], { env, stdio: 'inherit', windowsHide: true });
const timer = setTimeout(() => { child.kill(); process.exitCode = 1; }, 60000);
child.on('exit', code => { clearTimeout(timer); process.exitCode = code ?? 1; });
child.on('error', error => { clearTimeout(timer); console.error(error); process.exitCode = 1; });
