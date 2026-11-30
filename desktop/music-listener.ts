import { BrowserWindow, session } from 'electron';
import { notificationAppId } from './windows-notifications';

const PLAYER_ORIGIN = `https://${notificationAppId.toLowerCase()}`;
export function listenVideoId(value:unknown):string {
  if(typeof value!=='string'||value.length>2048)throw new Error('Choose a YouTube recording to listen to.');
  if(/^[A-Za-z0-9_-]{11}$/.test(value))return value;
  let url:URL;try{url=new URL(value);}catch{throw new Error('Choose a valid YouTube recording.');}
  if(url.protocol!=='https:'||url.username||url.password||url.port)throw new Error('Choose a valid YouTube recording.');
  let id:string|null=null;
  if(url.hostname==='youtu.be')id=url.pathname.slice(1);
  else if(['www.youtube.com','youtube.com','music.youtube.com','m.youtube.com'].includes(url.hostname)) {
    if(url.pathname==='/watch'&&url.searchParams.getAll('v').length===1)id=url.searchParams.get('v');
    else id=/^\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})$/.exec(url.pathname)?.[1]??null;
  }
  if(!id||!/^[A-Za-z0-9_-]{11}$/.test(id))throw new Error('Choose one YouTube recording.');
  return id;
}

/** Remote playback has a separate in-memory session and no Studio preload or IPC bridge. */
export class MusicListener {
  private player?:BrowserWindow;
  private sequence=0;
  async play(value:unknown,parent:BrowserWindow) {
    const videoId=listenVideoId(value);
    if(!this.player||this.player.isDestroyed()) {
      const playbackSession=session.fromPartition(`manhwa-music-listen-${++this.sequence}`);
      playbackSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
      playbackSession.setPermissionCheckHandler(()=>false);
      const player=new BrowserWindow({parent,width:880,height:560,minWidth:480,minHeight:320,title:'Listen to music',autoHideMenuBar:true,
        webPreferences:{session:playbackSession,nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,allowRunningInsecureContent:false,webviewTag:false}});
      this.player=player;
      player.webContents.setWindowOpenHandler(()=>({action:'deny'}));
      player.webContents.on('will-navigate',(event,url)=>{if(!/^https:\/\/www\.youtube\.com\/embed\/[A-Za-z0-9_-]{11}(?:\?|$)/.test(url))event.preventDefault();});
      player.on('closed',()=>{if(this.player===player)this.player=undefined;void playbackSession.clearCache();});
    }
    const player=this.player;
    await player.loadURL(`https://www.youtube.com/embed/${videoId}?autoplay=1&playsinline=1&rel=0&origin=${encodeURIComponent(PLAYER_ORIGIN)}`,
      {httpReferrer:PLAYER_ORIGIN+'/'});
    if(!player.isDestroyed()){player.show();player.focus();}
    return {kind:'music-listening',videoId};
  }
  stop() { if(this.player&&!this.player.isDestroyed())this.player.close();this.player=undefined;return {kind:'music-listen-stopped'}; }
  get window() { return this.player; }
}
