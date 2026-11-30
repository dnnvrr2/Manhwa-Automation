import type { BrowserWindow } from 'electron';
import type { MusicListener } from './music-listener';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
export async function runMusicDownloadCheck(window:BrowserWindow,directory:string,listener:MusicListener){
  const result=await window.webContents.executeJavaScript(`(${(async function(){
    const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
    async function wait(test:()=>boolean,label:string,timeout=20000){const end=Date.now()+timeout;while(!test()){if(Date.now()>end)throw new Error(label+': '+document.body.innerText.slice(-1200));await sleep(30);}}
    function click(selector:string){const button=document.querySelector<HTMLButtonElement>(selector);if(!button||button.disabled)throw new Error('Missing/disabled '+selector);button.click();}
    const revision=()=>Number(document.querySelector('[data-project-revision]')?.getAttribute('data-project-revision'));
    click('[data-toggle-story]');
    await wait(()=>!!document.querySelector('[data-inspector-music] [data-music-download-url]'),'Downloads integrated in Inspector Music tab');
    const field=document.querySelector<HTMLInputElement>('[data-music-download-url]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,'https://www.youtube.com/watch?v=aqz-KE-bpKQ');field.dispatchEvent(new Event('input',{bubbles:true}));
    await wait(()=>!(document.querySelector('[data-music-download-start]') as HTMLButtonElement).disabled,'URL input ready');
    return {before:revision()};
  }).toString()})()`);
  const initialLibrary=await window.webContents.executeJavaScript('window.manhwa.musicAction("music.library.list",{offset:0,limit:40})');
  await window.webContents.executeJavaScript('document.querySelector("[data-music-listen]").click()');
  const listenerDeadline=Date.now()+20000;
  while(!listener.window||listener.window.webContents.isLoading()){if(Date.now()>listenerDeadline)throw new Error('Streaming player did not load');await new Promise(resolve=>setTimeout(resolve,50));}
  const player=listener.window;
  const playbackDeadline=Date.now()+30000;
  let playback:any;
  do {
    playback=await player.webContents.executeJavaScript(`({duration:document.querySelector('video')?.duration,time:document.querySelector('video')?.currentTime,paused:document.querySelector('video')?.paused,bridgeExposed:typeof window.manhwa!=='undefined'||typeof window.require!=='undefined',text:document.body.innerText.slice(0,400)})`);
    if(playback.duration>0 && playback.time>.25 && !playback.paused)break;
    await player.webContents.executeJavaScript(`document.querySelector('video')?.play().catch(()=>undefined)`,true);
    await new Promise(resolve=>setTimeout(resolve,250));
  } while(Date.now()<playbackDeadline);
  writeFileSync(path.join(directory,'music-listen-player.png'),(await player.webContents.capturePage()).toPNG());
  if(!(playback.duration>0&&playback.time>.25&&!playback.paused)||playback.bridgeExposed)throw new Error('Full streaming playback failed: '+JSON.stringify(playback));
  const afterLibrary=await window.webContents.executeJavaScript('window.manhwa.musicAction("music.library.list",{offset:0,limit:40})');
  if(JSON.stringify(initialLibrary)!==JSON.stringify(afterLibrary))throw new Error('Listening changed the download library');
  const choiceResult=await window.webContents.executeJavaScript(`(${(async function(){
    const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
    async function wait(test:()=>boolean,label:string,timeout=20000){const end=Date.now()+timeout;while(!test()){if(Date.now()>end)throw new Error(label);await sleep(30);}}
    const revision=()=>Number(document.querySelector('[data-project-revision]')?.getAttribute('data-project-revision'));
    const click=(selector:string)=>(document.querySelector(selector) as HTMLButtonElement).click();
    const search=document.querySelector<HTMLInputElement>('.music-search input')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(search,'Blender');search.dispatchEvent(new Event('input',{bubbles:true}));
    await sleep(50);(Array.from(document.querySelectorAll('button')).find(button=>button.textContent==='Search YouTube') as HTMLButtonElement).click();
    await wait(()=>!!document.querySelector('[data-download-recording]'),'API candidate rows');
    const before=revision();click('[data-download-recording]');
    await wait(()=>revision()>before&&!!document.querySelector('[data-timeline-music-clip]'),'Chosen recording auto-imported',90000);
    await wait(()=>document.querySelector('[data-music-choice-status]')?.textContent==='Music added to the timeline.','Automatic choice status');
    document.querySelector<HTMLButtonElement>('[aria-label="Close Music settings"]')?.click();
    click('[aria-label="Play preview"]');await sleep(450);
    const audio=document.querySelector<HTMLAudioElement>('[data-timeline] audio')!;
    if(!audio||audio.paused||!audio.currentSrc.startsWith('manhwa-media:'))throw new Error('Downloaded audio did not play through approved media');
    click('[aria-label="Pause preview"]');
    click('[data-timeline-music-clip]');
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    document.querySelector('[data-music-downloads]')!.scrollIntoView({block:'center'});
    return {apiCandidateChoice:true,automaticTimelineImport:true,approvedAudioPlayback:true,clipOpensSettings:true};
  }).toString()})()`);
  await window.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  if(listener.window&&!listener.window.isDestroyed())throw new Error('Choosing music did not stop streaming');
  const details={...result,...choiceResult,usedCachedDownload:initialLibrary.items.some((asset:{videoId:string})=>asset.videoId==='aqz-KE-bpKQ'),streamingFullDuration:playback.duration,streamingWithoutLibraryDownload:true,remotePlayerIsolated:true};
  writeFileSync(path.join(directory,'music-download-check.json'),JSON.stringify(details,null,2));
  writeFileSync(path.join(directory,'music-download-check.png'),(await window.webContents.capturePage()).toPNG());
  return details;
}
