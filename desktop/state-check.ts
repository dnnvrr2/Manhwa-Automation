import type { BrowserWindow } from 'electron';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { DesktopAPI } from './contracts';

export async function runStateCheck(window: BrowserWindow, directory: string, reports: string): Promise<Record<string, unknown>> {
  const fixture = path.resolve(directory);
  if (path.basename(fixture) !== 'state-check-fixtures' || path.basename(path.dirname(fixture)) !== 'build') throw new Error('Invalid state fixture directory.');
  const run = (source: string) => window.webContents.executeJavaScript(`(${source})()`);
  const editing = await run((async function () {
    const pause = (ms = 25) => new Promise(resolve => setTimeout(resolve, ms));
    const wait = async (condition: () => boolean, message: string) => {
      const until = Date.now() + 15000;
      while (!condition()) { if (Date.now() > until) throw new Error(message + ': ' + document.body.innerText); await pause(); }
    };
    const expect = (value: boolean, message: string) => { if (!value) throw new Error(message); };
    const click = (selector: string) => (document.querySelector(selector) as HTMLButtonElement).click();
    const heading = () => document.querySelector('h1')?.textContent;
    const revision = () => Number(document.querySelector('[data-project-revision]')?.getAttribute('data-project-revision'));
    const idle = () => !(document.querySelector('[data-project-save]') as HTMLButtonElement)?.disabled;
    const rename = async (name: string) => {
      await pause(150); await wait(idle, 'Previous action did not settle');
      click('[data-project-rename]'); await wait(() => !!document.querySelector('dialog[open]'), 'Rename dialog did not open');
      const input = document.querySelector('[data-project-name]') as HTMLInputElement;
      expect(document.activeElement === input, 'Rename dialog did not focus its input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, name);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await pause(); click('[data-apply-name]');
      await wait(() => heading() === name && idle(), 'Rename did not apply');
    };
    await wait(() => document.querySelector('[data-service-state]')?.getAttribute('data-service-state') === 'ready', 'Engine not ready');
    click('[data-open-project]'); await wait(() => heading() === 'State fixture' && idle(), 'Fixture did not open');
    await rename('Changed title');
    expect(document.querySelector('[data-save-state]')?.getAttribute('data-save-state') === 'saved', 'Autosaved status missing');
    expect(document.body.innerText.includes('Autosaved'), 'Recovery status missing');
    const firstRevision = revision();
    click('[data-project-undo]'); await wait(() => heading() === 'State fixture' && idle(), 'Undo failed');
    expect(revision() > firstRevision && document.querySelector('[data-save-state]')?.getAttribute('data-save-state') === 'saved', 'Undo reused a revision or remained dirty');
    // Let the committed UI install the shortcut handler for the new revision.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    document.body.focus(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }));
    await wait(() => heading() === 'Changed title' && idle(), 'Ctrl+Y redo failed');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await wait(() => document.querySelector('[data-save-state]')?.getAttribute('data-save-state') === 'saved' && idle(), 'Ctrl+S save failed');
    await rename('Saved elsewhere');
    const beforeSaveAs = revision();
    click('[data-project-save-as]'); await wait(() => revision() > beforeSaveAs && document.querySelector('[data-save-state]')?.getAttribute('data-save-state') === 'saved' && idle(), 'Save as failed');
    const projectId = document.querySelector('[data-project-id]')?.getAttribute('data-project-id');
    const beforeCancel = revision();
    click('[data-project-save-as]'); await pause(100); await wait(idle, 'Cancelled Save as did not finish');
    expect(revision() === beforeCancel, 'Cancelled Save as changed project state');
    click('[data-open-project]'); await wait(() => document.querySelector('[data-project-id]')?.getAttribute('data-project-id') !== projectId && heading() === 'Saved elsewhere' && idle(), 'Saved copy did not reopen');
    await rename('Kept dirty');
    click('[data-open-project]'); await wait(() => heading() === 'Recovered title' && idle(), 'Legacy recovery did not open');
    expect(document.body.innerText.includes('Recovered changes are open'), 'Recovery review notice missing');
    expect(document.querySelector('[data-save-state]')?.getAttribute('data-save-state') === 'dirty', 'Recovered project was silently saved');
    click('[data-project-save]'); await wait(() => document.querySelector('[data-save-state]')?.getAttribute('data-save-state') === 'saved' && idle(), 'Recovered project did not save');
    const id = document.querySelector('[data-project-id]')!.getAttribute('data-project-id')!;
    const stale = await (globalThis as unknown as { manhwa: DesktopAPI }).manhwa.renameProject(id, 0, 'Stale overwrite');
    expect(stale.kind === 'error' && heading() === 'Recovered title', 'Stale bridge command changed the project');
    return { rename: true, undoRedo: true, monotonicRevision: true, keyboardSave: true, saveAs: true, cancelledSaveAs: true,
      reopen: true, autosaveBeforeSwitch: true, legacyRecovery: true, reviewBeforeSaving: true, staleBridgeCommand: true };
  }).toString());
  const recovery = path.join(fixture, 'recovery.json');
  writeFileSync(recovery, JSON.stringify({ name: 'External recovery', panels: [] }));
  const autosaveFailure = await run((async function () {
    const wait = async (condition: () => boolean) => {
      const until = Date.now() + 15000;
      while (!condition()) { if (Date.now() > until) throw new Error('Autosave recovery test timed out: ' + document.body.innerText); await new Promise(resolve => setTimeout(resolve, 25)); }
    };
    (document.querySelector('[data-project-rename]') as HTMLButtonElement).click();
    await wait(() => !!document.querySelector('dialog[open]'));
    const input = document.querySelector('[data-project-name]') as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Rescued title'); input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 25));
    (document.querySelector('[data-apply-name]') as HTMLButtonElement).click();
    await wait(() => !!document.querySelector('[data-autosave-error]') && document.querySelector('h1')?.textContent === 'Rescued title');
    if (!document.body.innerText.includes('Save as')) throw new Error('Autosave failure did not offer recovery');
    (document.querySelector('[data-project-save-as]') as HTMLButtonElement).click();
    await wait(() => document.querySelector('[data-save-state]')?.getAttribute('data-save-state') === 'saved' && !(document.querySelector('[data-project-save]') as HTMLButtonElement).disabled);
    if (document.querySelector('[data-autosave-error]')) throw new Error('Save as did not recover from autosave failure');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { visibleAutosaveFailure: true, saveAsRecovered: true };
  }).toString());
  const original = JSON.parse(readFileSync(path.join(fixture, 'base.json'), 'utf8'));
  const copy = JSON.parse(readFileSync(path.join(fixture, 'nested/copy.json'), 'utf8'));
  const rescued = JSON.parse(readFileSync(path.join(fixture, 'rescued.json'), 'utf8'));
  if (original.name !== 'Saved elsewhere' || copy.name !== 'Kept dirty' || rescued.name !== 'Rescued title'
      || JSON.stringify(original.future_metadata) !== JSON.stringify(rescued.future_metadata)
      || JSON.parse(readFileSync(recovery, 'utf8')).name !== 'External recovery') throw new Error('Saved files did not preserve authoritative edits or external recovery.');
  mkdirSync(reports, { recursive: true });
  writeFileSync(path.join(reports, 'frontend-state-check.png'), (await window.webContents.capturePage()).toPNG());
  return { ...editing, ...autosaveFailure, preservedUnknownFields: true, externalProjectPreserved: true };
}
