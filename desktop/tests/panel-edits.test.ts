import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isPanelEdit, isPanelPage } from '../contracts';
import { DesktopProjects } from '../projects';
import { ServiceClient } from '../service-client';
import { MediaRegistry } from '../media-registry';

test('panel edit boundary rejects arbitrary commands, paths, malformed crops and large selections', () => {
  const valid = { command: 'panel.crop', changes: { index: 0, rect: [.1, .1, .5, .5] } };
  assert.equal(isPanelEdit(valid), true);
  for (const edit of [
    { ...valid, command: 'project.save' }, { ...valid, changes: { ...valid.changes, path: 'source.png' } },
    { ...valid, changes: { index: -1, rect: null } }, { ...valid, changes: { index: 0, rect: [.9, 0, .5, .5] } },
    { command: 'panel.settings', changes: { indices: [0, 0], field: 'effect', value: 'zoom_in' } },
    { command: 'panel.settings', changes: { indices: [0], field: 'path', value: 'anything' } },
    { command: 'panel.settings', changes: { indices: [0], field: 'effect', value: 'unexpected' } },
    { command: 'panel.duration', changes: { indices: [0], seconds: Infinity } },
    { command: 'panel.duration', changes: { indices: Array.from({ length: 1001 }, (_, i) => i), seconds: 3 } },
  ]) assert.equal(isPanelEdit(edit), false, JSON.stringify(edit));
});

test('native import cancellation, mutex, media revocation, stale source requests and crop undo', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'manhwa-panel-desktop-'));
  const filename = path.join(folder, 'project.json');
  const image = path.join(folder, 'panel.png');
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  await writeFile(image, bytes); await writeFile(filename, JSON.stringify({ name: 'Import', panels: [], future: true }));
  const client = new ServiceClient(path.resolve(__dirname, '../../..'));
  try {
    assert.equal((await client.start()).state, 'ready');
    let release!: (value: string[] | null) => void;
    const media = new MediaRegistry();
    const projects = new DesktopProjects(client, media, async () => filename, () => {}, {
      save: async () => null, unsaved: async () => 'cancel', recovery: async () => 'saved', changed: () => {},
      importPanels: () => new Promise(resolve => { release = resolve; }),
    });
    const opened = await projects.open(); assert.equal(opened.kind, 'opened'); if (opened.kind !== 'opened') return;
    const id = opened.project.projectId;
    const cancelled = projects.importPanels(id, 0); release(null);
    assert.equal((await cancelled).kind, 'cancelled'); assert.equal(projects.summary?.revision, 0);
    const importing = projects.importPanels(id, 0);
    assert.equal((await projects.edit(id, 0, 'Competing rename')).kind, 'cancelled');
    release([image]); const added = await importing; assert.equal(added.kind, 'opened'); if (added.kind !== 'opened') return;
    assert.equal(isPanelPage(added.page), true); assert.equal(added.project.panelCount, 1);
    const url = added.page.panels[0].mediaUrl!; assert.ok(await media.resolve(url));
    const sourceUrl = await projects.panelSource(id, 1, 0); assert.ok(sourceUrl);
    const unchanged = await projects.editPanels(id, 1, { command: 'panel.duration', changes: { indices: [0], seconds: 3 } });
    assert.equal(unchanged.kind, 'opened'); assert.equal(projects.summary?.revision, 1);
    assert.ok(await media.resolve(url)); assert.ok(await media.resolve(sourceUrl!));
    await assert.rejects(projects.panelSource(id, 0, 0), /project changed/i);
    await assert.rejects(projects.panelSource(id, 1, 2), /existing panel/i);
    const cropped = await projects.editPanels(id, 1, { command: 'panel.crop', changes: { index: 0, rect: [0, 0, 1, 1] } });
    assert.equal(cropped.kind, 'opened'); if (cropped.kind !== 'opened') return;
    assert.equal(await media.resolve(url), null);
    assert.equal(cropped.page.panels[0].cropped, true); assert.ok(await media.resolve(cropped.page.panels[0].mediaUrl!));
    const stale = await projects.editPanels(id, 1, { command: 'panel.crop', changes: { index: 0, rect: null } });
    assert.equal(stale.kind, 'error'); assert.equal(projects.summary?.revision, 2);
    const undone = await projects.history(id, 2, 'undo'); assert.equal(undone.kind, 'opened');
    if (undone.kind === 'opened') assert.equal(undone.page.panels[0].cropped, false);
    const beforeDrop = projects.summary!.revision;
    assert.equal((await projects.importPanels(id, beforeDrop, ['relative.png'])).kind, 'error');
    assert.equal((await projects.importPanels(id, beforeDrop, [])).kind, 'error');
    assert.equal((await projects.importPanels(id, beforeDrop, Array(101).fill(image))).kind, 'error');
    assert.equal((await projects.importPanels(id, beforeDrop, [filename])).kind, 'error');
    const corrupt = path.join(folder, 'bad.png'); await writeFile(corrupt, 'invalid');
    assert.equal((await projects.importPanels(id, beforeDrop, [image, corrupt])).kind, 'error');
    assert.equal(projects.summary!.revision, beforeDrop); assert.equal(projects.summary!.panelCount, 1);
    await projects.audioAction(id, beforeDrop, {action: 'draft', dirty: true});
    assert.equal((await projects.importPanels(id, beforeDrop, [image])).kind, 'error');
    await projects.audioAction(id, beforeDrop, {action: 'draft', dirty: false});
    const dropped = await projects.importPanels(id, beforeDrop, [image]); assert.equal(dropped.kind, 'opened');
    assert.equal(projects.summary!.panelCount, 2);
    await projects.history(id, projects.summary!.revision, 'undo'); assert.equal(projects.summary!.panelCount, 1);
    assert.deepEqual(await readFile(image), bytes);
  } finally {
    client.stop();
    assert.equal(path.dirname(folder), path.resolve(os.tmpdir())); assert.ok(path.basename(folder).startsWith('manhwa-panel-desktop-'));
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
