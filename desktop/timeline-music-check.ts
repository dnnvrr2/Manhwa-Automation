import type { BrowserWindow } from 'electron';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

export async function runTimelineMusicCheck(window: BrowserWindow, directory: string) {
  const result = await window.webContents.executeJavaScript(`(${(async function () {
    const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
    async function wait(test: () => boolean, label: string) {
      const deadline = Date.now()+20000;
      while(!test()) { if(Date.now()>deadline) throw new Error(label+': '+document.body.innerText.slice(-1500)); await sleep(30); }
    }
    const click = (selector: string) => {
      const button=document.querySelector<HTMLButtonElement>(selector);
      if(!button||button.disabled) throw new Error('Missing/disabled '+selector);button.click();
    };
    const revision = () => Number(document.querySelector('[data-project-revision]')?.getAttribute('data-project-revision'));
    await wait(()=>!!document.querySelector('[data-timeline-add-music]'),'Timeline ready');
    const initial=revision();
    click('[data-timeline-add-music]'); // First owned picker response is cancellation.
    await sleep(200);
    if(revision()!==initial||document.querySelector('[data-timeline-music-clip]')) throw new Error('Picker cancel changed the project');
    click('[data-timeline-add-music]'); // Second response selects the generated local WAV.
    await wait(()=>!!document.querySelector('[data-timeline-music-clip]') && !!document.querySelector('[data-inspector-music]') && !(document.querySelector('[data-music-volume]') as HTMLInputElement)?.disabled,'Music added');
    const settingsTab=document.querySelector<HTMLElement>('[data-inspector-music]');
    if(settingsTab && !settingsTab.contains(document.querySelector('[data-music-volume]'))) throw new Error('Music settings are outside the Inspector Music tab');
    const clip=document.querySelector<HTMLElement>('[data-timeline-music-clip]')!;
    if(!clip.textContent?.trim()) throw new Error('Music clip title missing');
    if((document.querySelector('#view-edit') as HTMLElement).hidden) throw new Error('Music left the editor');
    const beforeSelect=revision();
    click('[data-timeline-music-clip]');
    await wait(()=>!!document.querySelector('[data-inspector-music]'),'Select music clip');
    if(revision()!==beforeSelect) throw new Error('Selecting music created an image marker');
    const level=document.querySelector<HTMLInputElement>('[data-music-volume]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(level,'25');
    level.dispatchEvent(new Event('input',{bubbles:true}));
    await wait(()=>!(document.querySelector('[data-apply-audio-settings]') as HTMLButtonElement).disabled,'Volume draft');
    click('[data-apply-audio-settings]');
    await wait(()=>revision()>beforeSelect && !(document.querySelector('[data-music-volume]') as HTMLInputElement).disabled,'Apply music settings');
    if(level.value!=='25') throw new Error('Music settings were lost');
    click('[aria-label="Play preview"]');
    await sleep(450);
    const audio=document.querySelector<HTMLAudioElement>('[data-timeline] audio')!;
    if(audio.paused||Math.abs(audio.volume-.25)>.01) throw new Error('Timeline does not play applied music level');
    click('[aria-label="Pause preview"]');
    await sleep(100);
    if(!audio.paused) throw new Error('Timeline music kept playing after pause');
    click('[data-timeline-music-clip]');
    return { plusPicker:true, cancelledPickerUnchanged:true, musicInspectorTab:!!settingsTab, clipSelectionOpensSettings:true, selectionDoesNotEditMarkers:true,
      appliedSettings:true, musicPlayback:true, pauseStopsMusic:true, editorPreserved:true };
  }).toString()})()`);
  writeFileSync(path.join(directory,'timeline-music-check.json'),JSON.stringify(result,null,2));
  await window.webContents.executeJavaScript(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  writeFileSync(path.join(directory,'timeline-music-settings.png'),(await window.webContents.capturePage()).toPNG());
  await window.webContents.executeJavaScript(`(async () => { document.querySelector('[data-timeline]').scrollIntoView({block:'end'}); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); })()`);
  writeFileSync(path.join(directory,'timeline-music-clip.png'),(await window.webContents.capturePage()).toPNG());
  return result;
}
