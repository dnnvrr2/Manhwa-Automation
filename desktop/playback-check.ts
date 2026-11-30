import type { BrowserWindow } from 'electron';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Explicit test flag only. The chooser supplies deterministic fixtures; controls use real audio.
export async function runPlaybackCheck(window: BrowserWindow, directory: string): Promise<Record<string, unknown>> {
  const details = await window.webContents.executeJavaScript(`(${(async function () {
    const pause = (ms = 25) => new Promise(resolve => setTimeout(resolve, ms));
    const wait = async (predicate: () => boolean, message: string) => {
      const until = Date.now() + 15000;
      while (!predicate()) { if (Date.now() > until) throw new Error(message + ': ' + document.body.innerText); await pause(); }
    };
    const expect = (value: boolean, message: string) => { if (!value) throw new Error(message); };
    const open = async () => {
      (document.querySelector('[data-open-project]') as HTMLButtonElement).click();
      await pause(50);
      await wait(() => !(document.querySelector('[data-open-project]') as HTMLButtonElement).disabled, 'Project did not open');
    };
    const selected = () => Number(document.querySelector('[data-preview-panel]')?.getAttribute('data-preview-panel'));
    await wait(() => document.querySelector('[data-service-state]')?.getAttribute('data-service-state') === 'ready', 'Engine not ready');
    await open();
    await wait(() => document.querySelector('[data-playback-state]')?.getAttribute('data-playback-state') === 'ready', 'Audio not ready');
    await wait(() => document.querySelector('[data-chapter-preview]')?.getAttribute('data-chapter-preview') === 'ready', 'Chapter preview not ready');
    const preview = () => document.querySelector('[data-preview-panel]') as HTMLElement;
    const progress = () => Number(preview().dataset.previewProgress);
    const audio = document.querySelector('[data-narration-audio]') as HTMLAudioElement;
    expect(Math.abs(audio.duration - 4) < .12, 'Processed cuts/speed duration is incorrect');
    expect(document.body.innerText.includes('1.5× speed · +12 semitones · 1 saved cut'), 'Saved processing settings missing');
    const range = await fetch(audio.src, { headers: { Range: 'bytes=44-99' } });
    expect(range.status === 206 && (await range.arrayBuffer()).byteLength === 56, 'WAV byte-range streaming failed');
    const wrongRange = await fetch(audio.src, { headers: { Range: 'bytes=999999999-' } });
    expect(wrongRange.status === 416, 'Invalid range was not rejected');
    const wrongKind = await fetch(audio.src.replace('/audio', '/preview'));
    expect(wrongKind.status === 403, 'Audio token was accepted as an image token');
    const toggle = document.querySelector('[data-playback-toggle]') as HTMLButtonElement;
    toggle.click();
    await wait(() => !audio.paused && audio.currentTime > .2, 'Narration did not play');
    await wait(() => selected() === 1 && audio.currentTime >= .8, 'Playing narration did not select panel two');
    toggle.click();
    await wait(() => audio.paused, 'Pause failed');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const pausedAt = audio.currentTime;
    const pausedProgress = progress();
    const pausedScene = (document.querySelector('.preview-scene') as HTMLElement).style.cssText;
    await pause(250);
    expect(Math.abs(audio.currentTime - pausedAt) < .025, 'Playback advanced while paused');
    expect(progress() === pausedProgress && (document.querySelector('.preview-scene') as HTMLElement).style.cssText === pausedScene, 'Motion moved or looped while paused');
    (document.querySelector('[data-panel-index="3"]') as HTMLElement).click();
    await wait(() => selected() === 3 && Math.abs(audio.currentTime - 2.4) < .05, 'Panel selection did not seek');
    expect(progress() === 0, 'Changing panels did not show their starting frame');
    const slider = document.querySelector('[data-playback-seek]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(slider, '1.7'); slider.dispatchEvent(new Event('input', { bubbles: true })); slider.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(() => selected() === 2 && Math.abs(audio.currentTime - 1.7) < .05, 'Slider seeking did not synchronize panels');
    expect(progress() > 0 && progress() < .3, 'Motion did not follow the seek position');
    expect(document.querySelector('[data-live-caption]')?.getAttribute('aria-label') === 'The reveal', 'Saved chapter caption did not follow seeking');
    expect(document.querySelector('[data-live-caption] tspan')?.getAttribute('data-caption-highlight') === 'true', 'Word highlighting did not follow the audio clock');
    expect(preview().getAnimations({ subtree: true }).length === 0, 'Chapter preview still uses a looping animation');
    toggle.click();
    await wait(() => audio.ended, 'End of narration did not stop playback');
    expect(audio.paused && selected() === 4, 'Final panel or ended state is incorrect');
    await wait(() => Number(preview().dataset.previewClock) > 4.1, 'Preview did not continue through the final panel after narration ended');
    (document.querySelector('[data-playback-toggle]') as HTMLButtonElement).click();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const tailPausedAt = Number(preview().dataset.previewClock);
    await pause(150);
    expect(Number(preview().dataset.previewClock) === tailPausedAt, 'Final panel kept moving while paused');
    (document.querySelector('[data-playback-toggle]') as HTMLButtonElement).click();
    await wait(() => Math.abs(Number(preview().dataset.previewClock) - 4.8) < .001, 'Whole chapter did not stop on its last frame');
    toggle.click();
    await wait(() => !audio.paused && audio.currentTime < .6 && selected() === 0, 'Replay did not restart the audio clock');
    toggle.click();
    const oldUrl = audio.src;
    await open();
    await wait(() => document.querySelector('[data-playback-state]')?.getAttribute('data-playback-state') === 'error', 'Missing audio did not show recovery');
    expect(document.body.innerText.includes('Restore the saved audio file'), 'Missing narration recovery is unclear');
    expect(!document.body.innerText.includes('playback:prepare'), 'The recovery message exposed IPC implementation details');
    expect(audio.paused, 'Old project audio kept playing');
    expect((await fetch(oldUrl)).status === 403, 'Old narration token was not revoked');
    await open();
    await wait(() => document.querySelector('[data-playback-state]')?.getAttribute('data-playback-state') === 'error', 'No-narration state missing');
    expect(document.body.innerText.includes('no saved narration'), 'No narration guidance missing');
    await open();
    await wait(() => document.querySelector('[data-playback-state]')?.getAttribute('data-playback-state') === 'ready', 'Audio did not recover after reopening');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { processedDuration: audio.duration, byteRange: true, pauseResume: true, panelSeek: true, sliderSeek: true,
      playbackSelection: true, endedReplay: true, revokedAudio: true, missingAudio: true, noAudio: true,
      chapterMotionClock: true, pausedFrame: true, panelMotionReset: true, savedCaptions: true, wordHighlight: true, finalPanelTail: true,
      nodeExposed: typeof (window as unknown as { require?: unknown }).require !== 'undefined' };
  }).toString()})()`);
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, 'frontend-playback-check.png'), (await window.webContents.capturePage()).toPNG());
  return details;
}
