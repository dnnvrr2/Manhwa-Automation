import type { BrowserWindow } from 'electron';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

// Explicit check mode, using disposable projects only.
export async function runInspectorCheck(window: BrowserWindow, directory: string) {
  window.setContentSize(1440, 900);
  const details = await window.webContents.executeJavaScript(`(${(async function () {
    const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
    async function wait(test: () => boolean, message: string) {
      const until = Date.now() + 25000;
      while (!test()) { if (Date.now() > until) throw new Error(message + ': ' + document.body.innerText); await sleep(50); }
    }
    function click(selector: string) { const element = document.querySelector<HTMLButtonElement>(selector); if (!element) throw new Error('Missing ' + selector); element.click(); }
    function input(selector: string, value: string) {
      const element = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
      if (!element || element.disabled) throw new Error('Input unavailable: ' + selector);
      const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(element, value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await wait(() => document.querySelector('[data-service-state]')?.getAttribute('data-service-state') === 'ready', 'Engine startup');
    click('[data-open-project]');
    await wait(() => document.querySelector('[data-playback-state]')?.getAttribute('data-playback-state') === 'ready', 'Narration preparation');
    if (document.querySelector('[data-toggle-story],[data-open-audio-editor],[data-apply-script],[data-apply-audio-settings],[data-caption-apply],[data-video-apply]')) throw new Error('Old apply buttons or page controls remain');
    const tracks = ['.timeline-image-track', '.timeline-project-audio-lane', '.timeline-music-lane'].map(selector => document.querySelector(selector)!.getBoundingClientRect().top);
    if (!(tracks[0] < tracks[1] && tracks[1] < tracks[2])) throw new Error('Incorrect track ordering');
    const timelineButtons = Array.from(document.querySelectorAll('.timeline-heading button'));
    if (timelineButtons.some(button => !button.querySelector('svg') || !button.getAttribute('aria-label'))) throw new Error('Timeline buttons need accessible icons');
    click('[data-timeline-project-audio]');
    await wait(() => !!document.querySelector('[data-script-editor]')?.getClientRects().length, 'Audio inspector');
    const editor = document.querySelector<HTMLTextAreaElement>('[data-script-editor]')!;
    await wait(() => !editor.disabled && !!editor.value, 'Script read');
    input('[data-script-editor]', 'Opening scene!\nFirst turn\nThe reveal\nNext move\nFinal moment');
    await wait(() => document.querySelector('[data-script-draft]')?.textContent?.includes('Script synced') === true && document.querySelector('[data-script-counts]')?.textContent?.includes('5 paragraphs') === true, 'Automatic script sync');
    await wait(() => !document.querySelector('.draft-banner'), 'Script draft must clear after syncing');
    await wait(() => document.querySelector('[data-playback-state]')?.getAttribute('data-playback-state') === 'ready', 'Updated audio');
    const captionTab = Array.from(document.querySelectorAll<HTMLButtonElement>('.inspector-tabs button')).find(button => button.textContent === 'Captions')!;
    captionTab.click();
    await wait(() => !!document.querySelector('[data-caption-editor]')?.getClientRects().length && !document.querySelector<HTMLInputElement>('[data-caption-field="font_size"]')?.disabled, 'Caption inspector');
    const defaults = ['font_size', 'vertical_position', 'grouping'].map(key => (document.querySelector(`[data-caption-field="${key}"]`) as HTMLInputElement).value);
    if (defaults.join(',') !== '96,960,2') throw new Error('Wrong caption defaults: ' + defaults);
    input('[data-caption-field="font_size"]', '100');
    await wait(() => document.querySelector('[data-caption-editor] .count')?.textContent === 'Saved style' && document.querySelector('[data-live-caption] text')?.getAttribute('font-size') === '100', 'Automatic caption sync');
    await wait(() => !document.querySelector('.draft-banner'), 'Caption draft must clear after syncing');
    Array.from(document.querySelectorAll<HTMLButtonElement>('.inspector-tabs button')).find(button => button.textContent === 'Audio')!.click();
    await wait(() => !document.querySelector<HTMLInputElement>('[data-audio-pitch]')?.disabled, 'Audio settings read');
    input('[data-audio-pitch]', '1');
    await wait(() => document.querySelector('.playback-heading span')?.textContent?.includes('+1 semitones') === true && !document.querySelector('.draft-banner'), 'Automatic audio settings sync');
    await wait(() => document.querySelector('[data-playback-state]')?.getAttribute('data-playback-state') === 'ready', 'Playback after caption edit');
    const audio = document.querySelector<HTMLAudioElement>('[data-narration-audio]')!;
    input('.timeline-position', '.5');
    await wait(() => Math.abs(audio.currentTime - .5) < .1, 'Timeline seek must seek narration');
    click('.timeline-heading button');
    await wait(() => !audio.paused && audio.currentTime > .65, 'Timeline must play project audio');
    click('.timeline-heading button');
    await wait(() => audio.paused, 'Timeline pause');
    await wait(() => Math.abs(Number(document.querySelector('[data-preview-clock]')?.getAttribute('data-preview-clock')) - audio.currentTime) < .15, 'Preview/audio clock sync');
    const clock = Number(document.querySelector('[data-preview-clock]')?.getAttribute('data-preview-clock')); 
    if (Math.abs(clock - audio.currentTime) > .15) throw new Error('Preview and narration clocks differ');
    captionTab.click();
    await sleep(150);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { tracks, defaults, timelineIcons: true, scriptAutoSync: true, captionAutoSync: true, audioAutoSync: true, narrationPreview: true, synchronizedClock: clock };
  }).toString()})()`);
  writeFileSync(path.join(directory, 'frontend-inspector-check.png'), (await window.webContents.capturePage()).toPNG());
  if (process.env.MANHWA_CHECK_EMPTY_AUDIO === '1') {
    await window.webContents.executeJavaScript(`(${(async function () {
      const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
      async function wait(test: () => boolean, message: string) {
        const until = Date.now() + 25000;
        while (!test()) { if (Date.now() > until) throw new Error(message + ': ' + document.body.innerText); await sleep(50); }
      }
      function click(selector: string) {
        const element = document.querySelector<HTMLButtonElement>(selector);
        if (!element || element.disabled) throw new Error('Unavailable ' + selector);
        element.click();
      }
      click('[data-open-project]');
      await wait(() => document.body.innerText.includes('Empty project audio check'), 'Empty audio project');
      await wait(() => !document.querySelector<HTMLButtonElement>('[data-project-save]')?.disabled, 'Project idle');
      const revision = document.querySelector('[data-project-revision]')?.getAttribute('data-project-revision');
      click('[data-timeline-project-audio]');
      await sleep(500);
      if (document.querySelector('[data-project-revision]')?.getAttribute('data-project-revision') !== revision || document.querySelector('[data-transcription-state]')) throw new Error('Picker cancellation changed the project or started transcription');
      click('[data-timeline-project-audio]');
      await wait(() => ['preparing', 'transcribing'].includes(document.querySelector('[data-transcription-state]')?.getAttribute('data-transcription-state') ?? ''), 'Automatic transcription start');
      await wait(() => document.querySelector('[data-script-counts]')?.textContent?.includes('2 recognized words') === true, 'Automatic transcription apply');
      await wait(() => !document.querySelector('[data-transcription-state]'), 'Applied job cleared');
      const importedRevision = document.querySelector('[data-project-revision]')?.getAttribute('data-project-revision');
      click('[data-timeline-project-audio]');
      await sleep(500);
      if (document.querySelector('[data-project-revision]')?.getAttribute('data-project-revision') !== importedRevision || document.querySelector('[data-transcription-state]')) throw new Error('Existing audio click reimported or retranscribed');
    }).toString()})()`);
    Object.assign(details, { emptyAudioPicker: true, pickerCancellation: true, automaticTranscription: true, existingAudioSettings: true });
  }
  return details;
}
