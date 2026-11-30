import assert from 'node:assert/strict';
import { test } from 'node:test';
import { motionFrame, previewCaptionAtTime, previewPanelAtTime } from '../preview-timing';

test('chapter preview uses frame time, stops at the end, and resets on a different panel', () => {
  const timings: [number, number, number][] = [[0, 0, 2], [1, 2, 3]];
  assert.equal(previewPanelAtTime(timings, 0), 0);
  assert.equal(previewPanelAtTime(timings, 2), 1);
  assert.equal(previewPanelAtTime(timings, 3), 1);
  assert.equal(previewPanelAtTime(timings, NaN), null);
  assert.equal(motionFrame('zoom_in', 'top', 0, 0, 2, 30).zoom, 1);
  assert.equal(motionFrame('zoom_in', 'top', 99, 0, 2, 30).zoom, 1.08);
  assert.equal(motionFrame('zoom_in', 'top', 99, 0, 2, 30).y, 0);
  assert.equal(motionFrame('zoom_in', 'center', 2, 2, 3, 30).progress, 0);
  assert.equal(motionFrame('slide_left', 'center', 0, 0, 2, 30).x.toFixed(2), '-0.15');
  assert.ok(Math.abs(motionFrame('slide_left', 'center', 2, 0, 2, 30).x) < 1e-12);
  assert.equal(motionFrame('slide_down', 'center', 2, 0, 2, 30).y.toFixed(2), '-0.15');
});

test('captions follow saved timing offsets and leave pauses empty', () => {
  const captions = [{ start: 1, end: 2, words: [{ text: 'Hello', start: 1, end: 2 }] }, { start: 3, end: 3, words: [] }];
  assert.equal(previewCaptionAtTime(captions, 1.1, .2), undefined);
  assert.equal(previewCaptionAtTime(captions, 1.3, .2), captions[0]);
  assert.equal(previewCaptionAtTime(captions, 2.3, .2), undefined);
  assert.equal(previewCaptionAtTime(captions, 3, 0), undefined);
});
