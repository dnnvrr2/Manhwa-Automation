import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, rename } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { MediaRegistry } from '../media-registry';

test('media grants allow only individual image files and revoke old project URLs', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'manhwa-media-test-'));
  try {
    const file = path.join(folder, 'panel #1.png');
    await writeFile(file, 'fixture');
    await writeFile(path.join(folder, 'private.txt'), 'private');
    const registry = new MediaRegistry();
    registry.clear('first');
    const grant = await registry.grant('first', file);
    assert.ok(grant);
    assert.equal((await registry.resolve(grant.preview))?.filename, file);
    assert.equal((await registry.resolve(grant.thumbnail))?.thumbnail, true);
    assert.equal(await registry.grant('first', path.join(folder, 'private.txt')), null);
    assert.equal(await registry.grant('first', folder), null);
    assert.equal(await registry.grant('wrong-project', file), null);
    assert.equal(await registry.grant('first', 'relative.png'), null);
    for (const url of ['manhwa-media://project/private.txt', grant.preview + '?path=private.txt',
      grant.preview.replace('/preview', '/%2e%2e/private.txt'), 'file:///' + file,
      'manhwa-media://project/00000000-0000-0000-0000-000000000000/preview']) {
      assert.equal(await registry.resolve(url), null);
    }
    await rename(file, path.join(folder, 'moved.png'));
    assert.equal(await registry.resolve(grant.preview), null);
    registry.clear('second');
    assert.equal(await registry.resolve(grant.preview), null);
  } finally {
    assert.equal(path.dirname(path.resolve(folder)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(folder).startsWith('manhwa-media-test-'));
    await rm(folder, { recursive: true, force: true });
  }
});
