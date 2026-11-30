const {spawn} = require('node:child_process');
const {mkdirSync, readFileSync, writeFileSync} = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const executable = path.join(process.env.LOCALAPPDATA, 'ManhwaStudioCandidate/ManhwaStudioCandidate.exe');
const folder = path.join(root, 'build/notification-check'); mkdirSync(folder, {recursive: true});
const filename = path.join(folder, 'frontend-notification-check.json'); writeFileSync(filename, '{}');
const child = spawn(executable, ['--startup-check', '--notification-check'], {
  cwd: root, env: {...process.env, MANHWA_CHECK_OUTPUT: folder}, windowsHide: true, stdio: 'inherit'
});
const timeout = setTimeout(() => {child.kill(); process.exitCode = 1;}, 45000);
child.on('error', error => {clearTimeout(timeout); console.error(error); process.exitCode = 1;});
child.on('exit', code => {
  clearTimeout(timeout);
  try {
    const result = JSON.parse(readFileSync(filename, 'utf8'));
    if (code !== 0 || !result.ok || !result.details.nativeShowEvent
      || result.details.engineVersion !== require('../package.json').version) throw new Error(JSON.stringify(result));
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {console.error(error); process.exitCode = 1;}
});
