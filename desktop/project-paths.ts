import { existsSync } from 'node:fs';
import path from 'node:path';

export function nextUntitledProjectPath(directory: string): string {
  for (let index = 1; ; index += 1) {
    const filename = path.join(directory, `Untitled Project ${index}.json`);
    if (!existsSync(filename) && !existsSync(filename + '.autosave.json')) return filename;
  }
}
