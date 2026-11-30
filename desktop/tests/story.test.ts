import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { ServiceClient } from '../service-client';
import { DesktopProjects } from '../projects';
import { MediaRegistry } from '../media-registry';
import { isStoryRequest, isStoryPage, isTranscriptionJob, type TranscriptionJob } from '../contracts';

const root = path.resolve(__dirname, '../../..');
test('script boundary rejects paths, malformed edits, and inconsistent pages', () => {
  assert.equal(isStoryRequest({ action: 'start', executable: 'bad.exe' }), false);
  assert.equal(isStoryRequest({ action: 'import-script', path: 'private.txt' }), false);
  assert.equal(isStoryRequest({ action: 'replace', offset: 0, length: true, text: 'a' }), false);
  assert.equal(isStoryRequest({ action: 'replace', offset: 0, length: 0, text: '😀'.repeat(4000) }), true);
  assert.equal(isStoryRequest({ action: 'replace', offset: 0, length: 0, text: 'a'.repeat(4001) }), false);
  assert.equal(isStoryPage({ kind: 'story-page', text: 'wrong length' }), false);
  assert.equal(isTranscriptionJob({ kind: 'transcription-job', projectId: 'p', revision: 0, jobId: 'j', state: 'ready', message: 'Apply' }), true);
  assert.equal(isTranscriptionJob({ kind: 'transcription-job', projectId: 'p', revision: -1, jobId: 'j', state: 'ready', message: '' }), false);
});

test('drafts block project loss; page edits and late job results respect revisions', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'manhwa-story-desktop-'));
  const filename = path.join(folder, 'project.json');
  await writeFile(filename, JSON.stringify({ name: 'Script', panels: [], script_text: 'Hello\nworld', future: 'retained' }));
  const client = new ServiceClient(root);
  try {
    assert.equal((await client.start()).state, 'ready');
    const projects = new DesktopProjects(client, new MediaRegistry(), async () => filename, () => {}, {
      save: async () => null, unsaved: async () => 'discard', recovery: async () => 'saved', changed: () => {},
    });
    const opened = await projects.open(); assert.equal(opened.kind, 'opened');
    const id = projects.summary!.projectId;
    const page = await projects.storyAction(id, 0, { action: 'read', offset: 0, mismatchOffset: 0 });
    assert.ok(isStoryPage(page)); assert.equal(page.text, 'Hello\nworld');
    await projects.storyAction(id, 0, { action: 'draft', dirty: true });
    assert.equal(await projects.confirmClose(), true);
    const serviceStatus = client.status;
    client.status = { state: 'error', message: 'Disconnected', action: 'Retry' };
    await projects.storyAction(id, 0, { action: 'draft', dirty: false });
    assert.equal(await projects.confirmClose(), true, 'Discard must remain available after the engine disconnects');
    await projects.storyAction(id, 0, { action: 'draft', dirty: true });
    assert.equal(await projects.confirmClose(), true, "Don't Save must close with unapplied drafts even when disconnected");
    client.status = serviceStatus;
    assert.equal((await projects.open()).kind, 'error');
    assert.equal((await projects.save(id, 0, false)).kind, 'error');
    assert.equal((await projects.history(id, 0, 'undo')).kind, 'error');
    const applied = await projects.storyAction(id, 0, { action: 'replace', offset: 0, length: 5, text: 'Hi' });
    assert.equal(applied.kind, 'opened'); assert.equal(projects.hasScriptDraft, false);
    const next = await projects.storyAction(id, 1, { action: 'read', offset: 0, mismatchOffset: 0 });
    assert.ok(isStoryPage(next)); assert.equal(next.text, 'Hi\nworld');
    let resolve!: (job: TranscriptionJob) => void;
    client.storyJob = () => new Promise(done => { resolve = done; });
    const late = projects.storyAction(id, 1, { action: 'status', jobId: 'old' });
    await projects.edit(id, 1, 'New revision');
    resolve({ kind: 'transcription-job', projectId: id, revision: 1, jobId: 'old', state: 'ready', message: 'obsolete' });
    assert.equal((await late).kind, 'error');
    assert.equal(projects.summary!.revision, 2);
    assert.equal((await projects.storyAction(id, 1, { action: 'apply', jobId: 'old' })).kind, 'error');
  } finally {
    client.stop();
    assert.equal(path.dirname(folder), path.resolve(os.tmpdir())); assert.ok(path.basename(folder).startsWith('manhwa-story-desktop-'));
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
