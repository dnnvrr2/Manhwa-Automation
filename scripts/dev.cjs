const { spawn } = require('node:child_process');

async function main() {
  const { createServer } = await import('vite');
  const server = await createServer();
  try { await server.listen(); }
  catch (error) { await server.close(); throw error; }
  const url = server.resolvedUrls.local[0];
  console.log(`Manhwa Studio development frontend: ${url}`);
  const env = { ...process.env, MANHWA_DEV_URL: url };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = process.argv.includes('--startup-check') ? ['.', '--startup-check'] : ['.'];
  const child = spawn(require('electron'), args, { stdio: 'inherit', env });
  const close = async code => { child.kill(); await server.close(); process.exit(code); };
  child.on('exit', code => { void close(code ?? 1); });
  child.on('error', error => { console.error(error); void close(1); });
  process.on('SIGINT', () => { void close(0); });
  process.on('SIGTERM', () => { void close(0); });
}
main().catch(error => { console.error(error); process.exitCode = 1; });
