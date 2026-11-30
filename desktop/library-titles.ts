import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { PROJECT_ACCOUNTS, type LibraryTitleSuggestion, type ProjectAccount } from './contracts';

/** Read saved edit times without opening or rewriting Panel Cropper projects. */
export async function listLibraryTitles(root: string, account: ProjectAccount): Promise<LibraryTitleSuggestion[]> {
  if (!PROJECT_ACCOUNTS.includes(account)) throw new Error('Choose a username folder.');
  const directory = path.join(root, account);
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw new Error('The Panel Cropper library could not be read.'); }
  const titles: LibraryTitleSuggestion[] = [];
  // Each project is shallow: no scanning thousands of source images or crops.
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const folder = path.join(directory, entry.name);
    try {
      let modified = (await stat(folder)).mtimeMs;
      const metadata = path.join(folder, 'project.json');
      try {
        const info = await stat(metadata);
        modified = info.mtimeMs;
        if (info.isFile() && info.size <= 32 * 1024 * 1024) {
          const project: unknown = JSON.parse((await readFile(metadata, 'utf8')).replace(/^\uFEFF/, ''));
          if (project && typeof project === 'object' && 'updatedAt' in project && typeof project.updatedAt === 'string') {
            const savedEdit = Date.parse(project.updatedAt);
            if (Number.isFinite(savedEdit) && savedEdit > 0) modified = savedEdit;
          }
        }
      } catch { /* Plain image folders and interrupted JSON saves use their filesystem edit time. */ }
      titles.push({ name: entry.name, modified });
    } catch { /* A folder can be moved or deleted while the library is being read. */ }
  }
  return titles.sort((a, b) => b.modified - a.modified || a.name.localeCompare(b.name));
}
