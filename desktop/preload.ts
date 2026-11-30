import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { DesktopAPI, ServiceStatus } from './contracts';

// Keep this preload standalone: sandboxed preloads cannot require local modules.
const api: DesktopAPI = {
  listHomeProjects: () => ipcRenderer.invoke('project:list-home'),
  listLibraryTitles: account => ipcRenderer.invoke('project:library-titles', account),
  convertVideo: action => ipcRenderer.invoke('video:fill-behind', action),
  getEffectFrame: (projectId, revision, request) => ipcRenderer.invoke('project:effect-frame', projectId, revision, request),
  getPreviewPage: (projectId, revision, offset, captionOffset) => ipcRenderer.invoke('project:preview', projectId, revision, offset, captionOffset),
  panelCopies: (projectId, revision, request) => ipcRenderer.invoke('panel:copies', projectId, revision, request),
  upscaleAction: (projectId, revision, request) => ipcRenderer.invoke('panel:upscayl', projectId, revision, request),
  exportAction: (projectId, revision, request) => ipcRenderer.invoke('export:action', projectId, revision, request),
  showExportWindow: (projectId, revision, jobId) => ipcRenderer.invoke('export:show-window', projectId, revision, jobId),
  getServiceStatus: () => ipcRenderer.invoke('service:get-status'),
  retryService: () => ipcRenderer.invoke('service:retry'),
  openProject: filename => ipcRenderer.invoke('project:open', filename),
  createProject: options => ipcRenderer.invoke('project:create', options),
  reloadProject: () => ipcRenderer.invoke('project:reload'),
  getPanelPage: (projectId, offset) => ipcRenderer.invoke('project:panels', projectId, offset),
  preparePlayback: projectId => ipcRenderer.invoke('playback:prepare', projectId),
  renameProject: (projectId, revision, name) => ipcRenderer.invoke('project:rename', projectId, revision, name),
  projectHistory: (projectId, revision, direction) => ipcRenderer.invoke('project:history', projectId, revision, direction),
  saveProject: (projectId, revision, saveAs) => ipcRenderer.invoke('project:save', projectId, revision, saveAs),
  importPanels: async (projectId, revision, files) => {
    if (files === undefined) return ipcRenderer.invoke('panel:import', projectId, revision);
    if (!Array.isArray(files) || !files.length || files.length > 100) throw new Error('Drop 1 to 100 image files at a time.');
    const paths = files.map(file => webUtils.getPathForFile(file));
    if (paths.some(filename => !filename)) throw new Error('Drop image files from File Explorer.');
    return ipcRenderer.invoke('panel:drop', projectId, revision, paths);
  },
  editPanels: (projectId, revision, edit) => ipcRenderer.invoke('panel:edit', projectId, revision, edit),
  getPanelSource: (projectId, revision, index) => ipcRenderer.invoke('panel:source', projectId, revision, index),
  storyAction: (projectId, revision, request) => ipcRenderer.invoke('story:action', projectId, revision, request),
  audioAction: (projectId, revision, request) => ipcRenderer.invoke('audio:action', projectId, revision, request),
  musicAction: (command, params) => ipcRenderer.invoke('music:action', command, params),
  onRenderChanged: callback => {
    const listener = (_event: Electron.IpcRendererEvent, job: Parameters<typeof callback>[0]) => callback(job);
    ipcRenderer.on('export:changed', listener);
    return () => ipcRenderer.removeListener('export:changed', listener);
  },
  onProjectChanged: callback => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: Parameters<typeof callback>[0]) => callback(snapshot);
    ipcRenderer.on('project:changed', listener);
    return () => ipcRenderer.removeListener('project:changed', listener);
  },
  onServiceStatus: callback => {
    const listener = (_event: Electron.IpcRendererEvent, status: ServiceStatus) => callback(status);
    ipcRenderer.on('service:status', listener);
    return () => ipcRenderer.removeListener('service:status', listener);
  },
};
contextBridge.exposeInMainWorld('manhwa', api);
ipcRenderer.on('export-window:playing', () => {
  document.querySelectorAll<HTMLMediaElement>('audio,video').forEach(media => media.pause());
});
document.addEventListener('play', () => { void ipcRenderer.invoke('export:pause-window').catch(() => {}); }, true);
