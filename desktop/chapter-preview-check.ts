import type { BrowserWindow } from 'electron';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DesktopAPI } from './contracts';

// Explicit launch-check flag only; reads the chapter and changes playback position.
export async function runChapterPreviewCheck(window: BrowserWindow, directory: string) {
  const details = await window.webContents.executeJavaScript(`(${(async function () {
    const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
    async function wait(predicate: () => boolean) {
      const until = Date.now() + 30000;
      while (!predicate()) { if (Date.now() > until) throw new Error('Chapter playback did not become ready'); await sleep(50); }
    }
    await wait(() => document.querySelector('[data-chapter-preview]')?.getAttribute('data-chapter-preview') === 'ready' && document.querySelector('[data-playback-state]')?.getAttribute('data-playback-state') === 'ready');
    const projectId = document.querySelector('[data-project-id]')!.getAttribute('data-project-id')!;
    const page = await (window as unknown as { manhwa: DesktopAPI }).manhwa.getPreviewPage(projectId, 0, 0, 0);
    const caption = page.captions.find(c => c.words.some(w => w.end > w.start));
    if (!caption) throw new Error('The copied chapter has no timed caption');
    const word = caption.words.find(w => w.end > w.start)!;
    const seconds = Math.max(0, (word.start + word.end) / 2 + page.settings.timing_offset);
    const audio = document.querySelector('[data-narration-audio]') as HTMLAudioElement;
    audio.currentTime = seconds;
    await wait(() => Math.abs(Number(document.querySelector('[data-preview-clock]')?.getAttribute('data-preview-clock')) - seconds) < .02);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const preview = document.querySelector('[data-preview-panel]') as HTMLElement;
    const captionElement = document.querySelector('[data-live-caption]');
    if (!captionElement || !captionElement.querySelector('[data-caption-highlight="true"]')) throw new Error('Live chapter captions/highlighting are missing');
    const progress = preview.dataset.previewProgress;
    await sleep(250);
    if (preview.dataset.previewProgress !== progress || preview.getAnimations({ subtree: true }).length) throw new Error('Paused chapter motion moved or looped');
    return { seconds, panel: Number(preview.dataset.previewPanel), progress: Number(progress), caption: captionElement.getAttribute('aria-label'),
      highlightedWords: Array.from(captionElement.querySelectorAll('[data-caption-highlight="true"]')).map(w => w.textContent), fullDuration: page.duration, frameHeld: true };
  }).toString()})()`);
  writeFileSync(path.join(directory, 'frontend-live-chapter.png'), (await window.webContents.capturePage()).toPNG());
  return details;
}
