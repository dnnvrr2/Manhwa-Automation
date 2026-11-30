const { spawn } = require('node:child_process');
const { readFileSync, writeFileSync, mkdirSync, existsSync } = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const executable = process.env.MANHWA_LAUNCH_EXECUTABLE || path.join(root, 'dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe');
const folder = path.join(root, 'build/launch-check');
mkdirSync(folder, {recursive: true});
const project = JSON.parse(readFileSync(path.join(root, 'build/real-chapter-delivered.json'), 'utf8')).project;
const hash = () => createHash('sha256').update(readFileSync(project)).digest('hex');
const before = hash();
const recovery = project + '.autosave.json';
const recoveryHash = () => existsSync(recovery) ? createHash('sha256').update(readFileSync(recovery)).digest('hex') : null;
const beforeRecovery = recoveryHash();
const expectedName = JSON.parse(readFileSync(project, 'utf8')).name || 'Untitled project';
async function run(filename, expected) {
  const report = path.join(folder, 'frontend-launch-check.json');
  writeFileSync(report, '{}');
  const child = spawn(executable, ['--startup-check', '--launch-check', ...(process.argv.includes('--chapter-preview') ? ['--chapter-preview-check'] : []), '--project', filename], {
    cwd: folder, windowsHide: true, env: {...process.env, MANHWA_CHECK_OUTPUT: folder}, stdio: 'ignore'
  });
  const code = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { child.kill(); reject(new Error('Project launch timed out')); }, 45000);
    child.once('error', error => {clearTimeout(timeout); reject(error);});
    child.once('exit', code => {clearTimeout(timeout); resolve(code);});
  });
  const result = JSON.parse(readFileSync(report, 'utf8'));
  if (code !== 0 || !result.ok || result.details.resultKind !== expected || !result.details.packaged
    || result.details.engineVersion !== require('../package.json').version) throw new Error(JSON.stringify(result));
  return result.details;
}
(async () => {
  const opened = await run(project, 'opened');
  if (opened.heading !== expectedName) throw new Error('Wrong chapter opened');
  const missing = await run(path.join(folder, 'missing chapter.json'), 'error');
  const invalid = await run('https://example.com/chapter.json', 'error');
  if (before !== hash()) throw new Error('Launch changed the saved chapter');
  if (beforeRecovery !== recoveryHash()) throw new Error('Launch changed the recovery copy');
  const results = {executable, opened, missing, invalid, savedChapterUnchanged: true, recoveryCopyUnchanged: true};
  writeFileSync(path.join(folder, process.argv.includes('--chapter-preview') ? 'results-live-preview.json' : 'results.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
})().catch(error => {console.error(error); process.exitCode = 1;});
