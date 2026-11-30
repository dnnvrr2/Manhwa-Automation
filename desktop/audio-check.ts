import type { BrowserWindow, NativeImage } from 'electron';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export async function runAudioCheck(window: BrowserWindow, fixture: string, reports: string): Promise<Record<string, unknown>> {
  fixture = path.resolve(fixture);
  if (!path.basename(fixture).startsWith('audio-check-fixtures-') || path.basename(path.dirname(fixture)) !== 'build') throw new Error('Invalid audio fixture.');
  const originals = ['voice.wav', 'music.wav', '0.png', '1.png'].map(name => readFileSync(path.join(fixture, name)));
  const run = async <T>(callback: (...args: any[]) => T, ...args: unknown[]): Promise<Awaited<T>> => {
    const result = await window.webContents.executeJavaScript(`(async () => { try { return { ok: true, value: await (${callback.toString()})(...${JSON.stringify(args)}) }; } catch (error) { return { ok: false, error: String(error) }; } })()`);
    if (!result.ok) throw new Error(result.error); return result.value;
  };
  const expect = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
  const pause = () => run(() => new Promise(resolve => setTimeout(resolve, 100)));
  const wait = async (condition: () => boolean, message: string) => {
    const until = Date.now() + 15000;
    while (!await run(condition)) { if (Date.now() > until) throw new Error(message + ': ' + await run(() => document.body.innerText)); await pause(); }
  };
  const click = (selector: string) => run((s: string) => {
    const element = document.querySelector<HTMLButtonElement>(s); if (!element || element.disabled) throw new Error('Missing/disabled ' + s); element.click();
  }, selector);
  const revision = () => run(() => Number(document.querySelector('[data-project-revision]')!.getAttribute('data-project-revision')));
  const idle = () => !(document.querySelector('[data-project-save]') as HTMLButtonElement)?.disabled;
  const audioReady = () => document.querySelector('[data-playback-state]')?.getAttribute('data-playback-state') === 'ready' && (document.querySelector('.waveform-path')?.getAttribute('d')?.length ?? 0) > 0;
  const edit = async (selector: string) => {
    const before = await revision(); await click(selector);
    const until = Date.now() + 15000;
    while (await revision() === before || !await run(idle)) { if (Date.now() > until) throw new Error('Edit incomplete ' + selector); await pause(); }
    await pause();
  };
  const input = async (selector: string, value: string) => {
    await run((s: string, v: string) => { const element = document.querySelector(s) as HTMLInputElement;
      if (!element || element.disabled) throw new Error('Missing input ' + s);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, v); element.dispatchEvent(new Event('input', { bubbles: true }));
    }, selector, value); await pause();
  };
  const nativeClick = async (selector: string, modifiers: Electron.MouseInputEvent['modifiers'] = []) => {
    await run((s: string) => document.querySelector(s)!.scrollIntoView({ block: 'center' }), selector); await pause();
    const point = await run((s: string) => { const rect = document.querySelector(s)!.getBoundingClientRect(); return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) }; }, selector);
    window.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point, modifiers });
    window.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...point, modifiers }); await pause();
  };
  const key = async (keyCode: string, modifiers: Electron.KeyboardInputEvent['modifiers'] = []) => {
    window.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); window.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await pause();
  };
  const screenshot = async (name: string) => {
    const frame = await new Promise<NativeImage>((resolve, reject) => {
      const timer = setTimeout(() => { window.webContents.removeListener('paint', painted); reject(new Error('Audio screenshot timed out')); }, 5000);
      const painted = (_event: Electron.Event, _dirty: Electron.Rectangle, image: NativeImage) => { clearTimeout(timer); resolve(image); };
      window.webContents.once('paint', painted); window.webContents.invalidate();
    });
    writeFileSync(path.join(reports, name), frame.toPNG());
  };
  const data = () => JSON.parse(readFileSync(path.join(fixture, 'project.json'), 'utf8'));
  window.setContentSize(1280, 800); window.webContents.focus();
  await wait(() => document.querySelector('[data-service-state]')?.getAttribute('data-service-state') === 'ready', 'Engine not ready');
  await click('[data-open-project]'); await wait(() => document.querySelector('h1')?.textContent === 'Audio workflow check', 'Project did not open');
  await click('[data-open-audio-editor]'); await wait(() => document.querySelector('[data-audio-word-count]')?.textContent === '4 words', 'Transcript did not load'); await wait(audioReady, 'Audio/waveform not ready');
  const oldUrl = await run(() => (document.querySelector('[data-narration-audio]') as HTMLAudioElement).src);
  await nativeClick('[data-audio-word="1"]'); await nativeClick('[data-audio-word="2"]', ['shift']);
  expect(await run(() => document.querySelector('[data-word-selection]')?.textContent?.includes('2 selected')), 'Shift range selection failed');
  await edit('[data-cut-words]'); await wait(audioReady, 'Cut audio not ready');
  expect(data().script_text === 'one\nfour' && JSON.stringify(data().audio_cuts) === '[[1,3]]', 'Cut text/original ranges incorrect');
  expect(data().source_words[1].start === 3 && data().words[1].start === 1 && data().panels[1].end_time === 2 && data().captions.at(-1).end === 2, 'Cut clocks disagree');
  expect(await run(async (url: string) => (await fetch(url)).status, oldUrl) === 403, 'Old audio URL was not revoked');
  const samples = await run(async () => {
    const audio = document.querySelector('[data-narration-audio]') as HTMLAudioElement;
    const context = new OfflineAudioContext(2, 1, 16000);
    const decoded = await context.decodeAudioData(await (await fetch(audio.src)).arrayBuffer());
    const channel = decoded.getChannelData(0); return { duration: decoded.duration, ratio: channel[24000] / channel[8000] };
  });
  expect(Math.abs(samples.duration - 2) < .01 && Math.abs(samples.ratio - 4) < .05, 'Processed WAV still contains cut samples');
  await edit('[data-project-undo]'); expect(data().source_words.length === 4, 'Cut undo failed');
  await edit('[data-project-redo]'); expect(data().source_words.length === 2, 'Cut redo failed'); await wait(audioReady, 'Redo audio not ready');
  await input('[data-audio-speed]', '2'); await input('[data-audio-pitch]', '3');
  await wait(() => !!document.querySelector('[data-audio-draft-banner]'), 'Audio draft state missing');
  const beforeSave = await revision(); await click('[data-project-save]'); await wait(() => !!document.querySelector('[data-project-error]'), 'Draft save guard missing');
  expect(await revision() === beforeSave, 'Save discarded the audio draft');
  await edit('[data-apply-audio-settings]'); await wait(audioReady, 'Speed/pitch preview not ready');
  expect(data().voice_speed === 2 && data().voice_pitch === 3 && data().words[1].start === .5 && data().panels[1].end_time === 1 && data().captions.at(-1).end === 1, 'Speed did not rescale all clocks');
  expect(await run(() => (document.querySelector('[data-narration-audio]') as HTMLAudioElement).duration < 1.05), 'Processed speed duration wrong');
  await edit('[data-project-undo]'); await wait(audioReady, 'Settings undo audio not ready');
  await edit('[data-import-music]'); await wait(audioReady, 'Music mix not ready');
  expect(data().background_music_enabled && data().background_music_path.endsWith('music.wav'), 'Music import failed');
  expect(await run(() => Math.abs((document.querySelector('[data-narration-audio]') as HTMLAudioElement).duration - 2) < .01), 'Music loop changed narration length');
  const beforeCancel = await revision(); await click('[data-import-music]'); await wait(idle, 'Cancelled music picker stayed busy'); await pause();
  expect(await revision() === beforeCancel, 'Cancelled music picker changed state');
  await click('[data-import-music]'); await wait(() => !!document.querySelector('[data-audio-error]'), 'Invalid music error missing');
  expect(await revision() === beforeCancel, 'Invalid music committed');
  await input('[data-music-volume]', '25'); await edit('[data-apply-audio-settings]'); await wait(audioReady, 'Volume preview not ready');
  expect(data().background_music_volume === .25, 'Music volume was not saved');
  await edit('[data-remove-music]'); expect(data().background_music_enabled === false && data().background_music_path === '', 'No music choice failed');
  await edit('[data-project-undo]'); await wait(audioReady, 'Music undo not ready'); expect(data().background_music_enabled === true, 'Music undo failed');
  await input('[data-timeline-zoom]', '4');
  await run(() => { const element = document.querySelector('[data-timeline-scroll]') as HTMLElement; element.scrollLeft = element.scrollWidth * .6; element.scrollIntoView({ block: 'center' }); }); await pause();
  expect(await run(() => (document.querySelector('[data-timeline-scroll]') as HTMLElement).scrollWidth > (document.querySelector('[data-timeline-scroll]') as HTMLElement).clientWidth * 3.9), 'Timeline zoom did not expand scrollable time');
  const point = await run(() => { const svg = document.querySelector('[data-audio-timeline]')!.getBoundingClientRect(); return { x: Math.round(svg.x + svg.width * .75), y: Math.round(svg.y + 58) }; });
  window.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point });
  window.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...point });
  await wait(() => Math.abs((document.querySelector('[data-narration-audio]') as HTMLAudioElement).currentTime - 1.5) < .03, 'Timeline pointer seek failed');
  await wait(() => document.querySelector('[data-audio-panel-cue]')?.textContent === 'Panel 2', 'Timeline panel synchronization failed');
  await wait(() => document.querySelector('[data-audio-word="1"]')?.getAttribute('data-active-word') === 'true', 'Active transcript word did not follow seek');
  await click('[data-audio-play]'); await wait(() => !(document.querySelector('[data-narration-audio]') as HTMLAudioElement).paused, 'Audio play failed');
  await click('[data-audio-play]'); await wait(() => (document.querySelector('[data-narration-audio]') as HTMLAudioElement).paused, 'Audio pause failed');
  await edit('[data-project-save-as]');
  const saved = JSON.parse(readFileSync(path.join(fixture, 'nested/saved.json'), 'utf8'));
  expect(saved.future.keep && saved.background_music_volume === .25 && saved.source_words[1].start === 3 && saved.words[1].start === 1, 'Save as lost audio metadata');
  await click('[data-reload-project]'); await wait(idle, 'Reload stayed busy'); await click('[data-open-audio-editor]'); await wait(audioReady, 'Reopened audio failed');
  await wait(() => document.querySelector('[data-audio-word-count]')?.textContent === '2 words', 'Reopened cuts missing');
  mkdirSync(reports, { recursive: true });
  await run(() => document.querySelector('[data-audio-editor]')!.scrollIntoView({ block: 'start' })); await pause(); await screenshot('frontend-audio-wide.png');
  window.setContentSize(640, 480); await pause();
  expect(await run(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Compact audio editor overflowed');
  window.webContents.setZoomFactor(2); await pause();
  expect(await run(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Audio editor overflowed at 200%');
  window.webContents.setZoomFactor(1); await pause(); await run(() => document.querySelector('[data-audio-editor]')!.scrollIntoView({ block: 'start' })); await pause(); await screenshot('frontend-audio-compact.png');
  window.setContentSize(1280, 800); await click('[data-open-project]'); await wait(() => document.querySelector('h1')?.textContent === 'Long audio workflow', 'Long project not open');
  await click('[data-open-audio-editor]'); await wait(() => document.querySelector('[data-audio-word-count]')?.textContent === '210 words', 'Long transcript not loaded'); await wait(audioReady, 'Long audio not ready');
  await click('[data-words-next]'); await wait(() => !!document.querySelector('[data-audio-word="100"]'), 'Second word page missing');
  await click('[data-words-next]'); await wait(() => !!document.querySelector('[data-audio-word="205"]'), 'Distant word page missing');
  await nativeClick('[data-audio-word="205"]'); await key('Left', ['shift']);
  expect(await run(() => document.querySelector('[data-word-selection]')?.textContent?.includes('2 selected')), 'Keyboard word range failed');
  await key('Delete'); await wait(() => document.querySelector('[data-audio-word-count]')?.textContent === '208 words', 'Keyboard cut failed');
  await edit('[data-project-undo]'); await wait(() => document.querySelector('[data-audio-word-count]')?.textContent === '210 words', 'Keyboard cut undo failed');
  await wait(audioReady, 'Undo audio not ready');
  await click('[data-words-previous]'); await wait(() => !!document.querySelector('[data-audio-word="104"]'), 'Previous distant page failed');
  await click('[data-words-previous]'); await wait(() => !!document.querySelector('[data-audio-word="4"]'), 'Previous word page failed');
  await input('[data-timeline-seek]', '3.95');
  await wait(() => document.querySelector('[data-audio-word="207"]')?.getAttribute('data-active-word') === 'true', 'Follow playhead did not locate distant words');
  expect(['voice.wav', 'music.wav', '0.png', '1.png'].every((name, i) => readFileSync(path.join(fixture, name)).equals(originals[i])), 'Source media changed');
  return { nativePointerRange: true, keyboardWordRangeAndCut: true, originalCutCoordinates: true, processedSamples: samples,
    captionsWordsPanelsAgree: true, undoRedo: true, audioDraftProtection: true, speedPitch: true, musicImportCancelInvalid: true,
    musicLoopVolumeRemoveUndo: true, timelineZoomScrollPointerSeek: true, synchronizedPanelAndWord: true, playPause: true,
    saveAsReopen: true, distantTranscriptPagingAndFollow: true, compactAnd200Percent: true, sourceBytesUnchanged: true };
}
