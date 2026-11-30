import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { accountProjectPath, listHomeProjects } from '../home-projects';

test('username projects stay in their folder and cannot overwrite existing work', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'manhwa-home-'));
  try {
    const filename = accountProjectPath(root, { account: 'dsnvr2', name: 'Chapter 1' });
    assert.equal(filename, path.join(root, 'dsnvr2', 'Chapter 1.json'));
    writeFileSync(filename, '{}');
    assert.throws(() => accountProjectPath(root, { account: 'dsnvr2', name: 'Chapter 1' }), /already exists/);
    for (const name of ['../other', 'CON', 'nul.txt', 'Chapter.', 'bad:name']) assert.throws(() => accountProjectPath(root, { account: 'dsnvr2', name }), /project name/);
    assert.throws(() => accountProjectPath(root, { account: '../other' as 'dsnvr2', name: 'Chapter' }), /username/);
    const untitled = accountProjectPath(root, { account: 'denvnoir', name: '' });
    writeFileSync(untitled + '.autosave.json', '{}');
    assert.notEqual(accountProjectPath(root, { account: 'denvnoir', name: '' }), untitled);
    writeFileSync(path.join(root, 'Older project.json'), '{}');
    const list = listHomeProjects(root);
    assert.equal(list.length, 2);
    assert.ok(list.some(item => item.account === 'dsnvr2' && item.name === 'Chapter 1'));
    assert.ok(list.some(item => item.account === null && item.name === 'Older project'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});
