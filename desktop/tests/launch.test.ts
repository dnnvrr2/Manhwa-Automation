import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { launchProject } from '../launch';

test('launch accepts one quoted/local JSON path and rejects malformed project arguments', () => {
  const cwd = path.resolve('projects');
  assert.deepEqual(launchProject(['app'], cwd), {});
  assert.equal(launchProject(['app','--project','Elente 21.json'], cwd).filename, path.join(cwd, 'Elente 21.json'));
  for (const argv of [['--project'], ['--project','--startup-check'], ['--project','https://example.com/project.json'], ['--project','clip.mp4'], ['--project','a.json','--project','b.json'], ['--project','bad\0.json']]) assert.ok(launchProject(argv, cwd).error);
});
