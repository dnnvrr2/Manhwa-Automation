const path = require('node:path');
const { readFileSync, writeFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { ServiceClient } = require('../build/desktop/service-client.js');
const root = path.resolve(__dirname, '..');
const packaged = path.join(root, 'dist/ManhwaStudioPrototype-win32-x64');
const audio = path.join(root, 'build/live-narration.wav');
const hash = () => createHash('sha256').update(readFileSync(audio)).digest('hex');
const original = hash();
const project = path.join(root, 'build/live-packaged-transcription.json');
writeFileSync(project, JSON.stringify({ name: 'Live packaged transcription', panels: [{ path: '' }, { path: '' }], audio_path: audio,
  voice_speed: 1, script_text: 'The hero opened the door.\nHe walked into the garden.' }));
process.env.MANHWA_FERMION = path.join(root, '.venv/Scripts/fermion.exe');
const client = new ServiceClient(root, undefined, 10000, { executable: path.join(packaged, 'resources/backend/ManhwaEngine.exe'),
  ffmpeg: path.join(packaged, 'resources/tools/ffmpeg.exe'), cache: path.join(root, 'build/live-packaged-voice-cache') });
(async () => {
  const started = Date.now();
  try {
    const status = await client.start();
    if (status.state !== 'ready' || status.engine.engineVersion !== require('../package.json').version) throw new Error('M8 packaged engine not ready: ' + JSON.stringify(status));
    const summary = await client.openProject(project);
    let job = await client.storyJob(summary.projectId, 0, 'start');
    while (job.state === 'preparing' || job.state === 'transcribing') {
      if (Date.now() - started > 180000) { await client.storyJob(summary.projectId, 0, 'cancel', job.jobId); throw new Error('Live packaged recognition timed out.'); }
      await new Promise(resolve => setTimeout(resolve, 250));
      job = await client.storyJob(summary.projectId, 0, 'status', job.jobId);
    }
    if (job.state !== 'ready') throw new Error(job.message);
    const applied = await client.storyApply(summary.projectId, 0, job.jobId);
    const page = await client.storyRead(summary.projectId, applied.revision, 0, 0);
    if (!page.wordCount || page.mismatchTotal !== 0 || !applied.readiness.captionCount || hash() !== original) throw new Error('Packaged recognition/alignment check failed.');
    const report = { ok: true, engineVersion: require('../package.json').version, engine: 'frozen packaged service', recognizer: 'separately installed Phonon 2 runtime',
      elapsedSeconds: (Date.now() - started) / 1000, wordCount: page.wordCount, mismatches: page.mismatchTotal, duration: applied.duration, sourceUnchanged: true };
    writeFileSync(path.join(root, 'build/frontend-transcription-live-package-check.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
  } finally { client.stop(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
