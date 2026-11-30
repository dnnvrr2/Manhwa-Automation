import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { PROJECT_ACCOUNTS, type HomeProject, type ProjectAccount, type ProjectCreation } from './contracts';
import { nextUntitledProjectPath } from './project-paths';

export function accountProjectPath(root: string, options: ProjectCreation): string {
  if (!options || !PROJECT_ACCOUNTS.includes(options.account)) throw new Error('Choose a username folder.');
  const name = typeof options.name === 'string' ? options.name.trim() : '';
  if (name.length > 120 || /[<>:"/\\|?*\x00-\x1f]/.test(name) || /[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name) || name === '.' || name === '..') throw new Error('Use a project name without reserved file characters.');
  const directory = path.join(root, options.account);
  mkdirSync(directory, { recursive: true });
  const filename = name ? path.join(directory, `${name}.json`) : nextUntitledProjectPath(directory);
  if (existsSync(filename) || existsSync(filename + '.autosave.json')) throw new Error('A project with this name already exists in this folder.');
  return filename;
}

export function listHomeProjects(root: string): HomeProject[] {
  const projects: HomeProject[] = [];
  for (const account of [...PROJECT_ACCOUNTS, null] as (ProjectAccount | null)[]) {
    const directory = account ? path.join(root, account) : root;
    mkdirSync(directory, { recursive: true });
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.json') || entry.name.endsWith('.autosave.json')) continue;
      const filename = path.join(directory, entry.name);
      projects.push({ name: path.basename(entry.name, '.json'), account, filePath: filename, modified: statSync(filename).mtimeMs });
    }
  }
  return projects.sort((a, b) => b.modified - a.modified).slice(0, 500);
}
