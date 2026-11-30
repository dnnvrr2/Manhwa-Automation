const {spawn, execFileSync} = require('node:child_process');
const {readFileSync, writeFileSync, cpSync, mkdirSync} = require('node:fs');
const {createHash} = require('node:crypto');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const python = path.join(root, '.venv/Scripts/python.exe');
const fixture = process.argv[2] ? path.resolve(process.argv[2]) : execFileSync(python, ['-X', 'utf8', 'scripts/prepare-real-chapter.py', 'projects/Elente 21.json'], {cwd: root, windowsHide: true, encoding: 'utf8'}).trim();
if (path.dirname(fixture) !== path.join(root, 'build') || !path.basename(fixture).startsWith('real-chapter-check-fixtures-')) throw new Error('Invalid real chapter test folder');
const manifest = JSON.parse(readFileSync(path.join(fixture, 'real-chapter-manifest.json'), 'utf8'));
const appFolder = path.join(fixture, 'app');
mkdirSync(path.join(fixture, 'runtime-user-data'), {recursive: true});
const reports = path.join(fixture, 'reports'); mkdirSync(reports, {recursive: true});
// Instrument only this disposable app copy. Frozen backend, browser and frontend
// files remain the candidate's originals. The distributed ZIP is untouched.
const candidateVersion = require('../package.json').version;
cpSync(path.join(root, `dist/ManhwaStudio-${candidateVersion}-candidate/Payload`), appFolder, {recursive: true});
for (const file of ['main.js', 'real-chapter-check.js']) cpSync(path.join(root, 'build/desktop', file), path.join(appFolder, 'resources/app/build/desktop', file));
const env = {...process.env, MANHWA_CHECK_REAL_CHAPTER: fixture, MANHWA_CHECK_OUTPUT: reports,
  MANHWA_CHECK_PROJECTS: JSON.stringify([path.join(fixture, 'chapter.json'), path.join(fixture, 'saved-chapter.json')]),
  MANHWA_CHECK_COPY_CHOICES: JSON.stringify([fixture]), MANHWA_CHECK_EXPORT_CHOICES: JSON.stringify([path.join(fixture, 'chapter-export.mp4')]),
  MANHWA_CHECK_DECISIONS: JSON.stringify({save: [path.join(fixture, 'saved-chapter.json')], unsaved: [], recovery: []}),
  PATH: path.join(process.env.SystemRoot, 'System32'), MANHWA_PYTHON: 'C:\\missing-python\\python.exe', MANHWA_DEV_URL: 'http://127.0.0.1:1/'};
delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS; delete env.PYTHONPATH; delete env.PYTHONHOME;
const child = spawn(path.join(appFolder, 'ManhwaStudioCandidate.exe'), ['--startup-check', '--real-chapter-check'], {cwd: appFolder, env, windowsHide: true, stdio: 'inherit'});
const start = Date.now();
const timeout = setTimeout(() => {child.kill(); process.exitCode = 1;}, 1850000);
const sample = "import psutil,sys,json; p=psutil.Process(int(sys.argv[1])); items=[p]+p.children(recursive=True); values=[]\nfor x in items:\n try: values.append(x.memory_info().rss)\n except psutil.Error: pass\nprint(json.dumps({'bytes':sum(values),'processes':len(values)}))";
let peakBytes = 0, samples = 0;
const sampling = setInterval(() => {try {const value = JSON.parse(execFileSync(python, ['-c', sample, String(child.pid)], {windowsHide: true, encoding:'utf8', timeout:5000})); peakBytes = Math.max(peakBytes, value.bytes); samples++;} catch {}}, 2000);
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const preserve = () => { const changed = manifest.originals.filter(file => hash(file.path) !== file.sha256); const report = {ok: !changed.length, checkedOriginalFiles: manifest.originals.length, changedFiles: changed.map(f => path.basename(f.path))}; writeFileSync(path.join(reports, 'source-preservation.json'), JSON.stringify(report, null, 2)); if (changed.length) throw new Error('Original files changed'); };
child.on('error', error => {clearTimeout(timeout); clearInterval(sampling); console.error(error); process.exitCode = 1; preserve();});
child.on('exit', code => {
  clearTimeout(timeout); clearInterval(sampling); process.exitCode = code ?? 1;
  try {
    preserve();
    const report = JSON.parse(readFileSync(path.join(reports, 'frontend-real-chapter-check.json'), 'utf8'));
    report.testMethod = `Instrumented disposable copy of ${candidateVersion}: only main/check harness changed; original packaged frontend/Electron/frozen backend retained`;
    report.elapsedSeconds = (Date.now() - start) / 1000;
    report.processTreePeakMiB = Math.round(peakBytes / 1024**2 * 10) / 10;
    report.memorySampling = {intervalMs: 2000, samples, includesElectron: true, sharedPagesMayDoubleCount: true};
    report.originalsPreserved = true;
    writeFileSync(path.join(reports, 'real-chapter-result.json'), JSON.stringify(report, null, 2));
    writeFileSync(path.join(root, 'build/real-chapter-latest.json'), JSON.stringify({fixture, reports, result: report}, null, 2));
    if (!report.ok || report.details.engineVersion !== require('../package.json').version || !report.details.packaged) process.exitCode = 1;
    console.log('Chapter evidence: ' + reports);
  } catch (error) {console.error(error); process.exitCode = 1;}
});
