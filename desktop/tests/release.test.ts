import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { ServiceClient } from '../service-client';
import { DesktopProjects } from '../projects';
import { MediaRegistry } from '../media-registry';
import { isStoryRequest } from '../contracts';

test('new project respects cancellation, drafts, unsaved choices, and existing files', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'manhwa-release-desktop-'));
  const filename = path.join(folder, 'New.json');
  const client = new ServiceClient(path.resolve(__dirname, '../../..'));
  let choice: string | null = null;
  let discard: 'cancel' | 'discard' = 'cancel';
  let pickers = 0;
  try {
    assert.equal((await client.start()).state, 'ready');
    const projects = new DesktopProjects(client, new MediaRegistry(), async () => filename, () => {}, {
      create: async () => { pickers++; return choice; }, save: async () => null, unsaved: async () => discard, recovery: async () => 'saved', changed: () => {},
    });
    assert.equal((await projects.create()).kind, 'cancelled');
    assert.equal(projects.summary, undefined);
    choice = filename; assert.equal((await projects.create()).kind, 'opened');
    const id = projects.summary!.projectId;
    const original = await readFile(filename);
    await projects.storyAction(id, 0, { action: 'draft', dirty: true });
    const calls = pickers; assert.equal((await projects.create()).kind, 'error'); assert.equal(pickers, calls);
    await projects.storyAction(id, 0, { action: 'draft', dirty: false });
    await projects.edit(id, 0, 'Edited');
    assert.equal((await projects.create()).kind, 'cancelled'); assert.equal(projects.summary!.projectId, id);
    discard = 'discard'; assert.equal((await projects.create()).kind, 'error');
    assert.deepEqual(await readFile(filename), original);
    assert.equal(projects.summary!.name, 'Edited');
    assert.equal(isStoryRequest({ action: 'import-transcript' }), true);
    assert.equal(isStoryRequest({ action: 'import-transcript', path: 'private.json' }), false);
  } finally {
    client.stop();
    assert.equal(path.dirname(folder), path.resolve(os.tmpdir())); assert.ok(path.basename(folder).startsWith('manhwa-release-desktop-'));
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
