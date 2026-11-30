import { useEffect, useState } from 'react';
import type { ProjectSummary } from '../../desktop/contracts';
import { Button, Notice } from './ui';
import { MusicDownloads } from './music-downloads';

type Video = { videoId:string; title:string; channelTitle:string; channelId:string; publishedAt:string; thumbnailUrl:string; durationSeconds:number; live:boolean; url:string };
type Playlist = { playlistId:string; title:string; channelTitle:string; thumbnailUrl:string; url:string };
const CHART = 'https://charts.youtube.com/charts/TopShortsSongs/global/daily';
const CHANNEL = 'UCrKZcyOJVWnJ60zM1XWllNw';

export function MusicLibrary({ project, active=true, disabled=false, useAsset }: { project:ProjectSummary; active?:boolean; disabled?:boolean; useAsset:(id:string)=>Promise<boolean> }) {
  const [downloadRequest,setDownloadRequest]=useState<{url:string;nonce:number;autoUse:boolean;projectId:string;revision:number}>();
  const [apiKey,setApiKey]=useState(''); const [configured,setConfigured]=useState(false); const [query,setQuery]=useState('');
  const [channelOnly,setChannelOnly]=useState(false); const [videos,setVideos]=useState<Video[]>([]); const [playlists,setPlaylists]=useState<Playlist[]>([]);
  const [playlistItems,setPlaylistItems]=useState<Video[]>([]); const [error,setError]=useState(''); const [busy,setBusy]=useState(false);
  async function call(command:string,params:Record<string,unknown>={}) { return window.manhwa!.musicAction(command,params) as Promise<Record<string,unknown>>; }
  useEffect(()=>{void call('music.api-key.status').then(v=>setConfigured(v.configured===true)).catch(e=>setError(String(e)));},[]);
  async function saveKey(){setBusy(true);setError('');try{const result=await call('music.api-key.save',{apiKey});setConfigured(result.configured===true);setApiKey('');}catch(e){setError(String(e).replace(/^Error: /,''));}finally{setBusy(false);}}
  async function search(){setBusy(true);setError('');setVideos([]);try{const result=await call('music.catalog.search',{query,channelOnly});setVideos(Array.isArray(result.items)?result.items as unknown as Video[]:[]);}catch(e){setError(String(e).replace(/^Error: /,''));}finally{setBusy(false);}}
  async function loadPlaylists(){setBusy(true);setError('');try{const result=await call('music.catalog.playlists');setPlaylists(Array.isArray(result.items)?result.items as unknown as Playlist[]:[]);}catch(e){setError(String(e).replace(/^Error: /,''));}finally{setBusy(false);}}
  async function loadPlaylist(id:string){setBusy(true);setError('');try{const result=await call('music.catalog.playlist',{playlistId:id});setPlaylistItems(Array.isArray(result.items)?result.items as unknown as Video[]:[]);}catch(e){setError(String(e).replace(/^Error: /,''));}finally{setBusy(false);}}
  async function open(url:string){try{await call('music.open',{url});}catch(e){setError(String(e).replace(/^Error: /,''));}}
  useEffect(()=>{if(!active)void call('music.listen.stop').catch(()=>undefined);return()=>{void call('music.listen.stop').catch(()=>undefined);};},[active,project.projectId]);
  async function listen(url:string){try{await call('music.listen',{url});}catch(reason){setError(String(reason).replace(/^Error: /,''));}}
  async function choose(url:string){await call('music.listen.stop').catch(()=>undefined);setDownloadRequest({url,nonce:Date.now(),autoUse:true,projectId:project.projectId,revision:project.revision});}
  async function useChosenAsset(id:string){await call('music.listen.stop').catch(()=>undefined);return useAsset(id);}
  const libraryNote = <p className="hint">Listen to a recording first, then choose it to download and add it to the timeline. You can also choose a local music file above.</p>;
  const videoRows=(rows:Video[])=>rows.map(video=><article className="music-candidate" key={video.videoId}>
    <div><strong>{video.title}</strong><span>{video.channelTitle}{video.durationSeconds?` · ${Math.floor(video.durationSeconds/60)}:${String(video.durationSeconds%60).padStart(2,'0')}`:''}{video.live?' · Live stream':''}</span></div>
    <Button variant="secondary" disabled={busy} onClick={()=>void listen(video.url)}>Listen full</Button>
    <Button data-download-recording disabled={busy||disabled||video.live} onClick={()=>void choose(video.url)}>Choose music</Button>
  </article>);
  return <section className="story-card music-library" data-music-library data-project-id={project.projectId} aria-label="YouTube music discovery">
      <div className="story-heading"><div><h3>Find a recording</h3><p className="hint">Search recordings or paste a YouTube link to download music for your timeline.</p></div>
      <Button variant="quiet" onClick={()=>void open(CHART)}>Open daily Shorts Songs chart</Button></div>
    <MusicDownloads projectId={project.projectId} revision={project.revision} disabled={disabled} useAsset={useChosenAsset} listen={listen} request={downloadRequest} consumed={()=>setDownloadRequest(undefined)} />
    {error&&<Notice title="YouTube lookup could not finish" tone="error"><p>{error}</p></Notice>}
    {!configured?<div className="music-key-setup"><label>YouTube Data API key<input aria-label="YouTube Data API key" type="password" autoComplete="off" value={apiKey} maxLength={256} onChange={e=>setApiKey(e.target.value)} placeholder="Paste API key"/></label>
      <Button disabled={busy||apiKey.length<20} onClick={()=>void saveKey()}>Save key securely</Button>
      <p className="hint">Create an API key with YouTube Data API v3 enabled. The key is encrypted in Windows secure storage.</p></div>
      : <><div className="story-actions music-search"><label>Song or artist<input value={query} maxLength={120} placeholder="Paste a chart song, then search recordings" onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!busy&&query.trim().length>=2)void search();}}/></label>
        <Button disabled={busy||query.trim().length<2} onClick={()=>void search()}>Search YouTube</Button><label className="check-field"><input type="checkbox" checked={channelOnly} onChange={e=>setChannelOnly(e.target.checked)}/>Limit to YouTube Music Global Charts channel</label></div>
      <div className="story-actions"><Button variant="quiet" disabled={busy} onClick={()=>void loadPlaylists()}>Browse that channel’s public playlists</Button>
        <Button variant="quiet" onClick={()=>void call('music.api-key.clear').then(()=>setConfigured(false)).catch(e=>setError(String(e)))}>Remove saved API key</Button></div>
      {libraryNote}<p className="hint">Search calls consume YouTube Data API quota. Use the chart page to identify a title, then run one focused search.</p>
      {videos.length>0&&<div className="music-results"><h4>Recording candidates</h4>{videoRows(videos)}<p className="hint">Candidates are search matches, not verified chart recordings. Check the title, artist, version, and rights on YouTube.</p></div>}
      {playlists.length>0&&<div className="music-results"><h4>Public playlists from channel {CHANNEL}</h4>{playlists.map(list=><article className="music-candidate" key={list.playlistId}>{list.thumbnailUrl&&<img src={list.thumbnailUrl} alt=""/>}<div><strong>{list.title}</strong><span>{list.channelTitle}</span></div><Button variant="secondary" disabled={busy} onClick={()=>void loadPlaylist(list.playlistId)}>Show videos</Button><Button variant="quiet" onClick={()=>void open(list.url)}>Open playlist</Button></article>)}</div>}
      {playlistItems.length>0&&<div className="music-results"><h4>Playlist videos</h4>{videoRows(playlistItems)}</div>}</>}
    <p className="hint">Search uses the YouTube Data API. Downloads use the integrated MP3 downloader.</p>
  </section>;
}
