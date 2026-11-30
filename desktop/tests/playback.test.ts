import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byteRange } from '../byte-range';
import { panelAtTime } from '../playback-timing';
import { isPlaybackJob, isPlaybackSource, isTimelinePage, isPlaybackResult } from '../contracts';

test('audio ranges handle seek, suffix, clamping and reject invalid requests', () => {
  assert.deepEqual(byteRange('bytes=44-99', 1000), { start: 44, end: 99, partial: true });
  assert.deepEqual(byteRange('bytes=900-', 1000), { start: 900, end: 999, partial: true });
  assert.deepEqual(byteRange('bytes=-100', 1000), { start: 900, end: 999, partial: true });
  assert.deepEqual(byteRange('bytes=900-2000', 1000), { start: 900, end: 999, partial: true });
  for (const value of ['bytes=1000-', 'bytes=100-20', 'bytes=-0', 'bytes=0-1,4-8', 'items=0-1', 'bytes=-', 'bytes=999999999999999999999-']) assert.equal(byteRange(value, 1000), null);
});

test('panel selection uses saved processed times with boundary, gap and overlap handling', () => {
  const timings: [number, number, number][] = [[0, .1, .5], [1, .5, 1], [2, .7, 2], [3, 3, 3]];
  assert.equal(panelAtTime(timings, 0), null);
  assert.equal(panelAtTime(timings, .1), 0);
  assert.equal(panelAtTime(timings, .5), 1);
  assert.equal(panelAtTime(timings, .8), 1);
  assert.equal(panelAtTime(timings, 1), 2);
  assert.equal(panelAtTime(timings, 2), null);
  assert.equal(panelAtTime(timings, 3), null);
  assert.equal(panelAtTime(timings, NaN), null);
  assert.equal(panelAtTime([[0, 0, 2.4000000000000004], [1, 2.4000000000000004, 4]], 2.4), 1);
});

test('playback boundaries reject stale shapes, malformed timing, unsafe media URLs and nonfinite settings', () => {
  const job = { kind: 'playback-job', projectId: 'project', revision: 0, jobId: 'job', state: 'ready', message: '', audioPath: 'audio.wav', duration: 4, speed: 1.5, pitch: 12, cutCount: 1 };
  assert.equal(isPlaybackJob(job), true);
  assert.equal(isPlaybackJob({ ...job, speed: NaN }), false);
  assert.equal(isPlaybackJob({ ...job, state: 'ready', audioPath: '' }), false);
  assert.equal(isTimelinePage({ kind: 'timeline-page', projectId: 'project', offset: 0, total: 1, timings: [[1, 0, 1]] }), false);
  const source = { ...job, mediaUrl: 'manhwa-media://project/11111111-1111-1111-1111-111111111111/audio', timings: [[0, 0, 1]] };
  assert.equal(isPlaybackSource(source), true);
  assert.equal(isPlaybackSource({ ...source, mediaUrl: 'file:///private.wav' }), false);
  assert.equal(isPlaybackResult({ kind: 'ready', source }), true);
  assert.equal(isPlaybackResult({ kind: 'error', message: 'Restore narration and reload.' }), true);
  assert.equal(isPlaybackResult({ kind: 'error', message: null }), false);
});
