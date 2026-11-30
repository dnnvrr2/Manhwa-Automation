import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isEffectFrameRequest, isEngineEffectFrame, isEffectFrame, parseEngineResponse } from '../contracts';
import { MediaRegistry } from '../media-registry';

test('effect preview validates request identity, times, size, and media-only responses', () => {
  const request = { requestId: 'frame', seconds: 1, size: 180, action: 'render' };
  assert.ok(isEffectFrameRequest(request));
  for (const change of [{ seconds: NaN }, { seconds: -1 }, { size: 1080 }, { size: '180' }, { requestId: '' }, { action: 'path' }, { path: '/private' }])
    assert.equal(isEffectFrameRequest({ ...request, ...change }), false);
  const result = { kind: 'effect-frame', projectId: 'project', revision: 1, requestId: 'frame', seconds: 1, sampleTime: 1,
    size: 180, width: 180, height: 180, panel: 0, elapsed: .04, state: 'ready', message: '', framePath: 'C:/cache/frame.png' };
  assert.ok(isEngineEffectFrame(result));
  assert.ok(parseEngineResponse(JSON.stringify({ version: 1, id: 'response', ok: true, result })));
  assert.equal(isEngineEffectFrame({ ...result, framePath: '' }), false);
  assert.equal(isEffectFrame({ ...result, mediaUrl: 'data:image/png;base64,arbitrary' }), false);
  assert.equal(isEffectFrame({ ...result, mediaUrl: 'file:///private.png' }), false);
  assert.ok(isEffectFrame({ ...result, mediaUrl: 'manhwa-media://project/00000000-0000-0000-0000-000000000000/preview' }));
});

test('effect frame grants are bounded and revoked on project switches', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'manhwa-effect-media-'));
  try {
    const registry = new MediaRegistry(); registry.clear('first'); const urls: string[] = [];
    for (let i = 0; i < 8; i++) {
      const file = path.join(folder, `${i}.png`); await writeFile(file, 'test');
      urls.push((await registry.grantFrame('first', file))!);
    }
    assert.equal(await registry.resolve(urls[0]), null);
    assert.ok(await registry.resolve(urls[7]));
    assert.equal(await registry.grantFrame('other', path.join(folder, '7.png')), null);
    registry.clear('second'); assert.equal(await registry.resolve(urls[7]), null);
  } finally { await rm(folder, { recursive: true, force: true }); }
});
