import type { BrowserWindow } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Runs only for the explicit hidden --project-check flag, never in the normal app.
export async function runProjectCheck(window: BrowserWindow, root: string, actualProject: boolean): Promise<unknown> {
  const execute = (source: string) => window.webContents.executeJavaScript(`(${source})()`);
  const first = await execute(async function () {
    const pause = () => new Promise(resolve => setTimeout(resolve, 25));
    const wait = async (predicate: () => boolean) => {
      const until = Date.now() + 10000;
      while (!predicate()) { if (Date.now() > until) throw new Error('Project UI check timed out.'); await pause(); }
    };
    const clickOpen = async () => {
      (document.querySelector('[data-open-project]') as HTMLButtonElement).click();
      await new Promise(resolve => setTimeout(resolve, 50));
      await wait(() => !(document.querySelector('[data-open-project]') as HTMLButtonElement).disabled);
    };
    const imageReady = () => {
      const image = document.querySelector('[data-panel-preview]') as HTMLImageElement | null;
      return !!image && image.complete && image.naturalWidth > 0;
    };
    const expect = (condition: boolean, message: string) => { if (!condition) throw new Error(message); };
    await wait(() => document.querySelector('[data-service-state]')?.getAttribute('data-service-state') === 'ready');
    await clickOpen();
    await wait(imageReady);
    const oldUrl = (document.querySelector('[data-panel-preview]') as HTMLImageElement).src;
    const library = document.querySelector('[data-panel-library]') as HTMLElement;
    library.focus(); library.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await wait(() => document.querySelector('[data-preview-panel]')?.getAttribute('data-preview-panel') === '2999' && imageReady());
    const virtualizedRows = document.querySelectorAll('[data-panel-index]').length;
    expect(virtualizedRows < 30, 'The library rendered all panels instead of virtualizing them.');
    expect(document.body.innerText.includes('Narration for panel 3000'), 'Selected panel details did not follow selection.');
    library.scrollTop = 1400 * 104; library.dispatchEvent(new Event('scroll', { bubbles: true }));
    await wait(() => !!document.querySelector('[data-panel-index="1400"]'));
    (document.querySelector('[data-panel-index="1400"]') as HTMLElement).click();
    await wait(() => document.querySelector('[data-preview-panel]')?.getAttribute('data-preview-panel') === '1400' && imageReady());
    await clickOpen();
    await wait(() => !!document.querySelector('[data-media-warning]') && !!document.querySelector('[data-panel-issue]'));
    expect(document.body.innerText.includes('restored.png'), 'Missing-file recovery did not show the saved path.');
    const revoked = await fetch(oldUrl).then(response => response.status);
    expect(revoked === 403, 'An old project media token remained active.');
    (document.querySelector('[data-panel-index="1"]') as HTMLElement).click();
    await wait(() => document.querySelector('[data-preview-panel]')?.getAttribute('data-preview-panel') === '1' && imageReady());
    expect(document.body.innerText.includes('Original image shown'), 'Missing crop did not fall back to the original image.');
    (document.querySelector('[data-panel-index="2"]') as HTMLElement).click();
    await wait(() => document.body.innerText.includes('could not be decoded'));
    return { virtualizedRows, selectedDistantPanel: 1400, revokedTokenStatus: revoked,
      missingPathShown: true, cropFallback: true, corruptImageBlocked: true };
  }.toString());
  const fixture = path.resolve(root, 'build', 'project-check-fixtures');
  const restored = path.resolve(fixture, 'restored.png');
  if (path.dirname(restored) !== fixture) throw new Error('Invalid fixture restoration path');
  writeFileSync(restored, readFileSync(path.join(fixture, 'panel.png')));
  const recovery = await execute(async function () {
    const wait = async (predicate: () => boolean) => {
      const until = Date.now() + 10000;
      while (!predicate()) { if (Date.now() > until) throw new Error('Recovery check timed out.'); await new Promise(resolve => setTimeout(resolve, 25)); }
    };
    const id = () => document.querySelector('[data-project-id]')?.getAttribute('data-project-id');
    const oldId = id();
    (document.querySelector('[data-reload-project]') as HTMLButtonElement).click();
    await wait(() => !!id() && id() !== oldId);
    await wait(() => {
      const image = document.querySelector('[data-panel-preview]') as HTMLImageElement | null;
      return !!image && image.complete && image.naturalWidth > 0;
    });
    const clickOpen = async () => {
      (document.querySelector('[data-open-project]') as HTMLButtonElement).click();
      await new Promise(resolve => setTimeout(resolve, 50));
      await wait(() => !(document.querySelector('[data-open-project]') as HTMLButtonElement).disabled);
    };
    await clickOpen();
    await wait(() => document.body.innerText.includes('No panels to preview'));
    const emptyId = id();
    await clickOpen();
    await wait(() => !!document.querySelector('[data-project-error]'));
    if (id() !== emptyId) throw new Error('Failed open discarded the previous project.');
    await clickOpen();
    if (id() !== emptyId) throw new Error('Cancelled open discarded the previous project.');
    return { reloadRecovered: true, emptyProjectHandled: true, invalidOpenRetainedProject: true, cancelledOpenRetainedProject: true };
  }.toString());
  let actual = null;
  if (actualProject) {
    actual = await execute(async function () {
      (document.querySelector('[data-open-project]') as HTMLButtonElement).click();
      const until = Date.now() + 10000;
      while (!document.querySelector('[data-panel-preview]') || !(document.querySelector('[data-panel-preview]') as HTMLImageElement).naturalWidth) {
        if (Date.now() > until) throw new Error('Real project preview did not load.');
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      while (!Array.from(document.querySelectorAll('.thumbnail img')).every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)) {
        if (Date.now() > until) throw new Error('Real project thumbnails did not load.');
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      return { name: document.querySelector('h1')?.textContent, imageLoaded: true,
        thumbnailsLoaded: document.querySelectorAll('.thumbnail img').length,
        nodeExposed: typeof (window as unknown as { require?: unknown }).require !== 'undefined' };
    }.toString());
  }
  await window.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const image = await window.webContents.capturePage();
  writeFileSync(path.join(root, 'build', 'frontend-project-check.png'), image.toPNG());
  return { ...first, ...recovery, actual };
}
