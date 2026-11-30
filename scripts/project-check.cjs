const { spawn } = require('node:child_process');
const { mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync } = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const root = process.cwd();
const folder = path.join(root, 'build', 'project-check-fixtures');
mkdirSync(folder, { recursive: true });
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
writeFileSync(path.join(folder, 'panel.png'), image);
writeFileSync(path.join(folder, 'corrupt.png'), 'This is not an image.');
const restored = path.resolve(folder, 'restored.png');
if (path.dirname(restored) !== path.resolve(folder)) throw new Error('Invalid fixture path');
if (existsSync(restored)) unlinkSync(restored);
const write = (name, project) => {
  const filename = path.join(folder, name + '.json');
  writeFileSync(filename, JSON.stringify(project)); return filename;
};
const choices = [
  write('many-panels', { name: 'Large library check', panels: Array.from({ length: 3000 }, (_, i) => ({
    id: `fixture-${i}`, path: 'panel.png', original_file: 'panel.png', start_time: i / 10, end_time: (i + 1) / 10,
  })), script_text: Array.from({ length: 3000 }, (_, i) => `Narration for panel ${i + 1}`).join('\n') }),
  write('missing-panels', { name: 'Missing files check', panels: [
    { path: 'restored.png' }, { path: 'panel.png', crop_path: 'gone-crop.png' }, { path: 'corrupt.png' },
  ] }),
  write('empty-project', { name: 'Empty project check', panels: [] }),
  write('invalid-project', { unrelated: true }), null,
];
const arg = process.argv.indexOf('--project');
let actual;
let before;
if (arg !== -1) {
  actual = path.resolve(process.argv[arg + 1]);
  before = createHash('sha256').update(readFileSync(actual)).digest('hex');
  choices.push(actual);
}
const env = { ...process.env, MANHWA_CHECK_PROJECTS: JSON.stringify(choices) };
delete env.ELECTRON_RUN_AS_NODE;
delete env.MANHWA_DEV_URL;
async function run() {
  let server;
  if (process.argv.includes('--development')) {
    const { createServer } = await import('vite');
    server = await createServer();
    try { await server.listen(); } catch (error) { await server.close(); throw error; }
    env.MANHWA_DEV_URL = server.resolvedUrls.local[0];
  }
  const child = spawn(require('electron'), ['.', '--startup-check', '--project-check'], { stdio: 'inherit', env, windowsHide: true });
  const timer = setTimeout(() => { child.kill(); process.exitCode = 1; }, 60000);
  child.on('error', async error => { clearTimeout(timer); console.error(error); await server?.close(); process.exitCode = 1; });
  child.on('exit', async code => {
    clearTimeout(timer);
    await server?.close();
    const unchanged = !actual || createHash('sha256').update(readFileSync(actual)).digest('hex') === before;
    if (!unchanged) console.error('The real project changed during the read-only check.');
    process.exitCode = unchanged ? code ?? 1 : 1;
  });
}
run().catch(error => { console.error(error); process.exitCode = 1; });
