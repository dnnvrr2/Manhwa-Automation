import type { BrowserWindow } from 'electron';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

// Explicit hidden fixture only; normal editing does not force accessibility.
export async function runAccessibilityCheck(window: BrowserWindow, directory: string): Promise<Record<string, unknown>> {
  window.webContents.setZoomFactor(1);
  window.setContentSize(1280, 720);
  const run = <T>(fn: (...args: any[]) => T, ...args: unknown[]): Promise<Awaited<T>> => window.webContents.executeJavaScript(`(${fn.toString()})(...${JSON.stringify(args)})`);
  const pause = () => new Promise(r => setTimeout(r, 150));
  const results: Record<string, unknown>[] = [];
  await run(async () => {
    (document.querySelector('[data-open-project]') as HTMLButtonElement).click();
    const until = Date.now() + 15000;
    while (!['Layout check', 'Layout saved'].includes(document.querySelector('h1')?.textContent ?? '') || document.querySelector('[data-playback-state]')?.getAttribute('data-playback-state') !== 'ready') {
      if (Date.now() > until) throw new Error('Representative accessibility fixture did not load');
      await new Promise(r => setTimeout(r, 50));
    }
  });
  window.webContents.debugger.attach('1.3');
  try {
    await window.webContents.debugger.sendCommand('Accessibility.enable');
    for (const stage of ['import', 'voice', 'edit', 'export']) {
      await run((stage: string) => document.getElementById('stage-' + stage)!.click(), stage);
      if (stage === 'edit') await run(() => { (document.querySelector('.panel-organize') as HTMLDetailsElement).open = true; });
      await pause();
      const tree = await window.webContents.debugger.sendCommand('Accessibility.getFullAXTree');
      const interactive = tree.nodes.filter((n: any) => !n.ignored && ['button', 'textbox', 'combobox', 'slider', 'checkbox', 'tab', 'separator', 'listbox', 'option'].includes(n.role?.value));
      const unnamed = interactive.filter((n: any) => !n.name?.value?.trim()).map((n: any) => ({ role: n.role.value, backendDOMNodeId: n.backendDOMNodeId }));
      if (unnamed.length) throw new Error('Unnamed accessible controls in ' + stage + ': ' + JSON.stringify(unnamed));
      const tabs = interactive.filter((n: any) => n.role.value === 'tab').map((n: any) => n.name.value);
      if (tabs.length !== 4) throw new Error('Workflow tabs are missing from the accessibility tree.');
      const selectedTabs = interactive.filter((n: any) => n.role.value === 'tab' && n.properties?.some((p: any) => p.name === 'selected' && p.value?.value === true));
      if (selectedTabs.length !== 1) throw new Error('The selected workflow tab is not exposed to accessibility.');
      results.push({ stage, namedControls: interactive.length, workflowTabs: tabs, selectedTab: selectedTabs[0].name.value });
      writeFileSync(path.join(directory, `accessibility-${stage}.json`), JSON.stringify(tree, null, 2));
    }
    await run(() => (document.querySelector('[data-open-help]') as HTMLButtonElement).click()); await pause();
    const help = await window.webContents.debugger.sendCommand('Accessibility.getFullAXTree');
    if (!help.nodes.some((n: any) => !n.ignored && n.role?.value === 'dialog' && n.name?.value === 'Workspace help')) throw new Error('Help dialog has no accessible name.');
    await run(() => (document.querySelector('dialog button') as HTMLButtonElement).click());
  } finally { window.webContents.debugger.detach(); }
  const metrics = await run(() => ({ devicePixelRatio, zoom: 1, viewport: [innerWidth, innerHeight] }));
  return { accessibilityTree: results, helpDialogNamed: true, metrics, screenReaderUserTested: false, actualWindowsDisplayScalingChanged: false };
}
