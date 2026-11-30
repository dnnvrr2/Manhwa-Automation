import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ServiceClient } from '../service-client';
import { DesktopProjects } from '../projects';
import { MediaRegistry } from '../media-registry';
import { isProjectOpenResult, isExportPage, type ProjectOpenResult, type PlaybackJob } from '../contracts';

const root = path.resolve(__dirname, '../../..');
async function fixture() {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'manhwa-state-desktop-'));
  const filename = path.join(folder, 'project.json');
  await writeFile(path.join(folder, 'panel.png'), 'image fixture');
  await writeFile(filename, JSON.stringify({ name: 'Original', panels: [{ path: 'panel.png', id: 'stable', start_time: 0, end_time: 2 }], future: { retain: true } }));
  const client = new ServiceClient(root);
  assert.equal((await client.start()).state, 'ready');
  return { folder, filename, client, async close() {
    client.stop();
    assert.equal(path.dirname(folder), path.resolve(os.tmpdir()));
    assert.ok(path.basename(folder).startsWith('manhwa-state-desktop-'));
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } };
}

test('service saves authoritative edits and rejects the previous revision', async () => {
  const context = await fixture();
  try {
    const original = await context.client.openProject(context.filename);
    const changed = await context.client.editProject(original.projectId, 0, 'Changed');
    assert.equal(changed.revision, 1); assert.equal(changed.dirty, false);
    await assert.rejects(context.client.editProject(original.projectId, 0, 'Stale'), /REVISION_CONFLICT/);
    const saved = await context.client.saveProject(original.projectId, 1);
    assert.equal(saved.revision, 2); assert.equal(saved.dirty, false);
    const data = JSON.parse(await readFile(context.filename, 'utf8'));
    assert.equal(data.name, 'Changed'); assert.deepEqual(data.future, { retain: true });
    assert.equal((await context.client.inspectRecovery(context.filename)).available, false);
  } finally { await context.close(); }
});

test('desktop Save as cancellation retains autosaved current state', async () => {
  const context = await fixture();
  try {
    const events: unknown[] = [];
    const projects = new DesktopProjects(context.client, new MediaRegistry(), async () => context.filename, () => {}, {
      save: async () => null, unsaved: async () => 'cancel', recovery: async () => 'saved', changed: snapshot => events.push(snapshot),
    });
    const opened = await projects.open(); assert.ok(isProjectOpenResult(opened) && opened.kind === 'opened');
    const changed = await projects.edit(opened.project.projectId, 0, 'Changed');
    assert.ok(changed.kind === 'opened');
    assert.equal((await projects.save(changed.project.projectId, 1, true)).kind, 'cancelled');
    assert.equal(await projects.confirmClose(), true);
    assert.equal(projects.summary?.name, 'Changed'); assert.equal(projects.summary?.revision, 1);
    assert.equal(events.length, 2);
  } finally { await context.close(); }
});

test('a late narration result cannot grant media for the newer revision of the same project', async () => {
  const context = await fixture();
  try {
    class AudioSpy extends MediaRegistry {
      grants = 0;
      override async grantAudio(projectId: string, filename: string): Promise<string | null> {
        this.grants += 1; return super.grantAudio(projectId, filename);
      }
    }
    const media = new AudioSpy();
    const projects = new DesktopProjects(context.client, media, async () => context.filename, () => {});
    const opened = await projects.open(); assert.ok(opened.kind === 'opened');
    let release!: (value: PlaybackJob) => void;
    context.client.preparePlayback = () => new Promise(resolve => { release = resolve; });
    const stale = projects.preparePlayback(opened.project.projectId);
    const rejected = assert.rejects(stale, /different project version|project changed/);
    await projects.edit(opened.project.projectId, 0, 'New revision');
    release({ kind: 'playback-job', projectId: opened.project.projectId, revision: 0, jobId: 'old-job', state: 'ready',
      message: '', audioPath: path.join(context.folder, 'old.wav'), duration: 2, speed: 1, pitch: 0, cutCount: 0 });
    await rejected;
    assert.equal(media.grants, 0); assert.equal(projects.summary?.name, 'New revision');
  } finally { await context.close(); }
});

