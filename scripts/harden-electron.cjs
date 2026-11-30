const path = require('node:path');
const {writeFileSync} = require('node:fs');
const root = path.resolve(__dirname, '..');
const expected = path.join(root, 'dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe');
(async () => {
  const {flipFuses, getCurrentFuseWire, FuseVersion, FuseV1Options, FuseState} = await import('@electron/fuses');
  const executable = path.resolve(process.argv[2] || expected);
  if (executable !== expected) throw new Error('Only the copied prototype executable may be hardened');
  const options = ['RunAsNode', 'EnableNodeOptionsEnvironmentVariable', 'EnableNodeCliInspectArguments'];
  await flipFuses(executable, {version: FuseVersion.V1, ...Object.fromEntries(options.map(name => [FuseV1Options[name], false]))});
  const actual = await getCurrentFuseWire(executable);
  if (!options.every(name => actual[FuseV1Options[name]] === FuseState.DISABLE)) throw new Error('Electron fuse verification failed');
  const report = {electron: require('../node_modules/electron/package.json').version,
    disabled: options, unsigned: true, asarIntegrityEnabled: false};
  writeFileSync(path.join(path.dirname(executable), 'ELECTRON_HARDENING.json'), JSON.stringify(report, null, 2));
  console.log('Copied candidate runtime launch/debug modes disabled and verified.');
})().catch(error => {console.error(error); process.exitCode = 1;});
