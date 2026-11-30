import type { BrowserWindow } from 'electron';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export async function runPanelCheck(window: BrowserWindow, fixture: string, reports: string): Promise<Record<string, unknown>> {
  fixture = path.resolve(fixture);
  if (!path.basename(fixture).startsWith('panel-check-fixtures-') || path.basename(path.dirname(fixture)) !== 'build') throw new Error('Invalid panel fixture folder.');
  const sourceNames = ['0.png', '1.png', '2.png', '1.jpg', '2.webp', 'rotated.jpg'];
  const originals = sourceNames.map(name => readFileSync(path.join(fixture, name)));
  const run = async <T>(callback: (...args: any[]) => T, ...args: unknown[]): Promise<Awaited<T>> => {
    const result = await window.webContents.executeJavaScript(`(async () => { try { return { ok: true, value: await (${callback.toString()})(...${JSON.stringify(args)}) }; } catch (error) { return { ok: false, error: String(error), stack: error.stack }; } })()`);
    if (!result.ok) throw new Error(result.error + '\n' + result.stack);
    return result.value;
  };
  const expect = (value: unknown, message: string) => { if (!value) throw new Error(message); };
  const pause = async () => { await run(() => new Promise(resolve => setTimeout(resolve, 100))); };
  const wait = async (condition: () => boolean, message: string) => {
    const until = Date.now() + 15000;
    while (!await run(condition)) { if (Date.now() > until) throw new Error(message + ': ' + await run(() => document.body.innerText)); await pause(); }
  };
  const click = (selector: string) => run((s: string) => {
    const element = document.querySelector<HTMLButtonElement>(s); if (!element || element.disabled) throw new Error('Missing or disabled ' + s); element.click();
  }, selector);
  const idle = () => !!document.querySelector('[data-project-save]') && !(document.querySelector('[data-project-save]') as HTMLButtonElement).disabled;
  const revision = () => run(() => Number(document.querySelector('[data-project-revision]')!.getAttribute('data-project-revision')));
  const edit = async (selector: string) => {
    const previous = await revision(); await click(selector);
    const until = Date.now() + 15000;
    while (await revision() === previous || !await run(idle)) {
      if (Date.now() > until) throw new Error('Edit did not complete: ' + selector + ': ' + await run(() => document.body.innerText)); await pause();
    }
    await pause();
  };
  const input = async (selector: string, value: string) => {
    await run((s: string, v: string) => {
      const element = document.querySelector(s) as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, v);
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }, selector, value); await pause();
  };
  const select = async (selector: string, value: string) => {
    const previous = await revision();
    await run((s: string, v: string) => { const element = document.querySelector(s) as HTMLSelectElement; element.value = v; element.dispatchEvent(new Event('change', { bubbles: true })); }, selector, value);
    const until = Date.now() + 15000;
    while (await revision() === previous || !await run(idle)) { if (Date.now() > until) throw new Error('Select edit failed'); await pause(); }
    await pause();
  };
  const key = async (keyCode: string, modifiers: Electron.KeyboardInputEvent['modifiers'] = []) => {
    window.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
    window.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await pause();
  };
  const point = async (selector: string) => {
    await run((s: string) => document.querySelector(s)!.scrollIntoView({ block: 'nearest', inline: 'nearest' }), selector); await pause();
    return run((s: string) => {
      const element = document.querySelector(s)!;
      const rect = element.getBoundingClientRect();
      const viewport = element.closest('[data-panel-library]')?.getBoundingClientRect();
      const top = Math.max(rect.top, viewport?.top ?? rect.top), bottom = Math.min(rect.bottom, viewport?.bottom ?? rect.bottom);
      return { x: Math.round(rect.x + rect.width / 2), y: Math.round((top + bottom) / 2) };
    }, selector);
  };
  const mouseClick = async (selector: string, modifiers: Electron.MouseInputEvent['modifiers'] = []) => {
    const location = await point(selector);
    window.webContents.sendInputEvent({ type: 'mouseDown', ...location, button: 'left', clickCount: 1, modifiers });
    window.webContents.sendInputEvent({ type: 'mouseUp', ...location, button: 'left', clickCount: 1, modifiers }); await pause();
  };
  const data = (saved = false) => JSON.parse(readFileSync(path.join(fixture, saved ? 'elsewhere/saved.json' : 'project.json'), 'utf8'));
  window.setContentSize(1280, 800); window.webContents.focus();
  await wait(() => document.querySelector('[data-service-state]')?.getAttribute('data-service-state') === 'ready', 'Engine not ready');
  await click('[data-open-project]'); await wait(() => document.querySelector('h1')?.textContent === 'Panel editing check', 'Project did not open'); await pause();
  expect(await run(() => !document.querySelector('.panel-tools') && !document.querySelector('[data-remove-panels]')), 'Removed image toolbar is still present');
  await run(() => { const input = document.createElement('input'); input.type = 'file'; input.multiple = true; input.id = 'check-dropped-files'; input.hidden = true; document.body.append(input); });
  window.webContents.debugger.attach('1.3');
  try {
    const doc = await window.webContents.debugger.sendCommand('DOM.getDocument');
    const node = await window.webContents.debugger.sendCommand('DOM.querySelector', {nodeId: doc.root.nodeId, selector: '#check-dropped-files'});
    await window.webContents.debugger.sendCommand('DOM.setFileInputFiles', {nodeId: node.nodeId, files: [0,1,2].map(i => path.join(fixture, i + '.png'))});
    await run(() => {
      const input = document.getElementById('check-dropped-files') as HTMLInputElement;
      const transfer = new DataTransfer(); Array.from(input.files!).forEach(file => transfer.items.add(file));
      document.querySelector('[data-panel-library]')!.dispatchEvent(new DragEvent('drop', {bubbles: true, dataTransfer: transfer}));
      input.remove();
    });
  } finally { window.webContents.debugger.detach(); }
  await wait(() => document.querySelectorAll('[data-panel-index]').length === 3 && !(document.querySelector('[data-project-save]') as HTMLButtonElement).disabled, 'Dropped files did not import');
  expect(data().panels.length === 3 && data().panels[2].end_time === 9, 'Import did not append timed panels');
  await edit('[data-project-undo]'); expect(data().panels.length === 0, 'Import undo failed');
  await edit('[data-project-redo]'); expect(data().panels.length === 3, 'Import redo failed');
  const beforeCancel = await revision(); await click('[data-import-panels]'); await pause(); await wait(idle, 'Cancel import stayed busy');
  expect(await revision() === beforeCancel, 'Cancelled import mutated state');
  await click('[data-import-panels]'); await wait(() => !!document.querySelector('[data-project-error]'), 'Corrupt image error missing');
  await wait(idle, 'Invalid import stayed busy'); expect(await revision() === beforeCancel && data().panels.length === 3, 'Invalid import partially committed');
  await run(() => (Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Dismiss') as HTMLButtonElement).click());
  await mouseClick('[data-panel-index="0"]'); await key('Down', ['shift']);
  expect(await run(() => document.querySelector('[data-selected-count]')?.textContent === '2 selected'), 'Shift+Down range selection failed');
  await select('[data-panel-effect]', 'slide_down');
  expect(data().panels[0].effect === 'slide_down' && data().panels[1].effect === 'slide_down' && data().panels[2].effect !== 'slide_down', 'Motion did not target selection');
  await select('[data-panel-anchor]', 'top');
  expect(data().panels[0].zoom_anchor === 'top' && data().panels[1].zoom_anchor === 'top', 'Batch anchor failed');
  await input('[data-panel-duration]', '1.5'); await edit('[data-apply-duration]');
  expect(data().panels.map((p: any) => p.end_time).join(',') === '1.5,3,6', 'Duration did not shift following panels');
  await run(() => { (document.querySelector('.panel-organize') as HTMLDetailsElement).open = true; });
  const typingRevision = await revision();
  await run(() => { const input = document.querySelector('[data-move-position]') as HTMLInputElement; input.focus(); input.select(); });
  await key('Delete'); expect(await revision() === typingRevision && data().panels.length === 3, 'Delete in a text field removed panels');
  await input('[data-move-position]', '1');
  await edit('[data-move-later]');
  expect(data().panels.map((p: any) => path.basename(p.path)).join(',') === '2.png,0.png,1.png', 'Multi-panel move did not preserve order');
  expect(data().panels.map((p: any) => p.end_time).join(',') === '1.5,3,6', 'Reorder changed timing slots');
  await edit('[data-project-undo]'); await edit('[data-project-redo]');
  await edit('[data-duplicate-panels]'); expect(data().panels.length === 5 && new Set(data().panels.map((p: any) => p.id)).size === 5, 'Duplicate IDs or count incorrect');
  const beforeDelete = await revision();
  await run(() => { (document.querySelector('[data-panel-library]') as HTMLElement).focus(); }); await key('Delete');
  await wait(() => !(document.querySelector('[data-project-save]') as HTMLButtonElement).disabled && document.querySelectorAll('[data-panel-index]').length === 3, 'Delete did not remove selected panels');
  expect(await revision() > beforeDelete, 'Delete did not commit'); expect(data().panels.length === 3, 'Remove did not target duplicated selection');
  await edit('[data-project-undo]'); expect(data().panels.length === 5, 'Remove undo failed');
  await edit('[data-project-redo]');
  await run(() => { const list = document.querySelector('[data-panel-library]') as HTMLElement; list.focus(); }); await key('Home');
  const beforeDrag = await revision();
  await run(() => {
    const transfer = new DataTransfer();
    document.querySelector('[data-panel-index="0"]')!.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: transfer }));
    document.querySelector('[data-panel-index="2"]')!.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: transfer }));
  });
  const dragUntil = Date.now() + 10000;
  while (await revision() === beforeDrag || !await run(idle)) { if (Date.now() > dragUntil) throw new Error('Drag reorder did not complete'); await pause(); }
  expect(data().panels.map((p: any) => path.basename(p.path)).join(',') === '0.png,2.png,1.png', 'Drag reorder target incorrect');
  await edit('[data-project-undo]');
  await run(() => { (document.querySelector('[data-panel-library]') as HTMLElement).focus(); }); await key('Home');
  await wait(() => document.querySelector('[data-selection-label]')?.textContent === 'Panel 1 of 3', 'Home selection failed');
  await mouseClick('[data-panel-index="1"]', ['control']);
  mkdirSync(reports, { recursive: true });
  writeFileSync(path.join(reports, 'frontend-panel-selection.png'), (await window.webContents.capturePage()).toPNG());
  expect(await run(() => document.querySelector('[data-selected-count]')?.textContent === '2 selected'), 'Ctrl-click selection failed');
  await key('a', ['control']); expect(await run(() => document.querySelector('[data-selected-count]')?.textContent === '3 selected'), 'Ctrl+A selection failed');
  await key('Home'); await pause();
  await click('[data-open-crop]'); await wait(() => !!document.querySelector('[data-crop-original]') && (document.querySelector('[data-crop-original]') as HTMLImageElement).naturalWidth === 240, 'Original crop image did not load');
  await pause(); await mouseClick('[data-crop-lock]');
  await input('[data-crop-field="2"]', '50');
  const drawPoints = await run(() => {
    const r = document.querySelector('[data-crop-canvas]')!.getBoundingClientRect();
    return [{ x: Math.round(r.x + r.width * .75), y: Math.round(r.y + r.height * .75) },
      { x: Math.round(r.x + r.width * .9), y: Math.round(r.y + r.height * .95) }];
  });
  window.webContents.sendInputEvent({ type: 'mouseDown', ...drawPoints[0], button: 'left', clickCount: 1 });
  window.webContents.sendInputEvent({ type: 'mouseMove', ...drawPoints[1] });
  window.webContents.sendInputEvent({ type: 'mouseUp', ...drawPoints[1], button: 'left', clickCount: 1 }); await pause();
  expect(await run(() => Number((document.querySelector('[data-crop-field="0"]') as HTMLInputElement).value) > 70), 'Pointer drawing did not create a new crop');
  await input('[data-crop-field="0"]', '0'); await input('[data-crop-field="1"]', '0'); await input('[data-crop-field="2"]', '50');
  await run(() => (document.querySelector('[data-crop-box]') as HTMLElement).focus()); await key('Right');
  expect(await run(() => Number((document.querySelector('[data-crop-field="0"]') as HTMLInputElement).value) > 0), 'Crop keyboard movement failed');
  const box = await point('[data-crop-box]');
  window.webContents.sendInputEvent({ type: 'mouseDown', ...box, button: 'left', clickCount: 1 });
  window.webContents.sendInputEvent({ type: 'mouseMove', x: box.x + 12, y: box.y + 12 });
  window.webContents.sendInputEvent({ type: 'mouseUp', x: box.x + 12, y: box.y + 12, button: 'left', clickCount: 1 }); await pause();
  expect(await run(() => Number((document.querySelector('[data-crop-field="1"]') as HTMLInputElement).value) > 0), 'Pointer crop movement failed');
  const handle = await point('[data-crop-handle]');
  window.webContents.sendInputEvent({ type: 'mouseDown', ...handle, button: 'left', clickCount: 1 });
  window.webContents.sendInputEvent({ type: 'mouseMove', x: handle.x - 8, y: handle.y - 8 });
  window.webContents.sendInputEvent({ type: 'mouseUp', x: handle.x - 8, y: handle.y - 8, button: 'left', clickCount: 1 }); await pause();
  expect(await run(() => Number((document.querySelector('[data-crop-field="2"]') as HTMLInputElement).value) < 50), 'Pointer crop resizing failed');
  mkdirSync(reports, { recursive: true });
  await run(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  window.webContents.invalidate(); await pause();
  writeFileSync(path.join(reports, 'frontend-panel-crop.png'), (await window.webContents.capturePage()).toPNG());
  await edit('[data-apply-crop]'); await wait(() => !document.querySelector('dialog[open]'), 'Crop dialog did not close');
  const firstCrop = data().panels[0].crop_path; const firstBytes = readFileSync(firstCrop);
  expect(data().panels[0].crop_rect[2] < .5 && data().panels[0].crop_rect[0] > 0, 'Crop rectangle not saved');
  await edit('[data-project-undo]'); expect(!data().panels[0].crop_path, 'Crop undo failed');
  await edit('[data-project-redo]'); expect(data().panels[0].crop_path === firstCrop, 'Crop redo changed asset');
  await edit('[data-reset-crop]'); expect(!data().panels[0].crop_path, 'Reset crop failed'); await edit('[data-project-undo]');
  await run(() => { const details = document.querySelector('[data-panel-start]')?.closest('details'); if (details) details.open = true; });
  await input('[data-panel-start]', '0.1'); await input('[data-panel-end]', '1.25'); await edit('[data-apply-timing]');
  expect(data().panels[0].start_time === .1 && data().panels[0].end_time === 1.25, 'Exact timing not saved');
  expect(await run(() => !document.querySelector('[data-preview-motion]') && !!document.querySelector('.preview-scene') && document.querySelector('[data-preview-panel]')?.getAnimations().length === 0), 'Chapter preview should use its playback clock without looping animations');
  await edit('[data-project-save-as]'); expect(data(true).future.keep === true, 'Save as lost unknown metadata');
  const expected = data(true); await edit('[data-project-undo]'); await edit('[data-project-redo]'); await edit('[data-project-save]');
  expect(JSON.stringify(data(true).panels) === JSON.stringify(expected.panels), 'History after Save as changed panel settings');
  const oldId = await run(() => document.querySelector('[data-project-id]')!.getAttribute('data-project-id'));
  await click('[data-open-project]');
  const reopenUntil = Date.now() + 15000;
  while (await run(() => document.querySelector('[data-project-id]')!.getAttribute('data-project-id')) === oldId || !await run(idle)) {
    if (Date.now() > reopenUntil) throw new Error('Saved project did not reopen'); await pause();
  }
  expect(JSON.stringify(data(true).panels) === JSON.stringify(expected.panels), 'Reopen changed panels');
  await wait(() => !!document.querySelector('[data-panel-preview]') && (document.querySelector('[data-panel-preview]') as HTMLImageElement).naturalWidth > 0, 'Saved crop did not reopen');
  await edit('[data-import-panels]'); expect(data(true).panels.length === 3 && data(true).future.keep, 'Import rewrote the saved project without Save');
  expect(JSON.parse(readFileSync(path.join(fixture, 'elsewhere/saved.json'), 'utf8')).panels.length === 6, 'JPEG and WebP import failed');
  expect(await run(async () => {
    const api = (globalThis as unknown as { manhwa: import('./contracts').DesktopAPI }).manhwa;
    const id = document.querySelector('[data-project-id]')!.getAttribute('data-project-id')!;
    const page = await api.getPanelPage(id, 3);
    return (await Promise.all(page.panels.map(panel => new Promise<boolean>(resolve => {
      const image = new Image(); image.onload = () => resolve(image.naturalWidth === (panel.label === 'rotated.jpg' ? 480 : 240)); image.onerror = () => resolve(false); image.src = panel.mediaUrl!;
    })))).every(Boolean);
  }), 'Imported JPEG/WebP could not be decoded in Chromium');
  await run(() => { (document.querySelector('[data-panel-library]') as HTMLElement).focus(); }); await key('End'); await pause();
  await click('[data-open-crop]'); await wait(() => !!document.querySelector('[data-crop-original]') && (document.querySelector('[data-crop-original]') as HTMLImageElement).naturalWidth === 480, 'JPEG orientation did not match the original crop view');
  await input('[data-crop-field="2"]', '50'); await edit('[data-apply-crop]');
  await wait(() => !!document.querySelector('[data-panel-preview]') && (document.querySelector('[data-panel-preview]') as HTMLImageElement).naturalWidth === 240 && (document.querySelector('[data-panel-preview]') as HTMLImageElement).naturalHeight === 240, 'JPEG crop did not use the displayed orientation');
  await edit('[data-project-undo]'); await edit('[data-project-undo]');
  await wait(() => {
    const index = document.querySelector('[data-preview-panel]')!.getAttribute('data-preview-panel');
    return !!document.querySelector(`[data-panel-index="${index}"][aria-selected="true"]`);
  }, 'Undo of appended imports left the inspector editing a different panel from the preview');
  window.setContentSize(640, 480); await pause();
  await click('[data-open-inspector]'); await pause(); await click('dialog [data-open-crop]');
  await wait(() => !!document.querySelector('[data-crop-original]') && (document.querySelector('[data-crop-original]') as HTMLImageElement).naturalWidth > 0, 'Crop from drawer did not load');
  expect(await run(() => document.querySelectorAll('dialog[open]').length === 1 && document.documentElement.scrollWidth <= innerWidth), 'Small crop dialog stacked or overflowed');
  await run(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  window.webContents.invalidate(); await pause();
  writeFileSync(path.join(reports, 'frontend-panel-small.png'), (await window.webContents.capturePage()).toPNG());
  const priorClose = await revision(); await key('Escape'); expect(await revision() === priorClose, 'Crop cancellation mutated state');
  expect(await run(() => document.activeElement === document.querySelector('[data-open-inspector]')), 'Crop drawer did not return focus to Inspector');
  for (let i = 0; i < sourceNames.length; i++) expect(readFileSync(path.join(fixture, sourceNames[i])).equals(originals[i]), 'Source image changed');
  expect(readFileSync(firstCrop).equals(firstBytes), 'Original crop asset overwritten');
  let upscayl: Record<string, unknown> | undefined;
  if (process.env.MANHWA_CHECK_UPSCAYL === '1') {
    window.setContentSize(1280, 800); await pause();
    await mouseClick('[data-panel-index="0"]');
    await click('[data-open-upscayl]');
    await wait(() => document.querySelectorAll('[data-upscayl-model] option').length >= 7, 'Installed Upscayl models missing');
    const chooseUpscayl = async (selector: string, value: string) => {
      await run((s: string, v: string) => { const element = document.querySelector(s) as HTMLSelectElement; element.value = v; element.dispatchEvent(new Event('change', { bubbles: true })); }, selector, value); await pause();
    };
    await chooseUpscayl('[data-upscayl-scale]', '2');
    await chooseUpscayl('[data-upscayl-model]', 'digital-art-4x');
    const currentPage = () => run(async () => {
      const api = (globalThis as unknown as { manhwa: import('./contracts').DesktopAPI }).manhwa;
      return api.getPanelPage(document.querySelector('[data-project-id]')!.getAttribute('data-project-id')!, 0);
    });
    const before = await currentPage();
    const ready = async () => {
      const until = Date.now() + 60000;
      while (!await run(() => !!document.querySelector('[data-upscayl-state="ready"]'))) {
        if (Date.now() > until || await run(() => !!document.querySelector('[data-upscayl-error], [data-upscayl-state="error"]'))) throw new Error('GPU Upscayl failed: ' + await run(() => document.body.innerText));
        await pause();
      }
    };
    await click('[data-upscayl-selected]'); await ready();
    expect(await revision() === before.revision, 'Upscayl changed project before Apply');
    await edit('[data-upscayl-apply]');
    const selectedUpscale = await currentPage();
    expect(selectedUpscale.panels[0].sourcePath !== before.panels[0].sourcePath && selectedUpscale.panels[1].sourcePath === before.panels[1].sourcePath, 'Selected upscale changed other panels');
    expect(!selectedUpscale.panels[0].issue, 'Upscaled crop unavailable');
    expect(selectedUpscale.panels[0].label === before.panels[0].label, 'Upscayl changed the panel name');
    await key('Escape');
    await edit('[data-project-undo]');
    expect((await currentPage()).panels[0].sourcePath === before.panels[0].sourcePath, 'Upscayl undo failed');
    await edit('[data-project-redo]');
    expect((await currentPage()).panels[0].sourcePath === selectedUpscale.panels[0].sourcePath, 'Upscayl redo failed');
    await click('[data-open-upscayl]');
    await chooseUpscayl('[data-upscayl-model]', 'upscayl-lite-4x');
    await click('[data-upscayl-all]'); await ready(); await edit('[data-upscayl-apply]');
    const all = await currentPage();
    expect(all.panels.every((panel, i) => panel.sourcePath !== selectedUpscale.panels[i].sourcePath && !panel.issue), 'Upscayl all did not update every panel');
    await wait(() => !document.querySelector('[data-upscayl-model]')?.hasAttribute('disabled'), 'Upscayl settings remained busy');
    await run(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    window.webContents.invalidate(); await pause();
    writeFileSync(path.join(reports, 'frontend-upscayl.png'), (await window.webContents.capturePage()).toPNG());
    expect(await run(() => document.documentElement.scrollWidth <= innerWidth), 'Upscayl controls overflow the window');
    for (let i = 0; i < sourceNames.length; i++) expect(readFileSync(path.join(fixture, sourceNames[i])).equals(originals[i]), 'Upscayl overwrote source image');
    upscayl = { installedModels: 7, selected: true, all: true, appliedCrop: true, undoRedo: true, sourceBytesUnchanged: true, modelsTested: ['digital-art-4x', 'upscayl-lite-4x'], scale: 2 };
  }
  return { fileDropImport: true, toolbarRemoved: true, deleteSelectedPanels: true, nativeImport: true, pngJpegWebpDecode: true, jpegOrientationCrop: true, selectionAfterImportUndo: true, cancelledAndAtomicImport: true, ctrlShiftAndKeyboardSelection: true, batchMotionAndAnchor: true,
    durationAndExactTiming: true, multiReorderAndUndo: true, dragReorder: 'HTML drag/drop events through React handlers', duplicateAndRemoveUndoRedo: true, cropOriginalAndLock: true,
    cropPointerAndKeyboard: true, immutableCropUndoResetRedo: true, saveAsHistoryAndReopen: true, sourceBytesUnchanged: true,
    compactDrawerCrop: true, approximateMotionPreview: true, upscayl, fixture };
}
