import { readFileSync, lstatSync } from 'node:fs';
import path from 'node:path';

export const notificationAppId = 'local.ManhwaStudio.Candidate';
export const notificationAppName = 'Manhwa Studio Candidate';

// Only the owned installed app may let Electron register a real Start menu
// shortcut and toast activator. Portable and hidden regression builds cannot.
export function installedNotificationShortcut(executable: string, localAppData: string,
  readShortcut: (filename: string) => {target: string}): string | undefined {
  try {
    const folder = path.join(localAppData, 'ManhwaStudioCandidate');
    if (path.resolve(executable).toLowerCase() !== path.join(folder, 'ManhwaStudioCandidate.exe').toLowerCase()
      || lstatSync(folder).isSymbolicLink()) return;
    const owner = JSON.parse(readFileSync(path.join(folder, '.manhwa-install.json'), 'utf8').replace(/^\uFEFF/, ''));
    const manifest = JSON.parse(readFileSync(path.join(folder, 'payload-manifest.json'), 'utf8'));
    if (owner.product !== 'ManhwaStudioCandidate-v1' || manifest.product !== owner.product
      || !owner.shortcutPath || path.basename(owner.shortcutPath) !== `${notificationAppName}.lnk`
      || lstatSync(owner.shortcutPath).isSymbolicLink()) return;
    const shortcut = readShortcut(owner.shortcutPath);
    if (path.resolve(shortcut.target).toLowerCase() !== path.resolve(executable).toLowerCase()) return;
    return owner.shortcutPath;
  } catch { return; }
}
