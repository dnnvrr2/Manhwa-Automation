import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { PROJECT_ACCOUNTS } from './contracts';

export function createOutputFolders(outputRoot: string): void {
  for (const account of PROJECT_ACCOUNTS) mkdirSync(path.join(outputRoot, account), { recursive: true });
}

export function projectExportPath(projectsRoot: string, outputRoot: string, projectFile: string): string {
  const relative = path.relative(projectsRoot, projectFile);
  const account = PROJECT_ACCOUNTS.find(account => relative.startsWith(account + path.sep));
  return path.join(outputRoot, account ?? '', `${path.parse(projectFile).name}.mp4`);
}
