import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { isProjectSummary, parseEngineResponse } from '../contracts';
import { ServiceClient } from '../service-client';

const root = path.resolve(__dirname, '../../..');
const venvPython = path.join(root, '.venv', 'Scripts', 'python.exe');
const python = process.env.MANHWA_PYTHON ?? (existsSync(venvPython) ? venvPython : 'python');

test('response boundary rejects malformed payloads and incompatible versions', () => {
  for (const value of [null, [], {}, { version: 2, id: 'a', ok: true },
    { version: 1, id: 'a', ok: true, result: { status: 'ready' } },
    { version: 1, id: 'a', ok: false, error: { code: 123, message: 'Bad' } }]) {
    assert.throws(() => parseEngineResponse(JSON.stringify(value)));
  }
  assert.throws(() => parseEngineResponse('not-json'));
});

test('real service handshakes, handles concurrent status requests, and restarts', async () => {
  const client = new ServiceClient(root, python);
  try {
    assert.equal((await client.start()).state, 'ready');
    const results = await Promise.all([client.refresh(), client.refresh()]);
    assert.ok(results.every(result => result.state === 'ready'));
    client.stop();
    // Starting after a stop must reconnect rather than return an old ready state.
    assert.equal((await client.start()).state, 'ready');
    assert.equal((await client.refresh()).state, 'ready');
  } finally { client.stop(); }
});

test('project commands page a repository project without exceeding the transport limit', async () => {
  const client = new ServiceClient(root, python);
  try {
    await client.start();
    const summary = await client.openProject(path.join(root, 'projects', 'Elente 21.json'));
    assert.ok(summary.panelCount > 40);
    assert.equal(isProjectSummary(summary), true);
    for (const invalid of [{ ...summary.readiness, paragraphCount: -1 }, { ...summary.readiness, wordCount: Infinity },
      { ...summary.readiness, firstPanelIssue: summary.panelCount }, { ...summary.readiness, hasNarration: 'yes' }]) {
      assert.equal(isProjectSummary({ ...summary, readiness: invalid }), false);
    }
    const first = await client.getPanelPage(summary.projectId, 0);
    const last = await client.getPanelPage(summary.projectId, 40);
    assert.equal(first.panels[0].index, 0);
    assert.equal(last.panels[0].index, 40);
    await assert.rejects(client.openProject(path.join(root, 'missing-project.json')), /PROJECT_READ_FAILED/);
    assert.equal((await client.getPanelPage(summary.projectId, 0)).projectId, summary.projectId);
    assert.equal((await client.refresh()).state, 'ready');
  } finally { client.stop(); }
});

test('missing interpreter becomes an actionable error and can be retried', async () => {
  const client = new ServiceClient(root, path.join(root, 'missing-interpreter', 'python.exe'));
  try {
    const status = await client.start();
    assert.equal(status.state, 'error');
    if (status.state === 'error') assert.match(status.action, /MANHWA_PYTHON/);
    assert.equal((await client.start()).state, 'error');
  } finally { client.stop(); }
});

async function fakeService(source: string, expected: RegExp, timeout = 1000): Promise<void> {
  const fixture = mkdtempSync(path.join(os.tmpdir(), 'manhwa-service-test-'));
  mkdirSync(path.join(fixture, 'app', 'service'), { recursive: true });
  writeFileSync(path.join(fixture, 'app', '__init__.py'), '');
  writeFileSync(path.join(fixture, 'app', 'service', '__init__.py'), '');
  writeFileSync(path.join(fixture, 'app', 'service', '__main__.py'), source);
  const client = new ServiceClient(fixture, python, timeout);
  try {
    const status = await client.start();
    assert.equal(status.state, 'error');
    assert.match(status.message, expected);
  } finally {
    client.stop();
    assert.equal(path.dirname(path.resolve(fixture)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(fixture).startsWith('manhwa-service-test-'));
    await rm(fixture, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

test('invalid engine output fails instead of marking the engine ready', async () => {
  await fakeService("print('not-json', flush=True)\nimport time\ntime.sleep(5)", /JSON/);
});

test('an unknown response ID fails the connection', async () => {
  await fakeService("import json, sys, time\njson.loads(sys.stdin.readline())\nprint(json.dumps({'version':1,'id':'unknown','ok':False,'error':{'code':'BAD','message':'Bad'}}), flush=True)\ntime.sleep(5)", /unknown request ID/);
});

test('an unresponsive engine times out', async () => {
  await fakeService('import time\ntime.sleep(5)', /did not respond in time/, 200);
});

test('a service that exits during startup does not hang', async () => {
  await fakeService('raise SystemExit(7)', /exit 7/);
});

test('oversized engine output is rejected', async () => {
  await fakeService("print('x' * 70000, flush=True)\nimport time\ntime.sleep(5)", /oversized/);
});