test('close accepts autosaved work and blocks conflicting unsaved edits', async () => {
  const context = await fixture();
  try {
    let decision: 'save' | 'discard' | 'cancel' = 'save';
    const events: unknown[] = [];
    const projects = new DesktopProjects(context.client, new MediaRegistry(), async () => context.filename, () => {}, {
      save: async () => null, unsaved: async () => decision, recovery: async () => 'saved', changed: snapshot => events.push(snapshot),
    });
    const opened = await projects.open(); assert.ok(opened.kind === 'opened');
    await projects.edit(opened.project.projectId, 0, 'Saved on close');
    assert.equal(await projects.confirmClose(), true);
    assert.equal(projects.summary?.dirty, false);
    assert.equal(JSON.parse(await readFile(context.filename, 'utf8')).name, 'Saved on close');
    const external = JSON.stringify({ name: 'External edit', panels: [] });
    await writeFile(context.filename, external);
    await projects.edit(opened.project.projectId, 1, 'Keep my edits');
    assert.equal(await projects.confirmClose(), false);
    assert.equal(projects.summary?.dirty, true);
    assert.equal(projects.summary?.name, 'Keep my edits');
    assert.equal((events.at(-1) as { kind: string }).kind, 'error');
    assert.equal(await readFile(context.filename, 'utf8'), external);
    decision = 'discard';
    assert.equal(await projects.confirmClose(), true);
    await assert.rejects(readFile(context.filename + '.autosave.json'), { code: 'ENOENT' });
    assert.equal(await readFile(context.filename, 'utf8'), external);
  } finally { await context.close(); }
});


test('close offers save, discard and cancel for unapplied editors, and saves their latest values', async () => {
  const context = await fixture();
  try {
    let decision: 'save' | 'discard' | 'cancel' = 'cancel';
    const projects = new DesktopProjects(context.client, new MediaRegistry(), async () => context.filename, () => {}, {
      save: async () => null, unsaved: async () => decision, recovery: async () => 'saved', changed: () => {},
    });
    await projects.open(); const id = projects.summary!.projectId;
    const original = await readFile(context.filename, 'utf8');
    const page = await projects.exportAction(id, 0, { action: 'read' }); assert.ok(isExportPage(page));
    await projects.storyAction(id, 0, { action: 'draft', dirty: true, pending: { action: 'replace', offset: 0, length: 0, text: 'Draft saved on close' } });
    await projects.audioAction(id, 0, { action: 'draft', dirty: true, pending: { action: 'settings', speed: 1.5, pitch: 2, volume: .25, enabled: false } });
    await projects.exportAction(id, 0, { action: 'draft', dirty: true, pending: { action: 'settings', settings: { ...page.settings, font_size: 82 }, resolution: [1080, 1350], fps: 24 } });
    assert.equal(await projects.confirmClose(), false);
    assert.equal(projects.hasEditorDraft, true); assert.equal(projects.summary!.revision, 0);
    decision = 'discard'; assert.equal(await projects.confirmClose(), true);
    assert.equal(await readFile(context.filename, 'utf8'), original);
    assert.equal(projects.summary!.revision, 0);
    decision = 'save'; assert.equal(await projects.confirmClose(), true);
    const saved = JSON.parse(await readFile(context.filename, 'utf8'));
    assert.equal(saved.script_text, 'Draft saved on close'); assert.equal(saved.voice_pitch, 2);
    assert.equal(saved.caption_settings.font_size, 82); assert.deepEqual(saved.resolution, [1080, 1350]); assert.equal(saved.fps, 24);
    assert.deepEqual(saved.future, { retain: true }); assert.equal(projects.hasEditorDraft, false); assert.equal(projects.summary!.dirty, false);
  } finally { await context.close(); }
});

test('invalid pending values and a failed close save keep the editor open; retry does not apply a script twice', async () => {
  const context = await fixture();
  try {
    const events: ProjectOpenResult[] = [];
    const projects = new DesktopProjects(context.client, new MediaRegistry(), async () => context.filename, () => {}, {
      save: async () => null, unsaved: async () => 'save', recovery: async () => 'saved', changed: result => events.push(result),
    });
    await projects.open(); const id = projects.summary!.projectId;
    await projects.audioAction(id, 0, { action: 'draft', dirty: true, pending: null });
    assert.equal(await projects.confirmClose(), false); assert.equal(projects.summary!.revision, 0);
    await projects.audioAction(id, 0, { action: 'draft', dirty: false });
    await projects.storyAction(id, 0, { action: 'draft', dirty: true, pending: { action: 'replace', offset: 0, length: 0, text: 'Only once' } });
    const save = context.client.saveProject.bind(context.client);
    context.client.saveProject = async () => { throw new Error('Disk unavailable'); };
    assert.equal(await projects.confirmClose(), false); assert.equal(events.at(-1)?.kind, 'error');
    assert.equal(projects.summary!.dirty, false);
    context.client.saveProject = save;
    assert.equal(await projects.confirmClose(), true);
    assert.equal(JSON.parse(await readFile(context.filename, 'utf8')).script_text, 'Only once');
  } finally { await context.close(); }
});
