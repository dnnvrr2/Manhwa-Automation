import type { BrowserWindow } from 'electron';
import { nativeTheme } from 'electron';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Runs only against the explicit, isolated --home-check project directory.
export async function runHomeCheck(window: BrowserWindow, directory: string): Promise<Record<string, unknown>> {
  const run = (script: string) => window.webContents.executeJavaScript(script);
  const wait = async (script: string, message: string) => {
    const until = Date.now() + 15000;
    while (!await run(script)) {
      if (Date.now() > until) throw new Error(message);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  };
  const click = async (selector: string) => {
    await wait(`(() => {const button=document.querySelector(${JSON.stringify(selector)}); return button && !button.disabled;})()`, `Action unavailable: ${selector}`);
    await run(`document.querySelector(${JSON.stringify(selector)}).click()`);
  };
  const assert = (result: unknown, message: string) => { if (!result) throw new Error(message); };
  const screenshot = async (filename: string) => {
    await run('document.fonts.ready');
    await new Promise(resolve => setTimeout(resolve, 300));
    writeFileSync(path.join(directory, filename), (await window.webContents.capturePage()).toPNG());
  };
  mkdirSync(directory, { recursive: true });
  await wait(`document.querySelector('[data-service-state]')?.getAttribute('data-service-state') === 'ready'`, 'Engine not ready');
  await wait(`document.querySelector('.montage-frame video')?.readyState >= 2`, 'Home montage failed to load');
  assert(await run(`document.querySelectorAll('[data-account]').length === 4`), 'Four account folders missing');
  await wait(`document.querySelector('.studio-home img')?.naturalWidth > 0`, 'Approved logo failed to load');
  assert(await run(`getComputedStyle(document.body).fontFamily.includes('Manrope')`), 'New font missing');
  await screenshot('home-redesign-desktop.png');
  await click('[data-account="dsnvr2"]');
  await click('[data-home-create]');
  const libraryTitles = await run(`window.manhwa.listLibraryTitles('dsnvr2')`) as { name: string; modified: number }[];
  assert(libraryTitles.length > 0, 'Panel Cropper library fixture has no titles');
  await wait(`document.querySelector('[data-title-suggestion]')?.getAttribute('data-title-suggestion') === ${JSON.stringify(libraryTitles[0].name)}`, 'Newest edited title is not first');
  await screenshot('home-title-suggestions.png');
  const query = libraryTitles[0].name.slice(0, 12).toUpperCase();
  await run(`(() => { const input=document.querySelector('#home-project-name'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(query)}); input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await wait(`document.querySelector('[data-title-suggestion]')?.getAttribute('data-title-suggestion') === ${JSON.stringify(libraryTitles[0].name)}`, 'Filtering lost most-recent-first order');
  assert(await run(`Array.from(document.querySelectorAll('[data-title-suggestion]')).every(item => item.getAttribute('data-title-suggestion').toUpperCase().includes(${JSON.stringify(query)}))`), 'Title search did not filter suggestions');
  await run(`document.querySelector('#home-project-name').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))`);
  await wait(`!!document.querySelector('#home-project-name')?.getAttribute('aria-activedescendant')`, 'Keyboard selection unavailable');
  await run(`document.querySelector('#home-project-name').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);
  await wait(`document.querySelector('#home-project-name')?.value === ${JSON.stringify(libraryTitles[0].name)} && !document.querySelector('[data-title-suggestions]')`, 'Keyboard selection did not fill project name');
  assert(await run(`!document.querySelector('[data-project-mode-dialog]')`), 'Selecting a suggestion created a project automatically');
  await run(`document.querySelector('#home-project-name').click()`);
  await wait(`!!document.querySelector('[data-title-suggestion]')`, 'Suggestions did not reopen');
  await click('[data-title-suggestion]');
  await wait(`!document.querySelector('[data-title-suggestions]')`, 'Pointer selection did not fill project name');
  await click('[data-account="denvnoir"]');
  await click('[data-home-create]');
  const otherTitles = await run(`window.manhwa.listLibraryTitles('denvnoir')`) as { name: string; modified: number }[];
  await wait(`document.querySelector('#home-project-name')?.value === '' && document.querySelector('[data-title-suggestion]')?.getAttribute('data-title-suggestion') === ${JSON.stringify(otherTitles[0].name)}`, 'Username change did not switch library suggestions');
  const name = `Home check ${Date.now()}`;
  await run(`(() => { const input=document.querySelector('#home-project-name'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(name)}); input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await click('[data-create-in-folder]');
  await wait(`!!document.querySelector('[data-project-mode-dialog]')`, 'Account project did not create');
  await click('[data-project-mode="images"]');
  await click('[data-project-mode-continue]');
  await wait(`!document.querySelector('[data-project-mode-dialog]')`, 'Image mode did not save');
  await wait(`!!document.querySelector('[data-image-duration]')`, 'Video controls not mounted');
  await click('[data-inspector-video-tab]');
  assert(await run(`document.querySelector('[data-image-duration]').closest('.inspector-video-content') !== null`), 'Image controls are outside editor');
  assert(await run(`!document.querySelector('.export-editor [data-image-duration]')`), 'Image controls remain in Export');
  await screenshot('home-redesign-video-settings.png');
  const beforeEdit = await run(`Number(document.querySelector('[data-project-revision]').getAttribute('data-project-revision'))`);
  await run(`(() => { const input=document.querySelector('[data-image-duration]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'4'); input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await wait(`Number(document.querySelector('[data-project-revision]')?.getAttribute('data-project-revision')) > ${beforeEdit}`, 'Video setting did not save to project');
  await wait(`!document.querySelector('[data-caption-draft-banner]')`, 'Video changes did not finish syncing');
  await click('[data-project-save]');
  await wait(`document.querySelector('[data-save-state]')?.getAttribute('data-save-state') === 'saved'`, 'Project did not save');
  await click('.studio-home');
  await wait(`!!document.querySelector('#home-content')`, 'Logo did not return home');
  await wait(`document.querySelector('.home-project-row')?.innerText.includes(${JSON.stringify(name)})`, 'Created project missing from username folder');
  await click('.home-project-row');
  await wait(`!document.querySelector('#home-content')`, 'Saved folder project did not reopen');
  await wait(`document.querySelector('[data-image-duration]')?.value === '4'`, 'Video setting did not survive reopening');
  await click('.studio-home');
  window.setContentSize(800, 650);
  await screenshot('home-redesign-medium.png');
  window.setContentSize(640, 720);
  await screenshot('home-redesign-small.png');
  assert(await run(`document.documentElement.scrollWidth === document.documentElement.clientWidth && document.querySelector('#home-content').scrollWidth === document.querySelector('#home-content').clientWidth`), 'Home overflows small window');
  const media = await run(`(() => {const v=document.querySelector('.montage-frame video');return {duration:v.duration, muted:v.muted, width:v.videoWidth,height:v.videoHeight, playing:!v.paused};})()`);
  nativeTheme.themeSource = 'light';
  await screenshot('home-redesign-light.png');
  assert(await run(`getComputedStyle(document.documentElement).colorScheme === 'light'`), 'Device light theme missing');
  window.webContents.debugger.attach('1.3');
  await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await wait(`document.querySelector('.montage-frame video')?.paused === true`, 'Reduced motion did not pause montage');
  window.webContents.debugger.detach();
  nativeTheme.themeSource = 'system';
  return { folders: 4, titleSuggestions: { newest: libraryTitles[0].name, total: libraryTitles.length, filteredByAccount: true, keyboardAndPointer: true }, createdAccount: 'denvnoir', createdName: name, savedImageDuration: 4, homeNavigation: true, savedProjectReopen: true, noSmallWindowOverflow: true, lightTheme: true, reducedMotion: true, media };
}
