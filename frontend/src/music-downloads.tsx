import { useEffect, useRef, useState } from 'react';
import { isMusicDownloadJob, isMusicLibraryPage, type MusicAsset, type MusicDownloadJob } from '../../desktop/contracts';
import { Button, Notice } from './ui';
import { MusicChoice } from '../../desktop/music-choice';

const terminal = (job: MusicDownloadJob) => ['ready','error','cancelled'].includes(job.state);
export function MusicDownloads({ projectId, revision, disabled, useAsset, listen, request, consumed }: {
  projectId:string; revision:number; disabled:boolean; useAsset:(id:string)=>Promise<boolean>; listen:(url:string)=>Promise<void>;
  request?:{url:string; nonce:number;autoUse?:boolean;projectId:string;revision:number}; consumed:()=>void;
}) {
  const [url,setUrl]=useState(''), [jobs,setJobs]=useState<MusicDownloadJob[]>([]), [assets,setAssets]=useState<MusicAsset[]>([]);
  const [error,setError]=useState(''), [busy,setBusy]=useState(false), [using,setUsing]=useState('');
  const current=useRef(jobs);current.current=jobs;
  const alive=useRef(true);
  const choice=useRef(new MusicChoice());
  const context=useRef({projectId,revision,disabled});context.current={projectId,revision,disabled};
  const useCurrentAsset=useRef(useAsset);useCurrentAsset.current=useAsset;
  const usingRef=useRef(false);
  const [selectionMessage,setSelectionMessage]=useState('');
  useEffect(()=>{choice.current.clear();setSelectionMessage('');},[projectId]);
  const call=(command:string,params:Record<string,unknown>)=>window.manhwa!.musicAction(command,params);
  async function library() {
    const page=await call('music.library.list',{offset:0,limit:40});
    if(!isMusicLibraryPage(page)) throw new Error('Downloaded music could not be read.');
    if(alive.current)setAssets(page.items);
  }
  async function applyReady(job:MusicDownloadJob) {
    if(!alive.current)return;
    const target=context.current;
    const wasChosen=choice.current.has(job.jobId);
    if(!choice.current.take(job.jobId,target.projectId,target.revision,target.disabled||usingRef.current)) {
      if(wasChosen)setSelectionMessage('Music is saved. Use in timeline when the project is ready.');
      return;
    }
    usingRef.current=true;setUsing(job.assetId);
    try { const applied=await useCurrentAsset.current(job.assetId);if(alive.current)setSelectionMessage(applied?'Music added to the timeline.':'Music is saved. Use in timeline when the project is ready.'); }
    catch(reason){if(alive.current)setError(String(reason).replace(/^Error: /,''));}
    finally{usingRef.current=false;if(alive.current)setUsing('');}
  }
  async function start(value:string,autoUse=false,selectedAt?:{projectId:string;revision:number}) {
    const target=selectedAt??context.current;
    const token=autoUse?choice.current.select(target.projectId,target.revision):undefined;
    setBusy(true);setError('');
    if(autoUse){setSelectionMessage('Downloading your chosen music…');await window.manhwa!.musicAction('music.listen.stop',{}).catch(()=>undefined);}
    try {
      const job=await call('music.download.start',{url:value});
      if(!isMusicDownloadJob(job))throw new Error('Invalid music download state.');
      if(token!==undefined)choice.current.track(token,job.jobId);
      if(alive.current)setJobs(rows=>[job,...rows.filter(row=>row.jobId!==job.jobId)].slice(0,24));
      if(job.state==='ready'){await library();await applyReady(job);}
    } catch(reason){if(alive.current)setError(String(reason).replace(/^Error: /,''));}
    finally{if(alive.current)setBusy(false);}
  }
  useEffect(()=>{if(request){void start(request.url,request.autoUse,request);consumed();}},[request?.nonce]);
  useEffect(()=>{
    alive.current=true;let timer:ReturnType<typeof setTimeout>;
    void library().catch(reason=>{if(alive.current)setError(String(reason));});
    async function poll(){
      try{
        for(const old of current.current.filter(job=>!terminal(job))){
          const job=await call('music.download.status',{jobId:old.jobId});
          if(!alive.current)return;
          if(!isMusicDownloadJob(job))throw new Error('Invalid music download state.');
          setJobs(rows=>rows.map(row=>row.jobId===job.jobId?job:row));
          if(job.state==='ready'){await library();await applyReady(job);}
        }
      }catch(reason){if(alive.current)setError(String(reason).replace(/^Error: /,''));}
      if(alive.current)timer=setTimeout(()=>void poll(),500);
    }
    timer=setTimeout(()=>void poll(),500);
    return()=>{alive.current=false;choice.current.clear();clearTimeout(timer);};
  },[]);
  async function jobAction(job:MusicDownloadJob,action:'cancel'|'retry'){
    const target=context.current;
    const token=action==='retry'?choice.current.select(target.projectId,target.revision):undefined;
    if(action==='cancel'){choice.current.cancel(job.jobId);setSelectionMessage('Music choice cancelled.');}
    try{
      const result=await call(`music.download.${action}`,{jobId:job.jobId});
      if(!isMusicDownloadJob(result))throw new Error('Invalid music download state.');
      if(token!==undefined)choice.current.track(token,result.jobId);
      setJobs(rows=>[result,...rows.filter(row=>row.jobId!==job.jobId&&row.jobId!==result.jobId)].slice(0,24));
      if(result.state==='ready'){await library();await applyReady(result);}
    }catch(reason){setError(String(reason).replace(/^Error: /,''));}
  }
  return <section className="music-downloads" data-music-downloads>
    <h3>Download music</h3>
    <div className="story-actions"><label>YouTube link or video ID<input data-music-download-url value={url} maxLength={2048} placeholder="https://www.youtube.com/watch?v=…" onChange={e=>setUrl(e.target.value)} /></label>
      <Button variant="secondary" data-music-listen disabled={!url.trim()} onClick={()=>void listen(url.trim())}>Listen full</Button>
      <Button data-music-download-start disabled={disabled||busy||!url.trim()} onClick={()=>void start(url.trim(),true)}>Choose music</Button></div>
    <p className="hint">Listen streams the full recording in a YouTube player. Choose music downloads and adds it to this timeline.</p>
    {selectionMessage&&<p role="status" data-music-choice-status>{selectionMessage}</p>}
    {error&&<Notice tone="error" title="Music download could not finish">{error}</Notice>}
    {jobs.map(job=><article className="music-download-job" key={job.jobId} data-music-download-state={job.state}>
      <div><strong>{job.message}</strong><span>{job.videoId}{job.percent===null?'':` · ${job.percent}%`}</span></div>
      {!terminal(job)&&<><progress max={100} value={job.percent??undefined}/><Button variant="secondary" disabled={job.state==='cancelling'} onClick={()=>void jobAction(job,'cancel')}>Cancel download</Button></>}
      {['error','cancelled'].includes(job.state)&&<Button variant="secondary" onClick={()=>void jobAction(job,'retry')}>Retry download</Button>}
    </article>)}
    {assets.length>0&&<><h4>Downloaded music</h4>{assets.map(asset=><article className="music-candidate" key={asset.assetId}>
      <div><strong>{asset.title||`Recording ${asset.videoId}`}</strong><span>{Math.floor(asset.durationSeconds/60)}:{String(Math.floor(asset.durationSeconds%60)).padStart(2,'0')} · MP3</span></div>
      <Button data-use-downloaded-music disabled={disabled||!!using} onClick={()=>{choice.current.clear();usingRef.current=true;setUsing(asset.assetId);void useCurrentAsset.current(asset.assetId).catch(reason=>setError(String(reason))).finally(()=>{usingRef.current=false;setUsing('');});}}>Use in timeline</Button>
    </article>)}</>}
  </section>;
}
