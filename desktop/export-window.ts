import { BrowserWindow, ipcMain, screen } from 'electron';
import path from 'node:path';
import { isRenderJob, type ExportWindowState, type ProjectSummary, type RenderJob } from './contracts';
import type { DesktopProjects } from './projects';

export class ExportWindow {
  private window?: BrowserWindow;
  private state?: ExportWindowState;

  constructor(private parent: BrowserWindow, private projects: DesktopProjects, private indexPath: string,
    private allowedPage: (url: string) => boolean, private devURL?: string, private checking = false) {
    ipcMain.handle('export-window:state', event => { this.checkSender(event); return this.state; });
    ipcMain.handle('export-window:action', async (event, action: unknown) => {
      this.checkSender(event);
      if (action === 'close') { this.window?.close(); return; }
      if (action === 'playing') { this.parent.webContents.send('export-window:playing'); return; }
      if (action !== 'cancel' && action !== 'play-output' && action !== 'open-folder' && action !== 'fill-behind') throw new Error('Choose an export action.');
      const job = this.state!.job;
      return this.projects.exportAction(job.projectId, job.revision, { action, jobId: job.jobId });
    });
    parent.on('closed', () => { this.window?.destroy(); this.window = undefined; });
  }

  get browserWindow(): BrowserWindow | undefined { return this.window; }

  private checkSender(event: Electron.IpcMainInvokeEvent): void {
    if (!this.window || !this.state || event.sender !== this.window.webContents
      || event.senderFrame !== this.window.webContents.mainFrame || !this.allowedPage(event.senderFrame.url)) {
      throw new Error('Export controls are only available in the export window.');
    }
  }

  projectChanged(project: ProjectSummary): void {
    if (this.state && (project.projectId !== this.state.job.projectId || project.revision !== this.state.job.revision)) this.clear();
  }

  private clear(): void {
    this.state = undefined;
    this.window?.destroy();
    this.window = undefined;
  }

  update(project: ProjectSummary, job: RenderJob): void {
    if (job.mode !== 'export') { this.clear(); return; }
    this.state = { projectName: project.name, resolution: job.resolution ?? project.resolution, fps: project.fps, panelCount: project.panelCount, job };
    if (this.window && !this.window.isDestroyed()) {
      this.window.setTitle(job.state === 'ready' ? 'Export complete — Manhwa Studio' : 'Export MP4 — Manhwa Studio');
      this.window.setProgressBar(job.state === 'rendering' ? job.stage === 'panels' ? job.completed / Math.max(1, job.total) * .9 : 2 : -1);
      this.window.webContents.send('export-window:changed', this.state);
    }
  }

  serviceError(message: string): void {
    if (this.state?.job.state === 'rendering') this.update(this.projects.summary!, { ...this.state.job, state: 'error', message });
  }

  pause(): void { this.window?.webContents.send('export-window:pause'); }

  async show(project: ProjectSummary, job: RenderJob): Promise<void> {
    if (!isRenderJob(job) || job.mode !== 'export') throw new Error('Choose the current MP4 export.');
    this.update(project, job);
    if (this.window && !this.window.isDestroyed()) {
      if (!this.checking) { if (this.window.isMinimized()) this.window.restore(); this.window.show(); this.window.focus(); }
      return;
    }
    const available = screen.getDisplayMatching(this.parent.getBounds()).workAreaSize;
    const child = new BrowserWindow({ parent: this.parent, title: 'Export MP4 — Manhwa Studio',
      width: Math.min(1080, available.width), height: Math.min(760, available.height),
      minWidth: Math.min(640, available.width), minHeight: Math.min(480, available.height),
      backgroundColor: '#191a1c', autoHideMenuBar: true, show: false,
      webPreferences: { preload: path.join(__dirname, 'export-preload.js'), contextIsolation: true, sandbox: true,
        nodeIntegration: false, webSecurity: true, allowRunningInsecureContent: false, webviewTag: false,
        backgroundThrottling: false, offscreen: this.checking },
    });
    this.window = child;
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    child.webContents.on('will-navigate', (event, url) => { if (!this.allowedPage(url)) event.preventDefault(); });
    child.on('closed', () => { if (this.window === child) this.window = undefined; });
    // Closing this viewer leaves the background render running.
    if (this.devURL) { const url = new URL(this.devURL); url.hash = 'export'; await child.loadURL(url.href); }
    else await child.loadFile(this.indexPath, { hash: 'export' });
    if (!child.isDestroyed()) {
      if (this.state) this.update(project, this.state.job);
      if (!this.checking) { child.show(); child.focus(); }
    }
  }
}
