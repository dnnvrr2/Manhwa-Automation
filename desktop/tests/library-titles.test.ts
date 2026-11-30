import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, utimes, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { listLibraryTitles } from '../library-titles';

test('library suggestions follow saved edits, isolate usernames, and leave the library untouched', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'manhwa-library-titles-'));
  try {
    const metadata = async (account: string, name: string, updatedAt: string) => {
      const folder = path.join(root, account, name);
      await mkdir(folder, { recursive: true });
      const file = path.join(folder, 'project.json');
      await writeFile(file, JSON.stringify({ projectName: name, updatedAt }));
      return file;
    };
    const old = await metadata('dsnvr2', 'Older title 2', '2026-10-01T10:00:00+00:00');
    await metadata('dsnvr2', 'Recently edited', '2026-11-18T10:00:00+00:00');
    await metadata('denvnoir', 'Other account', '2026-12-01T10:00:00+00:00');
    const original = await readFile(old);
    // A copied file's newer filesystem time must not replace its saved edit time.
    await utimes(old, new Date('2027-01-01'), new Date('2027-01-01'));
    assert.deepEqual((await listLibraryTitles(root, 'dsnvr2')).map(item => item.name), ['Recently edited', 'Older title 2']);
    assert.deepEqual((await listLibraryTitles(root, 'denvnoir')).map(item => item.name), ['Other account']);
    assert.deepEqual(await listLibraryTitles(root, '2dsnvr'), []);
    assert.deepEqual(await readFile(old), original);
    await assert.rejects(listLibraryTitles(root, '../dsnvr2' as 'dsnvr2'), /username/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('plain folders and damaged metadata remain usable with filesystem timestamps', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'manhwa-library-titles-'));
  try {
    const plain = path.join(root, 'sylver193', 'Plain images');
    const damaged = path.join(root, 'sylver193', 'Interrupted save');
    const invalid = path.join(root, 'sylver193', 'Invalid edit date');
    for (const folder of [plain, damaged, invalid]) await mkdir(folder, { recursive: true });
    await writeFile(path.join(damaged, 'project.json'), '{unfinished');
    await writeFile(path.join(invalid, 'project.json'), JSON.stringify({ updatedAt: 'invalid' }));
    await utimes(plain, new Date('2026-01-01'), new Date('2026-01-01'));
    await utimes(path.join(damaged, 'project.json'), new Date('2026-02-01'), new Date('2026-02-01'));
    await utimes(path.join(invalid, 'project.json'), new Date('2026-03-01'), new Date('2026-03-01'));
    const titles = await listLibraryTitles(root, 'sylver193');
    assert.deepEqual(titles.map(item => item.name), ['Invalid edit date', 'Interrupted save', 'Plain images']);
    assert.ok(titles.every(item => Number.isFinite(item.modified)));
  } finally { await rm(root, { recursive: true, force: true }); }
});
