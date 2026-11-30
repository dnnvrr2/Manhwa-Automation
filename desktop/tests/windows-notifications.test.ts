import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {installedNotificationShortcut, notificationAppName} from '../windows-notifications';

test('notification registration requires the owned installed executable and matching shortcut', () => {
  const base = mkdtempSync(path.join(os.tmpdir(), 'manhwa-notifications-'));
  try {
    const folder = path.join(base, 'ManhwaStudioCandidate'); mkdirSync(folder);
    const executable = path.join(folder, 'ManhwaStudioCandidate.exe');
    const shortcutPath = path.join(base, `${notificationAppName}.lnk`); writeFileSync(shortcutPath, 'fixture');
    writeFileSync(path.join(folder, 'payload-manifest.json'), JSON.stringify({product: 'ManhwaStudioCandidate-v1'}));
    const owner = path.join(folder, '.manhwa-install.json');
    writeFileSync(owner, '\uFEFF' + JSON.stringify({product: 'ManhwaStudioCandidate-v1', shortcutPath}));
    assert.equal(installedNotificationShortcut(executable, base, () => ({target: executable})), shortcutPath);
    assert.equal(installedNotificationShortcut(path.join(base, 'Portable.exe'), base, () => {throw new Error('Must not access shortcuts');}), undefined);
    assert.equal(installedNotificationShortcut(executable, base, () => ({target: path.join(base, 'Foreign.exe')})), undefined);
    writeFileSync(owner, JSON.stringify({product: 'foreign', shortcutPath}));
    assert.equal(installedNotificationShortcut(executable, base, () => {throw new Error('Must preserve foreign registration');}), undefined);
    writeFileSync(owner, JSON.stringify({product: 'ManhwaStudioCandidate-v1', shortcutPath: path.join(base, 'other.lnk')}));
    assert.equal(installedNotificationShortcut(executable, base, () => ({target: executable})), undefined);
  } finally {rmSync(base, {recursive: true, force: true});}
});
