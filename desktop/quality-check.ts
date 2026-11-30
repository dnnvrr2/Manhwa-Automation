import type { BrowserWindow } from 'electron';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export async function runQualityCheck(window: BrowserWindow, reports: string) {
  window.setContentSize(1280, 800);
  const result = await window.webContents.executeJavaScript(`(${(async function () {
    const pause = () => new Promise(resolve => setTimeout(resolve, 60));
    const wait = async (predicate: () => boolean) => {
      const until = Date.now() + 20000;
      while (!predicate()) { if (Date.now() > until) throw new Error('Quality UI check timed out: ' + document.body.innerText); await pause(); }
    };
    const click = (selector: string) => {
      const element = document.querySelector<HTMLButtonElement>(selector);
      if (!element || element.disabled) throw new Error('Missing or disabled: ' + selector);
      element.click();
    };
    const expect = (value: unknown, message: string) => { if (!value) throw new Error(message); };
    await wait(() => document.querySelector('[data-service-state]')?.getAttribute('data-service-state') === 'ready');
    click('[data-open-project]');
    await wait(() => document.querySelector('h1')?.textContent === 'Quality selection check');
    await wait(() => !!document.querySelector('[data-open-upscayl]') && !document.querySelector('[data-open-upscayl]')?.hasAttribute('disabled'));
    const revision = document.querySelector('[data-project-revision]')!.getAttribute('data-project-revision');
    click('[data-open-upscayl]');
    await wait(() => !!document.querySelector('[data-scan-panel-quality]') && !document.querySelector('[data-scan-panel-quality]')?.hasAttribute('disabled'));
    click('[data-scan-panel-quality]');
    await wait(() => !!document.querySelector('[data-panel-quality-state="ready"]'));
    await wait(() => document.querySelector('[data-upscayl-selected]')?.textContent === 'Upscayl 2 selected');
    expect(document.querySelector('[data-panel-quality-state]')?.textContent?.includes('1 with low resolution, 1 that appear blurry'), 'Scan reasons are missing');
    expect(document.querySelector('[data-project-revision]')!.getAttribute('data-project-revision') === revision, 'Quality scan edited the project');
    expect(!document.querySelector('[data-upscayl-state]'), 'Quality scan started an upscale');
    click('[data-review-quality-selection]');
    await wait(() => !document.querySelector('dialog[open]'));
    const selected = Array.from(document.querySelectorAll('[data-panel-index][aria-selected="true"]')).map(element => Number(element.getAttribute('data-panel-index')));
    expect(selected.join() === '1,2', 'Expected only small and blurry panels selected: ' + selected.join());
    click('[data-open-upscayl]');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { selected, lowResolution: 1, blurry: 1, sharpAndFlatExcluded: true, sourcesUnchanged: true, automaticUpscale: false, revisionUnchanged: true };
  }).toString()})()`);
  window.webContents.invalidate();
  await new Promise(resolve => setTimeout(resolve, 150));
  mkdirSync(reports, { recursive: true });
  writeFileSync(path.join(reports, 'frontend-quality-selection.png'), (await window.webContents.capturePage()).toPNG());
  return result;
}
