import type { BrowserWindow, NativeImage } from 'electron';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DesktopAPI } from './contracts';

export async function runStoryCheck(window: BrowserWindow, fixture: string, reports: string): Promise<Record<string, unknown>> {
  fixture = path.resolve(fixture);
  if (!path.basename(fixture).startsWith('story-check-fixtures-') || path.basename(path.dirname(fixture)) !== 'build') throw new Error('Invalid story fixture.');
  const original = readFileSync(path.join(fixture, 'voice.wav'));
  const run = async <T>(callback: (...args: any[]) => T, ...args: unknown[]): Promise<Awaited<T>> => {
    const result = await window.webContents.executeJavaScript(`(async () => { try { return { ok: true, value: await (${callback.toString()})(...${JSON.stringify(args)}) }; } catch (error) { return { ok: false, error: String(error) }; } })()`);
    if (!result.ok) throw new Error(result.error); return result.value;
  };
  const expect = (value: unknown, message: string) => { if (!value) throw new Error(message); };
  const pause = () => run(() => new Promise(resolve => setTimeout(resolve, 100)));
  const wait = async (condition: () => boolean, message: string) => {
    const until = Date.now() + 15000;
    while (!await run(condition)) { if (Date.now() > until) throw new Error(message + ': ' + await run(() => document.body.innerText)); await pause(); }
  };
  const click = (selector: string) => run((s: string) => { const element = document.querySelector<HTMLButtonElement>(s); if (!element || element.disabled) throw new Error('Missing/disabled ' + s); element.click(); }, selector);
  const revision = () => run(() => Number(document.querySelector('[data-project-revision]')!.getAttribute('data-project-revision')));
  const idle = () => !(document.querySelector('[data-project-save]') as HTMLButtonElement)?.disabled;
  const edit = async (selector: string) => {
    const old = await revision(); await click(selector);
    const until = Date.now() + 15000;
    while (await revision() === old || !await run(idle)) { if (Date.now() > until) throw new Error('Edit incomplete ' + selector); await pause(); }
    await pause();
  };
  const data = () => JSON.parse(readFileSync(path.join(fixture, 'project.json'), 'utf8'));
  const screenshot = async (name: string) => {
    await run(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const frame = await new Promise<NativeImage>((resolve, reject) => {
      const timer = setTimeout(() => { window.webContents.removeListener('paint', painted); reject(new Error('Script screenshot frame timed out')); }, 5000);
      const painted = (_event: Electron.Event, _dirty: Electron.Rectangle, image: NativeImage) => { clearTimeout(timer); resolve(image); };
      window.webContents.once('paint', painted); window.webContents.invalidate();
    });
    writeFileSync(path.join(reports, name), frame.toPNG());
  };
  window.setContentSize(1280, 800); window.webContents.focus();
  await wait(() => document.querySelector('[data-service-state]')?.getAttribute('data-service-state') === 'ready', 'Engine not ready');
  await click('[data-open-project]'); await wait(() => document.querySelector('h1')?.textContent === 'Script workflow check', 'Project not open');
  await click('#stage-voice'); await wait(() => document.querySelector('[data-mismatch-count]')?.textContent === '1 differences', 'Mismatch not loaded');
  await wait(() => !(document.querySelector('[data-play-passage]') as HTMLButtonElement)?.disabled, 'Playback not ready');
  await run(() => document.getElementById('review-heading')?.scrollIntoView({ block: 'center' })); await pause();
  mkdirSync(reports, { recursive: true });
  await screenshot('frontend-story-review.png');
  await click('[data-play-passage]');
  await wait(() => !(document.querySelector('[data-narration-audio]') as HTMLAudioElement).paused, 'Passage did not start');
  await wait(() => (document.querySelector('[data-narration-audio]') as HTMLAudioElement).paused, 'Passage did not stop');
  expect(await run(() => Math.abs((document.querySelector('[data-narration-audio]') as HTMLAudioElement).currentTime - 2.2) < .12), 'Passage stop time incorrect');
  await click('[data-jump-panel]'); await wait(() => !document.getElementById('view-edit')!.hidden && document.querySelector('[data-selection-label]')?.textContent === 'Panel 2 of 2', 'Mismatch jump failed');
  await click('#stage-voice');
  await wait(() => !(document.querySelector('[data-script-editor]') as HTMLTextAreaElement)?.disabled, 'Script editor not ready');
  await pause();
  await run(() => { const input = document.querySelector('[data-script-editor]') as HTMLTextAreaElement; input.focus(); input.select(); });
  await window.webContents.insertText('Hero\nwalked');
  await wait(() => !!document.querySelector('.draft-banner'), 'Draft state missing');
  const old = await revision(); await click('[data-project-save]');
  await wait(() => !!document.querySelector('[data-project-error]'), 'Draft save warning missing');
  expect(await revision() === old, 'Save lost unapplied draft');
  await edit('[data-apply-script]');
  expect(data().script_text === 'Hero\nwalked' && data().source_words[1].text === 'walked', 'Applied script/source wrong');
  await wait(() => !!document.querySelector('[data-review-match]'), 'Matching review missing');
  await edit('[data-project-undo]'); await wait(() => document.querySelector('[data-mismatch-count]')?.textContent === '1 differences', 'Script undo mismatch wrong');
  await edit('[data-project-redo]');
  await click('[data-import-script]'); await wait(idle, 'Text import stayed busy'); await pause();
  expect(data().script_text === 'Hero\nwalked', 'UTF-16 text import failed');
  const beforeCancel = await revision(); await click('[data-import-script]'); await wait(idle, 'Picker cancel stayed busy'); await pause();
  expect(await revision() === beforeCancel, 'Cancelled picker changed state');
  await click('[data-import-script]'); await wait(() => !!document.querySelector('[data-script-error]'), 'Invalid script error missing');
  expect(await revision() === beforeCancel, 'Invalid script changed state');
  await click('[data-start-transcription]'); await wait(() => ['preparing', 'transcribing'].includes(document.querySelector('[data-transcription-state]')?.getAttribute('data-transcription-state') ?? ''), 'Job did not start');
  await click('[data-cancel-transcription]'); await wait(() => document.querySelector('[data-transcription-state]')?.getAttribute('data-transcription-state') === 'cancelled', 'Cancel did not complete');
  expect(await revision() === beforeCancel && data().source_words[1].text === 'walked', 'Cancel changed transcript');
  await click('[data-start-transcription]'); await wait(() => !!document.querySelector('[data-cancel-transcription]'), 'Retry did not start');
  await run(async () => { const id = document.querySelector('[data-project-id]')!.getAttribute('data-project-id')!;
    const rev = Number(document.querySelector('[data-project-revision]')!.getAttribute('data-project-revision'));
    await (globalThis as unknown as { manhwa: DesktopAPI }).manhwa.renameProject(id, rev, 'Script workflow checked'); });
  await wait(() => !document.querySelector('[data-transcription-state]'), 'Obsolete transcription remained visible');
  expect(data().source_words[1].text === 'walked', 'Obsolete job changed recognition');
  await click('[data-start-transcription]'); await wait(() => document.querySelector('[data-transcription-state]')?.getAttribute('data-transcription-state') === 'ready', 'Job did not finish');
  expect(data().source_words[0].start === .2, 'Job applied before explicit action');
  await edit('[data-apply-transcription]');
  expect(data().source_words[0].start === .3 && data().words[1].end === 2.1 && data().panels[1].end_time === 2.1, 'Transcription alignment wrong');
  await edit('[data-project-undo]'); expect(data().source_words[0].start === .2, 'Transcription undo failed');
  await edit('[data-project-redo]'); expect(data().source_words[0].start === .3, 'Transcription redo failed');
  await edit('[data-import-narration]'); expect(data().words.length === 0 && data().audio_cuts.length === 0 && data().panels[1].end_time === 0, 'Narration replacement did not clear alignment');
  await edit('[data-project-undo]'); expect(data().source_words[0].start === .3, 'Narration undo failed');
  await edit('[data-project-save-as]');
  const saved = JSON.parse(readFileSync(path.join(fixture, 'elsewhere/saved.json'), 'utf8'));
  expect(saved.future.keep && saved.script_text === 'Hero\nwalked' && saved.source_words[0].start === .3, 'Save as lost script data');
  await click('[data-reload-project]'); await wait(idle, 'Reload stayed busy'); await click('#stage-voice');
  await wait(() => !!document.querySelector('[data-review-match]'), 'Reopened script review wrong');
  await run(() => { scrollTo(0, 0); return new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))); }); await pause();
  await screenshot('frontend-story-wide.png');
  window.setContentSize(640, 480); await pause();
  expect(await run(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Compact script workspace overflows');
  expect(await run(() => { const card = document.querySelector('.script-columns')!.getBoundingClientRect(); const first = document.querySelector('.script-columns > section')!.getBoundingClientRect(); return first.width >= card.width - 2; }), 'Compact script columns did not stack');
  window.webContents.setZoomFactor(2); await pause();
  expect(await run(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Script workspace overflows at 200%');
  window.webContents.setZoomFactor(1); await pause();
  await run(() => document.getElementById('script-heading')?.scrollIntoView({ block: 'start' })); await pause();
  await screenshot('frontend-story-compact.png');
  expect(readFileSync(path.join(fixture, 'voice.wav')).equals(original), 'Narration source changed');
  return { checks: ['bounded script editing', 'draft save guard', 'alignment and original recognition', 'passage playback and automatic stop', 'panel navigation',
    'UTF-16 import', 'picker cancellation', 'invalid import recovery', 'job cancel and retry', 'obsolete job cancellation', 'explicit job application',
    'undo/redo', 'narration replace/undo', 'Save as/reopen', '640px layout and 200% zoom', 'source preservation'], recognizer: 'deterministic CLI fixture; real Phonon checked separately' };
}
