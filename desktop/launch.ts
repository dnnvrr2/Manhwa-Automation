import path from 'node:path';

export function launchProject(argv: string[], cwd: string): { filename?: string; error?: string } {
  const indices = argv.flatMap((arg, index) => arg === '--project' ? [index] : []);
  if (!indices.length) return {};
  if (indices.length !== 1) return {error: 'Choose one project JSON file to open.'};
  const value = argv[indices[0] + 1];
  if (!value || value.startsWith('--') || value.includes('\0') || value.length > 8192 || /^\w+:\/\//.test(value)) return {error: 'Choose a local project JSON filename after --project.'};
  const filename = path.resolve(cwd, value);
  if (path.extname(filename).toLowerCase() !== '.json') return {error: 'Open a Manhwa Studio project JSON file.'};
  return {filename};
}
