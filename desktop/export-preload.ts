import { contextBridge, ipcRenderer } from 'electron';
import type { ExportWindowAPI, ExportWindowState } from './contracts';

const api: ExportWindowAPI = {
  getState: () => ipcRenderer.invoke('export-window:state'),
  action: action => ipcRenderer.invoke('export-window:action', action),
  onChanged: callback => {
    const listener = (_event: Electron.IpcRendererEvent, state: ExportWindowState) => callback(state);
    ipcRenderer.on('export-window:changed', listener);
    return () => ipcRenderer.removeListener('export-window:changed', listener);
  },
  onPause: callback => {
    const listener = () => callback();
    ipcRenderer.on('export-window:pause', listener);
    return () => ipcRenderer.removeListener('export-window:pause', listener);
  },
};
contextBridge.exposeInMainWorld('manhwaExport', api);
