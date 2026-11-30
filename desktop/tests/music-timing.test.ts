import assert from 'node:assert/strict';
import { test } from 'node:test';
import { musicAtTime, musicClipWindow, type TimelineMusic } from '../music-timing';

const track: TimelineMusic = { music: 'test.wav', musicEnabled: true, musicVolume: .4,
  musicSourceStart: 2, musicSourceEnd: 5, musicSourceDuration: 10,
  musicStart: 1, musicEnd: 0, musicLoop: true, musicFadeIn: 1, musicFadeOut: 1 };
test('music clip shows its saved placement/excerpt and stays within the exported chapter', () => {
  assert.deepEqual(musicClipWindow(track, 8), { start: 1, end: 8, excerpt: 3 });
  assert.equal(musicClipWindow({ ...track, musicLoop: false }, 8).end, 4);
  assert.equal(musicClipWindow({ ...track, musicEnd: 6 }, 8).end, 6);
  assert.equal(musicClipWindow({ ...track, musicEnd: 12 }, 8).end, 8);
  assert.equal(musicAtTime(track, 8, .9), null);
  assert.equal(musicAtTime(track, 8, 8), null);
  assert.equal(musicAtTime({ ...track, musicEnabled: false }, 8, 2), null);
});
test('music preview follows project time across loops, scrubs, source trims and fades', () => {
  assert.deepEqual(musicAtTime(track, 8, 1.5), { sourceTime: 2.5, volume: .2 });
  assert.equal(musicAtTime(track, 8, 4)?.sourceTime, 2);
  assert.equal(musicAtTime(track, 8, 4.5)?.sourceTime, 2.5);
  assert.equal(musicAtTime(track, 8, 7.5)?.volume, .2);
  assert.equal(musicAtTime({ ...track, musicLoop: false }, 8, 4), null);
  assert.equal(musicAtTime(track, 8, 0), null);
  assert.equal(musicAtTime(track, 8, 1)?.sourceTime, 2);
});
