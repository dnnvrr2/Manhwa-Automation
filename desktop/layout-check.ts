import type { BrowserWindow } from 'electron';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Explicit hidden check; projects and chooser are disposable fixtures.
export async function runLayoutCheck(window: BrowserWindow, directory: string): Promise<Record<string, unknown>> {
  const run = async (callback: () => unknown) => {
    const result = await window.webContents.executeJavaScript(`(async () => { try { return { ok: true, value: await (${callback.toString()})() }; } catch (error) { return { ok: false, error: String(error), stack: error.stack }; } })()`);
    if (!result.ok) throw new Error(`${result.error}\n${result.stack}`);
    return result.value;
  };
  const pause = async () => { await run(() => new Promise(resolve => setTimeout(resolve, 100))); };
  const paint = async () => { await run(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))); };
  const key = async (keyCode: string, modifiers: ('control' | 'shift')[] = []) => {
    window.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
    window.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await pause();
  };
  const expect = (value: unknown, message: string) => { if (!value) throw new Error(message); };
  await run(async () => {
    const until = Date.now() + 10000;
    while (document.querySelector('[data-service-state]')?.getAttribute('data-service-state') !== 'ready') {
      if (Date.now() > until) throw new Error('Engine did not start'); await new Promise(resolve => setTimeout(resolve, 25));
    }
    (document.querySelector('[data-open-project]') as HTMLButtonElement).click();
    while (document.querySelector('[data-playback-state]')?.getAttribute('data-playback-state') !== 'ready') {
      if (Date.now() > until) throw new Error('Layout fixture did not load: ' + document.body.innerText); await new Promise(resolve => setTimeout(resolve, 25));
    }
  });
  window.setContentSize(1280, 720); window.webContents.setZoomFactor(1); await pause();
  window.webContents.focus();
  await paint();
  const preference = await run(() => localStorage.getItem('manhwa.workspace.v2'));
  try {
    window.setContentSize(1600, 900); await pause();
    await run(() => { (document.querySelector('[data-reset-layout]') as HTMLButtonElement).click(); }); await paint();
    const editLayout = await run(() => {
      const preview = document.querySelector('[data-preview-focus]')!.getBoundingClientRect();
      const portrait = document.querySelector('.portrait-canvas')!.getBoundingClientRect();
      const caption = document.querySelector('[data-caption-editor]')!.getBoundingClientRect();
      const inspector = document.querySelector('[data-inspector-focus]')!.getBoundingClientRect();
      return {previewWidth: preview.width, portraitRatio: portrait.width / portrait.height, captionsBesidePreview: caption.left >= preview.right,
        captionWidth: caption.width, inspectorWidth: inspector.width, removedMotionButton: !document.querySelector('[data-preview-motion]'),
        unnamedIcons: Array.from(document.querySelectorAll('.icon-button')).filter(button => !button.getAttribute('aria-label') || !button.getAttribute('title')).length};
    });
    expect(editLayout.previewWidth <= 280 && Math.abs(editLayout.portraitRatio - 9 / 16) < .01 && editLayout.captionsBesidePreview
      && editLayout.captionWidth >= 240 && editLayout.inspectorWidth >= 300 && editLayout.removedMotionButton && !editLayout.unnamedIcons,
      'Requested portrait/caption/inspector layout failed: ' + JSON.stringify(editLayout));
    const compactHeader = await run(() => ({title: document.title, brand: !!document.querySelector('.brand'), redundantStrip: !!document.querySelector('.project-heading,.readiness'), tabsRemoved: !document.querySelector('.workflow-nav'), exportOnRight: !!document.querySelector('.top-actions [data-open-export]'), timeline: !!document.querySelector('[data-timeline]'), actionsInList: !!document.querySelector('.panel-library .panel-list-actions'), orderingAtBottom: !!document.querySelector('.bottom-panel-tools'), renameInHeader: !!document.querySelector('.topbar [data-project-rename]'), buttonHeight: document.querySelector('.topbar [data-project-save]')!.getBoundingClientRect().height}));
    expect(compactHeader.title.includes('Layout check') && !compactHeader.brand && !compactHeader.redundantStrip && compactHeader.tabsRemoved && compactHeader.exportOnRight && compactHeader.timeline && compactHeader.actionsInList && !compactHeader.orderingAtBottom && compactHeader.renameInHeader && compactHeader.buttonHeight <= 30, 'Compact header failed: ' + JSON.stringify(compactHeader));
    expect(window.getTitle() === compactHeader.title, 'Native window title did not follow the project');
    const stageAudio = await run(async () => {
      const audio = document.querySelector('[data-narration-audio]');
      const results = [];
      for (const stage of ['import', 'voice', 'edit', 'export']) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: String(['import','voice','edit','export'].indexOf(stage) + 1), ctrlKey: true, bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 100));
        results.push({stage, audioVisible: stage !== 'export' && !!document.querySelector('.playback-bar')!.getClientRects().length,
          captionsVisible: stage !== 'export' && !!document.querySelector('[data-caption-editor]')!.getClientRects().length,
          audioRetained: audio === document.querySelector('[data-narration-audio]')});
      }
      (document.querySelector('[aria-label="Close Export"]') as HTMLButtonElement).click();
      await new Promise(resolve => setTimeout(resolve, 100));
      return results;
    });
    expect(stageAudio.every((row: any) => row.audioVisible === (row.stage === 'edit') && row.captionsVisible === (row.stage === 'edit') && row.audioRetained),
      'Edit-only controls or retained voice playback failed: ' + JSON.stringify(stageAudio));
    await run(() => { const trigger = document.querySelector('[data-open-export]') as HTMLButtonElement; trigger.focus(); trigger.click(); }); await pause();
    expect(await run(() => !!document.querySelector('.export-dialog[open]') && !document.getElementById('view-edit')!.hidden), 'Export did not open over the editor');
    await paint(); mkdirSync(directory, {recursive:true});
    writeFileSync(path.join(directory, 'frontend-export-dialog.png'), (await window.webContents.capturePage()).toPNG());
    await key('Escape');
    expect(await run(() => !document.querySelector('.export-dialog[open]') && document.activeElement?.matches('[data-open-export]')), 'Export close/focus restoration failed');
    mkdirSync(directory, {recursive: true}); await paint();
    writeFileSync(path.join(directory, 'frontend-edit-redesign.png'), (await window.webContents.capturePage()).toPNG());
    window.setContentSize(1280, 720); await pause();
    const stickyHeader = await run(() => {
      scrollTo(0, document.documentElement.scrollHeight);
      return new Promise(resolve => requestAnimationFrame(() => resolve({scroll: scrollY, top: document.querySelector('.topbar')!.getBoundingClientRect().top})));
    });
    expect(stickyHeader.scroll === 0 && Math.abs(stickyHeader.top) <= 1, 'Window should not scroll: ' + JSON.stringify(stickyHeader));
    await run(() => scrollTo(0, 0)); await paint();
    // Default sizes and measured geometry at the required minimum desktop size.
    await run(() => { (document.querySelector('[data-reset-layout]') as HTMLButtonElement).click(); }); await pause(); await paint();
    const geometry = await run(() => {
      const library = document.querySelector('[data-panel-library]') as HTMLElement;
      return { separators: document.querySelectorAll('[role="separator"]').length, width: document.documentElement.scrollWidth,
        viewport: innerWidth, playbackBottom: document.querySelector('.playback-bar')!.getBoundingClientRect().bottom,
        height: innerHeight, documentHeight: document.documentElement.scrollHeight, timelineBottom: document.querySelector('[data-timeline]')!.getBoundingClientRect().bottom, library: library.clientHeight, portrait: document.querySelector('.portrait-canvas')!.getBoundingClientRect().height };
    });
    expect(geometry.separators === 2 && geometry.width <= geometry.viewport + 1, `Wide layout overflowed or dividers were missing: ${JSON.stringify(geometry)}`);
    expect(await run(() => document.querySelector('.playback-bar')!.getClientRects().length > 0), 'Edit playback controls are unavailable');
    expect(geometry.documentHeight <= geometry.height + 1 && geometry.timelineBottom <= geometry.height + 1, 'Editor must fit the window: ' + JSON.stringify(geometry));
    expect(geometry.portrait >= 150 && geometry.library >= 130, `Editor panes were too small: ${JSON.stringify(geometry)}`);
    const contrast = await run(() => {
      const style = getComputedStyle(document.documentElement);
      const luminance = (token: string) => {
        const hex = style.getPropertyValue(token).trim().replace('#', '');
        const values = [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255)
          .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
        return .2126 * values[0] + .7152 * values[1] + .0722 * values[2];
      };
      const pairs = [['--text', '--surface-panel'], ['--text-muted', '--surface-panel'], ['--text-muted', '--surface-hover'],
        ['--accent', '--surface-selected'], ['--accent-text', '--accent'], ['--success', '--surface-panel'], ['--warning', '--surface-panel']];
      return pairs.map(([text, background]) => { const a = luminance(text), b = luminance(background); return { text, background, ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) }; });
    });
    expect(contrast.every((sample: { ratio: number }) => sample.ratio >= 4.5), 'A design-token text pair failed AA contrast');
    await key('2', ['control']);
    expect(await run(() => !document.getElementById('view-voice')!.hidden), 'Script shortcut did not open the editor');
    await run(async () => {
      const until = Date.now() + 10000;
      while (document.querySelector('[data-script-counts]')?.textContent !== '5 paragraphs · 5 panels · 1 recognized words') {
        if (Date.now() > until) throw new Error('Saved script and recognition counts were not shown: ' + document.body.innerText);
        await new Promise(resolve => setTimeout(resolve, 25));
      }
    });
    await run(() => { (document.querySelector('[data-toggle-story]') as HTMLButtonElement).click(); });
    expect(await run(() => !document.getElementById('view-edit')!.hidden), 'Back to editor did not restore the workspace');
    await run(() => { (document.querySelector('[data-toggle-story]') as HTMLButtonElement).click(); });
    expect(await run(() => !document.getElementById('view-voice')!.hidden), 'Header story control did not open the script');
    await key('3', ['control']);
    expect(await run(() => !document.getElementById('view-edit')!.hidden), 'Ctrl+3 did not restore editing');
    await run(() => { (document.querySelector('[role="separator"]') as HTMLElement).focus(); });
    const before = await run(() => Number(document.querySelector('[role="separator"]')?.getAttribute('aria-valuenow')));
    await key('Right');
    const after = await run(() => Number(document.querySelector('[role="separator"]')?.getAttribute('aria-valuenow')));
    expect(after > before && await run(() => document.activeElement?.getAttribute('role') === 'separator'), 'Keyboard resizing lost focus or did not change width');
    await key('End');
    expect(await run(() => {
      const split = document.querySelector('[role="separator"]')!;
      return split.getAttribute('aria-valuenow') === split.getAttribute('aria-valuemax');
    }), 'Divider End exceeded its declared range');
    await key('Home');
    const position = await run(() => {
      const rect = document.querySelector('[role="separator"]')!.getBoundingClientRect(); return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + 60) };
    });
    window.webContents.sendInputEvent({ type: 'mouseMove', ...position });
    window.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...position });
    window.webContents.sendInputEvent({ type: 'mouseMove', button: 'left', x: position.x + 40, y: position.y });
    window.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, x: position.x + 40, y: position.y }); await pause();
    const persistedWidth = await run(() => Number(document.querySelector('[role="separator"]')?.getAttribute('aria-valuenow')));
    expect(persistedWidth > 180, 'Dragging the divider did not resize');
    await run(() => { (document.querySelector('[data-panel-library]') as HTMLElement).focus(); });
    await key('F6'); expect(await run(() => document.activeElement?.hasAttribute('data-preview-focus')), 'F6 did not move to preview');
    await key('F6'); expect(await run(() => document.activeElement?.hasAttribute('data-caption-focus')), 'F6 did not move to captions');
    await key('F6'); expect(await run(() => document.activeElement?.hasAttribute('data-inspector-focus')), 'F6 did not move to inspector');
    const focusStyle = await run(() => ({ focused: document.hasFocus(), matches: document.activeElement!.matches(':focus'),
      element: document.activeElement?.className, outline: getComputedStyle(document.activeElement!).outlineStyle }));
    expect(focusStyle.outline !== 'none', `Keyboard focus indicator was missing: ${JSON.stringify(focusStyle)}`);
    await run(() => { (document.querySelector('[data-panel-library]') as HTMLElement).focus(); });
    await key('Space'); expect(await run(() => !(document.querySelector('audio') as HTMLAudioElement).paused), 'Space did not play narration');
    await key('Space'); expect(await run(() => (document.querySelector('audio') as HTMLAudioElement).paused), 'Space did not pause narration');
    expect(await run(async () => {
      const api = (globalThis as unknown as { manhwa: import('./contracts').DesktopAPI }).manhwa;
      const id = document.querySelector('[data-project-id]')!.getAttribute('data-project-id')!;
      const revision = Number(document.querySelector('[data-project-revision]')!.getAttribute('data-project-revision'));
      const audio = document.querySelector('audio') as HTMLAudioElement;
      const url = audio.src;
      const page = await api.getPanelPage(id, 0);
      const panel = page.panels[0];
      const result = await api.editPanels(id, revision, { command: 'panel.duration', changes: { indices: [0], seconds: panel.endTime - panel.startTime } });
      return result.kind === 'opened' && result.project.revision === revision && audio.src === url && (await fetch(url, { method: 'HEAD' })).ok;
    }), 'An unchanged duration revoked the current narration');
    await run(() => { const trigger = document.querySelector('[data-project-rename]') as HTMLButtonElement; trigger.focus(); trigger.click(); });
    expect(await run(() => document.activeElement?.hasAttribute('data-project-name')), 'Rename input did not receive focus');
    await key('Space'); expect(await run(() => (document.querySelector('audio') as HTMLAudioElement).paused), 'Typing Space started playback');
    await key('Escape'); expect(await run(() => !document.querySelector('dialog[open]') && document.activeElement?.hasAttribute('data-project-rename')), 'Dialog did not restore trigger focus');
    await run(() => { const trigger = document.querySelector('[data-open-help]') as HTMLButtonElement; trigger.focus(); trigger.click(); });
    for (let i = 0; i < 6; i++) await key('Tab');
    expect(await run(() => !!document.activeElement?.closest('dialog[open]')), 'Dialog Tab escaped its focus trap');
    await key('Escape'); expect(await run(() => document.activeElement?.hasAttribute('data-open-help')), 'Help did not return focus');
    // Real save shortcuts still use the authoritative backend while navigating the new UI.
    await run(() => { const trigger = document.querySelector('[data-project-rename]') as HTMLButtonElement; trigger.focus(); trigger.click(); }); await pause();
    await run(() => {
      const input = document.querySelector('[data-project-name]') as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Layout saved'); input.dispatchEvent(new Event('input', { bubbles: true })); });
    await pause(); await run(() => { (document.querySelector('[data-apply-name]') as HTMLButtonElement).click(); }); await pause();
    await run(async () => {
      const until = Date.now() + 5000;
      while (!document.activeElement?.hasAttribute('data-project-rename')) {
        if (Date.now() > until) throw new Error('Accepted rename did not restore trigger focus');
        await new Promise(resolve => setTimeout(resolve, 25));
      }
    });
    await key('s', ['control']);
    await run(async () => {
      const until = Date.now() + 10000;
      while (document.querySelector('[data-save-state]')?.getAttribute('data-save-state') !== 'saved'
          || document.querySelector('h1')?.textContent !== 'Layout saved'
          || (document.querySelector('[data-project-save]') as HTMLButtonElement).disabled) {
        if (Date.now() > until) throw new Error('Save shortcut did not complete: ' + document.body.innerText);
        await new Promise(resolve => setTimeout(resolve, 25));
      }
    });
    window.webContents.reload(); await pause();
    await run(async () => {
      const until = Date.now() + 10000;
      while (document.querySelector('[data-service-state]')?.getAttribute('data-service-state') !== 'ready') {
        if (Date.now() > until) throw new Error('Reload did not start'); await new Promise(resolve => setTimeout(resolve, 25));
      }
      (document.querySelector('[data-open-project]') as HTMLButtonElement).click();
      while (!document.querySelector('[role="separator"]')) { if (Date.now() > until) throw new Error('Reopen failed'); await new Promise(resolve => setTimeout(resolve, 25)); }
    });
    expect(await run(() => Number(document.querySelector('[role="separator"]')?.getAttribute('aria-valuenow'))) === persistedWidth, 'Pane preference was not restored');
    mkdirSync(directory, { recursive: true });
    const scales: unknown[] = [];
    for (const zoom of [1, 1.25, 1.5, 2]) {
      window.webContents.setZoomFactor(zoom); await pause(); await paint();
      const sample = await run(() => ({ width: innerWidth, height: innerHeight, documentWidth: document.documentElement.scrollWidth,
        documentHeight: document.documentElement.scrollHeight, timelineBottom: document.querySelector('[data-timeline]')!.getBoundingClientRect().bottom, compact: !!document.querySelector('[data-compact-view]'), drawer: !!document.querySelector('[data-open-inspector]'),
        previewWidth: document.querySelector('[data-preview-focus]')!.getBoundingClientRect().width }));
      expect(sample.documentHeight <= sample.height + 1 && sample.timelineBottom <= sample.height + 1, `Window overflowed at zoom ${zoom}: ${JSON.stringify(sample)}`);
      expect(sample.documentWidth <= sample.width + 1, `Horizontal overflow at zoom ${zoom}: ${JSON.stringify(sample)}`);
      if (zoom > 1) {
        expect(sample.drawer, 'Inspector drawer trigger missing at a scaled width: ' + JSON.stringify({zoom, ...sample, media: await run(() => ({wide: matchMedia('(min-width: 1100px)').matches, grid: document.querySelector('[data-workspace]')?.className}))}));
        await run(() => { const button = document.querySelector('[data-open-inspector]') as HTMLButtonElement; button.focus(); button.click(); }); await pause();
        expect(await run(() => {
          const dialog = document.querySelector('dialog[open]')!; const rect = dialog.getBoundingClientRect();
          return dialog.contains(document.activeElement) && rect.left >= 0 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1;
        }), 'Inspector drawer overflowed or lacked focus');
        await key('Escape'); expect(await run(() => document.activeElement?.hasAttribute('data-open-inspector')), 'Inspector did not return focus');
      }
      if (sample.compact) {
        await run(() => { (document.querySelector('[data-compact-view="panels"]') as HTMLButtonElement).click(); }); await pause();
        expect(await run(() => (document.querySelector('[data-panel-library]') as HTMLElement).getClientRects().length > 0 && !document.querySelector('[data-preview-focus]')!.getClientRects().length), 'Single-workspace panel view failed');
        await run(() => { (document.querySelector('[data-compact-view="preview"]') as HTMLButtonElement).click(); }); await pause();
      }
      await run(() => scrollTo(0, 0));
      await paint();
      writeFileSync(path.join(directory, `frontend-layout-${zoom * 100}.png`), (await window.webContents.capturePage()).toPNG());
      scales.push({ zoom, ...sample });
    }
    window.webContents.setZoomFactor(1); window.setContentSize(640, 480); await pause();
    const smallWindow = await run(() => ({ width: innerWidth, height: innerHeight, documentWidth: document.documentElement.scrollWidth,
      documentHeight: document.documentElement.scrollHeight, timelineBottom: document.querySelector('[data-timeline]')!.getBoundingClientRect().bottom, compact: !!document.querySelector('[data-compact-view]'), drawer: !!document.querySelector('[data-open-inspector]') }));
    expect(smallWindow.compact && smallWindow.drawer && smallWindow.documentWidth <= smallWindow.width + 1, 'Actual compact desktop window was not usable');
    await paint(); writeFileSync(path.join(directory, 'frontend-layout-small-window.png'), (await window.webContents.capturePage()).toPNG());
    window.setContentSize(1280, 720);
    window.webContents.setZoomFactor(1); await pause();
    window.webContents.debugger.attach('1.3');
    try {
      await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      expect(await run(() => matchMedia('(prefers-reduced-motion: reduce)').matches && getComputedStyle(document.querySelector('button')!).transitionDuration === '0s'), 'Reduced-motion preferences were not respected');
      await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
    } finally { window.webContents.debugger.detach(); }
    await run(async () => {
      (document.querySelector('[data-open-project]') as HTMLButtonElement).click();
      const until = Date.now() + 10000;
      while (document.querySelector('h1')?.textContent !== 'Empty layout') { if (Date.now() > until) throw new Error('Empty project did not open'); await new Promise(resolve => setTimeout(resolve, 25)); }
      if (!document.body.innerText.includes('No panels to preview')) throw new Error('Empty guidance missing');
      (document.querySelector('[data-open-project]') as HTMLButtonElement).click();
      while (document.querySelector('h1')?.textContent !== 'Missing layout') { if (Date.now() > until) throw new Error('Missing project did not open'); await new Promise(resolve => setTimeout(resolve, 25)); }
      document.dispatchEvent(new KeyboardEvent('keydown', {key: '3', ctrlKey: true, bubbles: true}));
      if (!document.body.innerText.includes('missing.png')) throw new Error('Checklist did not reveal the affected source');
    });
    return { compactHeader, exportDialog: true, editLayout, stageAudio, stickyHeader, geometry, scales, smallWindow, contrast, reducedMotion: true, workflowKeyboard: true, keyboardAndPointerResize: true, preferencesRestored: true,
      paneFocus: true, dialogFocusAndTrap: true, spacePlayback: true, unchangedEditPreservesNarration: true, textShortcutsProtected: true, saveShortcut: true,
      compactWorkspace: true, emptyAndMissingGuidance: true, scalingMethod: 'Chromium browser zoom at 1280 × 720 content size; native Windows DPI/user testing remains outstanding' };
  } finally {
    await window.webContents.executeJavaScript(`localStorage.${preference === null ? 'removeItem' : 'setItem'}('manhwa.workspace.v2'${preference === null ? '' : ', ' + JSON.stringify(preference)})`);
  }
}
