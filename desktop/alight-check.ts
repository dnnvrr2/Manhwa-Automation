import type { BrowserWindow } from 'electron';
import type { DesktopAPI } from './contracts';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

/** Explicit integration check against an owned native project with generated cards. */
export async function runAlightCheck(window: BrowserWindow, directory: string) {
  const result = await window.webContents.executeJavaScript(`(${(async function () {
    const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
    const api = (window as unknown as { manhwa: DesktopAPI }).manhwa;
    async function wait(predicate: () => boolean) {
      const end = Date.now()+20000;
      while (!predicate()) { if (Date.now()>end) throw new Error('Effect UI timed out: '+document.body.innerText.slice(-2000)); await sleep(20); }
    }
    const canvas = () => document.querySelector('[data-preview-clock]') as HTMLElement;
    await wait(() => !!canvas()?.dataset.effectTime);
    const pid = document.querySelector('[data-project-id]')!.getAttribute('data-project-id')!;
    const page = await api.getPreviewPage(pid,0,0,0);
    const seekPanel = (index: number) => (document.querySelectorAll('.timeline-image-block')[index] as HTMLElement).click();
    seekPanel(1);
    await wait(() => Number(canvas().dataset.previewPanel)===1);
    const boundary = Number(canvas().dataset.effectTime);
    if (boundary !== page.timings[1][1]) throw new Error('Panel boundary uses inconsistent project time');
    seekPanel(0); await wait(() => Number(canvas().dataset.effectTime)===0);
    const play = document.querySelector('[aria-label="Play preview"]') as HTMLButtonElement;
    play.click();
    const samples: { clock: number; sample: number; ms: number; delivered: number }[] = [];
    let last = -1, wrapped = false, previousClock = 0;
    const start = performance.now();
    while (performance.now()-start < 4500) {
      const c = canvas(), clock=Number(c.dataset.previewClock), sample=Number(c.dataset.effectTime);
      if (clock<previousClock-.25) wrapped=true;
      previousClock=clock;
      if (Number.isFinite(sample) && sample!==last) { samples.push({clock,sample,ms:Number(c.dataset.effectRenderMs),delivered:performance.now()-start});last=sample; }
      await sleep(10);
    }
    (document.querySelector('[aria-label="Pause preview"]') as HTMLButtonElement).click();
    const elapsed=performance.now()-start;
    if (samples.length<10 || !wrapped) throw new Error('Playback did not deliver frames and loop: '+JSON.stringify({samples,wrapped,duration:page.duration,body:document.body.innerText.slice(-500)}));
    const quality = document.querySelector('[aria-label="Effect preview resolution"]') as HTMLSelectElement;
    const qualityTimings: Record<string,number> = {};
    for (const size of [360,720,180]) {
      const before = (document.querySelector('[data-panel-preview]') as HTMLImageElement).src;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value')!.set!.call(quality,String(size));
      quality.dispatchEvent(new Event('change',{bubbles:true}));
      await wait(() => (document.querySelector('[data-panel-preview]') as HTMLImageElement)?.src !== before && !!canvas()?.dataset.effectTime);
      qualityTimings[String(size)]=Number(canvas().dataset.effectRenderMs);
    }
    // Latest request replaces pending work; no renderer supplied media path.
    await api.getEffectFrame(pid,0,{requestId:'obsolete-ui',seconds:0,size:720,action:'render'});
    const latest = {requestId:'latest-ui',seconds:page.timings[1][1],size:180 as const,action:'render' as const};
    let frame = await api.getEffectFrame(pid,0,latest);
    while(frame.state==='pending') { await sleep(15);frame=await api.getEffectFrame(pid,0,{...latest,action:'status'}); }
    if(frame.state!=='ready'||frame.requestId!=='latest-ui'||frame.panel!==1||!frame.mediaUrl?.startsWith('manhwa-media:')) throw new Error('Latest frame not delivered');
    const response = await fetch(frame.mediaUrl); if(!response.ok) throw new Error('Approved effect media unavailable');
    await api.getEffectFrame(pid,0,{...latest,action:'cancel'});
    return { samples, deliveredFPS:samples.length/(elapsed/1000), loopVerified:wrapped, boundary, qualityTimings,
      approvedMedia:true, latestRequestWins:true, nodeExposed:typeof (window as unknown as { require?: unknown }).require!=='undefined' };
  }).toString()})()`);
  writeFileSync(path.join(directory, 'alight-electron-check.json'), JSON.stringify(result,null,2));
  writeFileSync(path.join(directory, 'alight-electron.png'), (await window.webContents.capturePage()).toPNG());
  return result;
}
