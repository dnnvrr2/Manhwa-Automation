import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { ServiceClient } from '../service-client';
import { DesktopProjects } from '../projects';
import { MediaRegistry } from '../media-registry';
import { isAudioRequest, isAudioPage, isWaveform, type Waveform } from '../contracts';

const root = path.resolve(__dirname, '../../..');
function wav(): Buffer {
  const bytes = Buffer.alloc(44 + 64000 * 2); bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(16000, 24);
  bytes.writeUInt32LE(32000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(128000, 40);
  for (let i = 0; i < 64000; i++) bytes.writeInt16LE(1000 * (1 + Math.floor(i / 16000)), 44 + i * 2);
  return bytes;
}
async function fixture() {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'manhwa-audio-desktop-'));
  const filename = path.join(folder, 'project.json');
  const words = ['one', 'two', 'three', 'four'].map((text, i) => ({ text, start: i, end: i + 1 }));
  await writeFile(path.join(folder, 'voice.wav'), wav());
  await writeFile(filename, JSON.stringify({ name: 'Audio', panels: [{ path: '', start_time: 0, end_time: 2 }, { path: '', start_time: 2, end_time: 4 }],
    audio_path: 'voice.wav', script_text: 'one two\nthree four', source_words: words, words, voice_speed: 1, future: true }));
  const client = new ServiceClient(root); assert.equal((await client.start()).state, 'ready');
  const media = new MediaRegistry();
  const projects = new DesktopProjects(client, media, async () => filename, () => {}, { save: async () => null, unsaved: async () => 'discard', recovery: async () => 'saved', changed: () => {}, importMusic: async () => null });
  assert.equal((await projects.open()).kind, 'opened');
  return { folder, filename, client, media, projects, id: projects.summary!.projectId, async close() {
    client.stop(); assert.equal(path.dirname(folder), path.resolve(os.tmpdir())); assert.ok(path.basename(folder).startsWith('manhwa-audio-desktop-'));
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } };
}

test('audio bridge rejects arbitrary paths, malformed cuts/settings, and unbounded waveforms', () => {
  assert.equal(isAudioRequest({ action: 'import-music', path: 'secret.wav' }), false);
  assert.equal(isAudioRequest({ action: 'waveform', jobId: 'arbitrary' }), false);
  assert.equal(isAudioRequest({ action: 'cut', first: 0, last: 1001 }), false);
  assert.equal(isAudioRequest({ action: 'cut', first: true, last: 2 }), false);
  assert.equal(isAudioRequest({ action: 'settings', speed: 1, pitch: 0, volume: .16, enabled: false }), true);
  assert.equal(isAudioRequest({ action: 'settings', speed: NaN, pitch: 0, volume: .16, enabled: false }), false);
  const wave = { kind: 'waveform', projectId: 'p', revision: 0, jobId: 'j', duration: 1, peaks: [.2, .7] };
  assert.ok(isWaveform(wave)); assert.equal(isWaveform({ ...wave, peaks: Array(2049).fill(1) }), false);
  assert.equal(isWaveform({ ...wave, peaks: [Infinity] }), false);
});

test('audio edits revoke old media, preserve noops, protect drafts, and keep source bytes', async () => {
  const f = await fixture();
  try {
    const original = await readFile(path.join(f.folder, 'voice.wav'));
    const source = await f.projects.preparePlayback(f.id);
    const wave = await f.projects.audioAction(f.id, 0, { action: 'waveform' }); assert.ok(isWaveform(wave));
    await f.projects.audioAction(f.id, 0, { action: 'settings', speed: 1, pitch: 0, volume: .16, enabled: false });
    assert.equal(f.projects.summary!.revision, 0); assert.ok(await f.media.resolve(source.mediaUrl));
    await f.projects.audioAction(f.id, 0, { action: 'draft', dirty: true });
    assert.equal((await f.projects.save(f.id, 0, false)).kind, 'error'); assert.equal(await f.projects.confirmClose(), true);
    const status = f.client.status; f.client.status = { state: 'error', message: 'Offline', action: 'Retry' };
    await f.projects.audioAction(f.id, 0, { action: 'draft', dirty: false }); assert.equal(await f.projects.confirmClose(), true);
    f.client.status = status;
    await f.projects.audioAction(f.id, 0, { action: 'draft', dirty: true });
    const changed = await f.projects.audioAction(f.id, 0, { action: 'settings', speed: 2, pitch: 0, volume: .16, enabled: false });
    assert.equal(changed.kind, 'opened'); assert.equal(f.projects.hasEditorDraft, false); assert.equal(await f.media.resolve(source.mediaUrl), null);
    const page = await f.projects.audioAction(f.id, 1, { action: 'read', offset: 0 }); assert.ok(isAudioPage(page)); assert.equal(page.words[2].start, 1);
    const cut = await f.projects.audioAction(f.id, 1, { action: 'cut', first: 1, last: 2 }); assert.equal(cut.kind, 'opened');
    const saved = await f.projects.save(f.id, 2, false); assert.equal(saved.kind, 'opened');
    const data = JSON.parse(await readFile(f.filename, 'utf8'));
    assert.deepEqual(data.audio_cuts, [[1, 2]]); assert.equal(data.source_words[1].start, 2); assert.equal(data.words[1].start, .5); assert.equal(data.future, true);
    assert.equal((await f.projects.audioAction(f.id, 1, { action: 'cut', first: 0, last: 1 })).kind, 'error');
    assert.deepEqual(await readFile(path.join(f.folder, 'voice.wav')), original);
  } finally { await f.close(); }
});

test('preview cancellation revokes audio and rejects a waveform arriving from the cancelled job', async () => {
  const f = await fixture();
  try {
    const source = await f.projects.preparePlayback(f.id);
    const wave = await f.projects.audioAction(f.id, 0, { action: 'waveform' }); assert.ok(isWaveform(wave));
    let resolve!: (value: Waveform) => void;
    f.client.waveform = () => new Promise(done => { resolve = done; });
    const pending = f.projects.audioAction(f.id, 0, { action: 'waveform' });
    await new Promise(done => setTimeout(done, 10));
    assert.equal((await f.projects.audioAction(f.id, 0, { action: 'cancel-preview' })).kind, 'cancelled');
    resolve(wave);
    assert.equal((await pending).kind, 'error'); assert.equal(await f.media.resolve(source.mediaUrl), null);
    assert.equal(f.projects.summary!.revision, 0);
    assert.notEqual((await f.projects.preparePlayback(f.id)).mediaUrl, source.mediaUrl);
  } finally { await f.close(); }
});
