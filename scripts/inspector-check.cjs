const { writeFileSync, readFileSync, mkdtempSync } = require('node:fs');
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const source = require('./playback-fixtures.cjs').fixtures(root)[0];
const fixture = JSON.parse(readFileSync(source, 'utf8'));
fixture.audio_path = path.resolve(path.dirname(source), fixture.audio_path);
fixture.panels.forEach(panel => { panel.path = path.resolve(path.dirname(source), panel.path); });
const filename = path.join(root, `build/playback-check-fixtures/inspector-${Date.now()}.json`);
writeFileSync(filename, JSON.stringify(fixture));
const storyFolder = mkdtempSync(path.join(root, 'build/story-check-fixtures-'));
execFileSync(path.join(root, '.venv/Scripts/python.exe'), ['scripts/story-fixtures.py', storyFolder], { cwd: root, windowsHide: true });
const emptyFilename = path.join(storyFolder, 'empty.json');
writeFileSync(emptyFilename, JSON.stringify({ name: 'Empty project audio check', panels: fixture.panels }));
const env = { ...process.env, MANHWA_CHECK_PROJECTS: JSON.stringify([filename, emptyFilename]),
  MANHWA_CHECK_EMPTY_AUDIO: '1', MANHWA_FERMION: path.join(storyFolder, 'fixture-fermion.exe'),
  MANHWA_CHECK_STORY_CHOICES: JSON.stringify([null, path.join(storyFolder, 'voice.wav')]) };
delete env.ELECTRON_RUN_AS_NODE;
delete env.MANHWA_DEV_URL;
const packaged = process.argv.find(arg => arg.startsWith('--executable='));
const executable = packaged ? packaged.slice('--executable='.length) : require('electron');
const child = spawn(executable, [...(packaged ? [] : ['.']), '--startup-check', '--layout-check', '--inspector-check'], { cwd: root, env, windowsHide: true, stdio: 'inherit' });
const timer = setTimeout(() => { child.kill(); process.exitCode = 1; }, 90000);
child.on('error', error => { clearTimeout(timer); console.error(error); process.exitCode = 1; });
child.on('exit', code => { clearTimeout(timer); process.exitCode = code ?? 1; });
