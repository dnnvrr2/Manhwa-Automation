import { app, BrowserWindow, dialog, ipcMain, protocol, screen, Notification, shell, safeStorage } from 'electron';
import { mkdirSync, writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { ServiceClient } from './service-client';
import { MediaRegistry } from './media-registry';
import { MediaHandler } from './media-handler';
import { DesktopProjects } from './projects';
import { runProjectCheck } from './project-check';
import { runPlaybackCheck } from './playback-check';
import { runStateCheck } from './state-check';
import { runInspectorCheck } from './inspector-check';
import { runLayoutCheck } from './layout-check';
import { isPanelEdit, isStoryRequest, isAudioRequest } from './contracts';
import { runPanelCheck } from './panel-check';
import { runQualityCheck } from './quality-check';
import { runStoryCheck } from './story-check';
import { runAudioCheck } from './audio-check';
import { isExportRequest, isRenderJob } from './contracts';
import { runExportCheck } from './export-check';
import { ExportWindow } from './export-window';
import { runReleaseCheck } from './release-check';
import { runRealChapterCheck } from './real-chapter-check';
import { runAccessibilityCheck } from './acceptance-check';
import { MusicListener } from './music-listener';
import { runMusicDownloadCheck } from './music-download-check';
import { runTimelineMusicCheck } from './timeline-music-check';
import { runAlightCheck } from './alight-check';
import { runChapterPreviewCheck } from './chapter-preview-check';
import { isPanelCopyRequest } from './contracts';
import { isUpscaylRequest } from './upscayl-contracts';
import { isEffectFrameRequest } from './contracts';
import { launchProject } from './launch';
import { nextUntitledProjectPath } from './project-paths';
import { accountProjectPath, listHomeProjects } from './home-projects';
import { createOutputFolders, projectExportPath } from './export-paths';
import { listLibraryTitles } from './library-titles';
import type { ProjectAccount } from './contracts';
import { runHomeCheck } from './home-check';
import type { ProjectCreation } from './contracts';
import { installedNotificationShortcut, notificationAppId, notificationAppName } from './windows-notifications';

const started = performance.now();

protocol.registerSchemesAsPrivileged([{ scheme: 'manhwa-media', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

const root = path.resolve(__dirname, '../..');
const homeChecking = process.argv.includes('--startup-check') && process.argv.includes('--home-check');
const userWorkspace = app.isPackaged ? path.join(app.getPath('documents'), 'Manhwa Automation') : root;
const projectsDirectory = homeChecking ? path.join(root, 'build', 'home-check-projects') : path.join(userWorkspace, 'projects');
const exportDirectory = path.join(path.dirname(projectsDirectory), 'output');
const checking = process.argv.includes('--startup-check');
const notificationChecking = checking && process.argv.includes('--notification-check');
const notificationShortcut = process.platform === 'win32' && app.isPackaged && (!checking || notificationChecking)
  ? installedNotificationShortcut(process.execPath, process.env.LOCALAPPDATA ?? '', filename => shell.readShortcutLink(filename)) : undefined;
if (notificationShortcut) {
  const userData = app.getPath('userData');
  app.setName(notificationAppName);
  app.setPath('userData', userData);
  app.setAppUserModelId(notificationAppId);
}
const expectedError = process.argv.includes('--expect-service-error');
const launchChecking = checking && process.argv.includes('--launch-check');
const initialProject = launchProject(process.argv, process.cwd());
const qualityChecking = checking && process.argv.includes('--quality-check');
const projectChecking = checking && (process.argv.includes('--project-check') || qualityChecking);
const playbackChecking = checking && process.argv.includes('--playback-check');
const stateChecking = checking && process.argv.includes('--state-check');
const acceptanceChecking = checking && process.argv.includes('--acceptance-check');
const layoutChecking = checking && (process.argv.includes('--layout-check') || acceptanceChecking);
const panelChecking = checking && process.argv.includes('--panel-check');
const storyChecking = checking && process.argv.includes('--story-check');
const audioChecking = checking && process.argv.includes('--audio-check');
const timelineMusicChecking = checking && process.argv.includes('--timeline-music-check');
const musicDownloadChecking = checking && process.argv.includes('--music-download-check');
const exportChecking = checking && process.argv.includes('--export-check');
const releaseChecking = checking && process.argv.includes('--release-check');
const realChapterChecking = checking && process.argv.includes('--real-chapter-check');
if (realChapterChecking) {
  const fixture = path.resolve(process.env.MANHWA_CHECK_REAL_CHAPTER ?? '');
  if (!path.basename(fixture).startsWith('real-chapter-check-fixtures-') || path.basename(path.dirname(fixture)) !== 'build') throw new Error('Invalid real chapter fixture.');
  app.setPath('userData', path.join(fixture, 'runtime-user-data'));
}
const checkExportChoices: (string | null)[] = exportChecking || releaseChecking || realChapterChecking ? JSON.parse(process.env.MANHWA_CHECK_EXPORT_CHOICES ?? '[]') : [];
const outputEvents: string[] = [];
const checkMusicChoices: (string | null)[] = audioChecking || timelineMusicChecking ? JSON.parse(process.env.MANHWA_CHECK_MUSIC_CHOICES ?? '[]') : [];
const checkCopyChoices: (string | null)[] = checking ? JSON.parse(process.env.MANHWA_CHECK_COPY_CHOICES ?? '[]') : [];
const checkStoryChoices: (string | null)[] = storyChecking || releaseChecking || process.argv.includes('--inspector-check') ? JSON.parse(process.env.MANHWA_CHECK_STORY_CHOICES ?? '[]') : [];
const checkImports: (string[] | null)[] = panelChecking || releaseChecking ? JSON.parse(process.env.MANHWA_CHECK_IMPORTS ?? '[]') : [];
const checkDecisions: { save: (string | null)[]; unsaved: ('save' | 'discard' | 'cancel')[]; recovery: ('recover' | 'saved' | 'cancel')[] } =
  stateChecking || panelChecking || storyChecking || audioChecking || exportChecking || releaseChecking || realChapterChecking ? JSON.parse(process.env.MANHWA_CHECK_DECISIONS ?? '{}') : { save: [], unsaved: [], recovery: [] };
const checkChoices: (string | null)[] = projectChecking || playbackChecking || stateChecking || layoutChecking || panelChecking || storyChecking || audioChecking || exportChecking || releaseChecking || realChapterChecking ? JSON.parse(process.env.MANHWA_CHECK_PROJECTS ?? '[]') : [];
const actualProjectCheck = checkChoices.length > 5;
const reportDirectory = app.isPackaged ? process.env.MANHWA_CHECK_OUTPUT ?? path.join(app.getPath('userData'), 'checks') : path.join(root, 'build');
if (checking && !realChapterChecking) app.setPath('userData', path.join(reportDirectory, 'runtime-user-data'));
const reportPath = path.join(reportDirectory, homeChecking ? 'frontend-home-check.json' : notificationChecking ? 'frontend-notification-check.json' : launchChecking ? 'frontend-launch-check.json' : realChapterChecking ? 'frontend-real-chapter-check.json' : releaseChecking ? 'frontend-release-check.json' : exportChecking ? 'frontend-export-check.json' : audioChecking ? 'frontend-audio-check.json' : storyChecking ? 'frontend-story-check.json' : panelChecking ? 'frontend-panel-check.json' : layoutChecking ? 'frontend-layout-check.json' : stateChecking ? 'frontend-state-check.json' : playbackChecking ? 'frontend-playback-check.json' : projectChecking ? 'frontend-project-check.json' : expectedError ? 'frontend-error-check.json' : 'frontend-startup-check.json');
const client = new ServiceClient(root, undefined, 10000, app.isPackaged ? {
  executable: path.join(process.resourcesPath, 'backend', 'ManhwaEngine.exe'),
  ffmpeg: path.join(process.resourcesPath, 'tools', 'ffmpeg.exe'), ffprobe: path.join(process.resourcesPath, 'tools', 'ffprobe.exe'), cache: path.join(app.getPath('userData'), 'voice-cache'),
} : undefined);
const musicListener = new MusicListener();
const media = new MediaRegistry();
const mediaHandler = new MediaHandler(media);
let window: BrowserWindow | undefined;
let checkFinished = false;
let youtubeApiKey = '';
let timeout: NodeJS.Timeout | undefined;
const devURL = app.isPackaged ? undefined : process.env.MANHWA_DEV_URL;
const indexPath = path.join(root, 'dist', 'frontend', 'index.html');

function allowedPage(url: string): boolean {
  try {
    if (devURL) {
      const parsed = new URL(url);
      return parsed.origin === new URL(devURL).origin && parsed.pathname === '/';
    }
    return fileURLToPath(url) === indexPath;
  } catch { return false; }
}

function checkSender(event: Electron.IpcMainInvokeEvent): void {
  if (!window || event.sender !== window.webContents
      || event.senderFrame !== window.webContents.mainFrame
      || !allowedPage(event.senderFrame.url)) {
    throw new Error('Desktop commands are only available to the editor window.');
  }
}

function finishCheck(ok: boolean, details: unknown): void {
  if (checkFinished) return;
  checkFinished = true;
  if (timeout) clearTimeout(timeout);
  mkdirSync(path.dirname(reportPath), { recursive: true });
  const report = { ok, details };
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
  client.stop();
  app.exit(ok ? 0 : 1);
}

async function engineMemory(): Promise<number | null> {
  if (process.platform !== 'win32' || !client.pid) return null;
  const pid = client.pid;
  return new Promise(resolve => execFile(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid}).WorkingSet64`],
    { windowsHide: true, timeout: 5000 }, (error, stdout) => resolve(error || !Number.isFinite(Number(stdout.trim())) ? null : Number(stdout.trim()))));
}

app.whenReady().then(async () => {
  createOutputFolders(exportDirectory);
  if (safeStorage.isEncryptionAvailable()) {
    try { youtubeApiKey = safeStorage.decryptString(readFileSync(path.join(app.getPath('userData'), 'youtube-api-key.bin'))); } catch { youtubeApiKey = ''; }
  }
  if (acceptanceChecking) app.setAccessibilitySupportEnabled(true);
  if (devURL) {
    const parsed = new URL(devURL);
    if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1'
        || !parsed.port || parsed.pathname !== '/' || parsed.username || parsed.password
        || parsed.search || parsed.hash) {
      throw new Error('MANHWA_DEV_URL must be a loopback HTTP URL with an explicit port and root path.');
    }
  }
  const available = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workAreaSize;
  window = new BrowserWindow({
    title: 'Manhwa Studio', width: checking ? 1200 : Math.min(1200, available.width), height: checking ? 800 : Math.min(800, available.height),
    minWidth: Math.min(640, available.width), minHeight: Math.min(400, available.height),
    backgroundColor: '#101218', show: !checking,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: !checking, offscreen: homeChecking || process.argv.includes('--inspector-check') || storyChecking || audioChecking || exportChecking || releaseChecking || realChapterChecking,
      webSecurity: true, allowRunningInsecureContent: false, webviewTag: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (!allowedPage(url)) event.preventDefault(); });
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window.webContents.session.setPermissionCheckHandler(() => false);
  window.webContents.session.webRequest.onBeforeRequest({ urls: ['file://*/*'] }, (details, callback) => {
    try {
      const relative = path.relative(path.dirname(indexPath), fileURLToPath(details.url));
      callback({ cancel: relative.startsWith('..') || path.isAbsolute(relative) });
    } catch { callback({ cancel: true }); }
  });
  protocol.handle('manhwa-media', request => mediaHandler.serve(request));
  let exportWindow: ExportWindow | undefined;
  const projects = new DesktopProjects(client, media, async () => {
    if (projectChecking || playbackChecking || stateChecking || layoutChecking || panelChecking || storyChecking || audioChecking || exportChecking || releaseChecking || realChapterChecking) return checkChoices.shift() ?? null;
    mkdirSync(projectsDirectory, { recursive: true });
    const result = await dialog.showOpenDialog(window!, { title: 'Open Manhwa Studio project',
      buttonLabel: 'Open project', defaultPath: projectsDirectory,
      filters: [{ name: 'Manhwa Studio projects', extensions: ['json'] }], properties: ['openFile'] });
    return result.canceled ? null : result.filePaths[0] ?? null;
  }, () => mediaHandler.clear(), {
    upscalePath: async kind => {
      const result = await dialog.showOpenDialog(window!, kind === 'engine'
        ? { title: 'Choose Upscayl engine (resources/bin/upscayl-bin.exe)', properties: ['openFile'], filters: [{ name: 'Upscayl engine', extensions: ['exe'] }] }
        : { title: 'Choose Upscayl models folder', properties: ['openDirectory'] });
      return result.canceled ? null : result.filePaths[0] ?? null;
    },
    copyFolder: async () => {
      if (checking) return checkCopyChoices.shift() ?? null;
      const result = await dialog.showOpenDialog(window!, { title: 'Choose a folder for numbered panel copies', buttonLabel: 'Copy panels here',
        defaultPath: app.getPath('documents'), properties: ['openDirectory'] });
      return result.canceled ? null : result.filePaths[0] ?? null;
    },
    openCopyFolder: async directory => {
      if (checking) { outputEvents.push('copies-folder'); return; }
      const error = await shell.openPath(directory); if (error) throw new Error('Could not open the copies folder: ' + error);
    },
    create: async () => {
      if (checking) return checkDecisions.save.shift() ?? null;
      mkdirSync(projectsDirectory, { recursive: true });
      const result = await dialog.showSaveDialog(window!, { title: 'Create a new project', buttonLabel: 'Create project',
        defaultPath: nextUntitledProjectPath(projectsDirectory), filters: [{ name: 'Manhwa Studio projects', extensions: ['json'] }] });
      return result.canceled ? null : result.filePath ?? null;
    },
    exportVideo: async current => {
      if (exportChecking || releaseChecking || realChapterChecking) return checkExportChoices.shift() ?? null;
      createOutputFolders(exportDirectory);
      const result = await dialog.showSaveDialog(window!, { title: 'Export final video', buttonLabel: 'Export MP4',
        defaultPath: projectExportPath(projectsDirectory, exportDirectory, current.filePath), filters: [{ name: 'MP4 video', extensions: ['mp4'] }] });
      return result.canceled ? null : result.filePath ?? null;
    },
    openOutput: async (filename, folder) => {
      if (exportChecking || releaseChecking || realChapterChecking) { outputEvents.push(folder ? 'folder' : 'play'); return; }
      if (folder) shell.showItemInFolder(filename);
      else { const error = await shell.openPath(filename); if (error) throw new Error(`Could not open the video: ${error}`); }
    },
    renderComplete: filename => {
      if (exportChecking || releaseChecking || realChapterChecking) { outputEvents.push('notification'); return; }
      if (!window?.isFocused()) window?.flashFrame(true);
      if (!notificationShortcut || !Notification.isSupported()) return;
      const notice = new Notification({ title: 'Video ready', body: path.basename(filename) });
      notice.on('click', () => { if (window && !window.isDestroyed()) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); window.flashFrame(false); } });
      notice.show();
    },
    renderClose: async () => {
      const result = await dialog.showMessageBox(window!, { type: 'question', title: 'Rendering is in progress', message: 'Cancel rendering and close?', detail: 'The partial video will be removed. Any previous output is preserved.', buttons: ['Keep rendering', 'Cancel render and close'], defaultId: 0, cancelId: 0, noLink: true });
      return result.response === 1;
    },
    importMusic: async () => {
      if (audioChecking || timelineMusicChecking) return checkMusicChoices.shift() ?? null;
      const result = await dialog.showOpenDialog(window!, { title: 'Choose background music', buttonLabel: 'Import music',
        filters: [{ name: 'Music audio', extensions: ['wav', 'mp3', 'm4a', 'flac', 'ogg'] }], properties: ['openFile'] });
      return result.canceled ? null : result.filePaths[0] ?? null;
    },
    importStory: async kind => {
      if (storyChecking || releaseChecking || process.argv.includes('--inspector-check')) return checkStoryChoices.shift() ?? null;
      const result = await dialog.showOpenDialog(window!, { title: kind === 'script' ? 'Import script' : kind === 'transcript' ? 'Import ElevenLabs transcript' : 'Import narration',
        filters: [{ name: kind === 'script' ? 'Plain text script' : kind === 'transcript' ? 'ElevenLabs JSON transcript' : 'Narration audio', extensions: kind === 'script' ? ['txt'] : kind === 'transcript' ? ['json'] : ['wav', 'mp3', 'm4a', 'flac', 'ogg'] }], properties: ['openFile'] });
      return result.canceled ? null : result.filePaths[0] ?? null;
    },
    importPanels: async () => {
      if (panelChecking || releaseChecking) return checkImports.shift() ?? null;
      const imagesDirectory = path.join(app.getPath('desktop'), 'CBZ', 'images');
      mkdirSync(imagesDirectory, { recursive: true });
      const result = await dialog.showOpenDialog(window!, { title: 'Import panel images', buttonLabel: 'Import panels',
        defaultPath: imagesDirectory,
        filters: [{ name: 'Panel images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }], properties: ['openFile', 'multiSelections'] });
      return result.canceled ? null : result.filePaths;
    },
    save: async current => {
      if (stateChecking || panelChecking || storyChecking || audioChecking || exportChecking || releaseChecking || realChapterChecking) return checkDecisions.save.shift() ?? null;
      const result = await dialog.showSaveDialog(window!, { title: 'Save project as', defaultPath: current.filePath,
        filters: [{ name: 'Manhwa Studio projects', extensions: ['json'] }] });
      return result.canceled ? null : result.filePath ?? null;
    },
    unsaved: async () => {
      if (stateChecking || panelChecking || storyChecking || audioChecking || exportChecking || releaseChecking || realChapterChecking) return checkDecisions.unsaved.shift() ?? 'cancel';
      const result = await dialog.showMessageBox(window!, { type: 'question', title: 'Save your project?',
        message: 'Save changes to your project?',
        buttons: ['Save', "Don't Save", 'Cancel'], defaultId: 0, cancelId: 2, noLink: true });
      return (['save', 'discard', 'cancel'] as const)[result.response];
    },
    recovery: async candidate => {
      if (launchChecking) return 'saved'; // Read-only launch fixture; preserve the user's recovery file.
      if (stateChecking || panelChecking || storyChecking || audioChecking || exportChecking || releaseChecking || realChapterChecking) return checkDecisions.recovery.shift() ?? 'cancel';
      const result = await dialog.showMessageBox(window!, { type: candidate.conflict || !candidate.available ? 'warning' : 'question',
        title: 'Project recovery', message: candidate.available ? 'An autosaved version of this project is available.' : 'The recovery copy could not be read.',
        detail: candidate.message + (candidate.available ? '\nRecover it to review your work before saving. Opening the saved version keeps the recovery file.' : ''),
        buttons: candidate.available ? ['Recover autosave', 'Open saved version', 'Cancel'] : ['Open saved version', 'Cancel'],
        defaultId: 0, cancelId: candidate.available ? 2 : 1, noLink: true });
      return candidate.available ? (['recover', 'saved', 'cancel'] as const)[result.response] : result.response === 0 ? 'saved' : 'cancel';
    },
    renderChanged: job => {
      if (projects.summary) exportWindow?.update(projects.summary, job);
      if (window && !window.isDestroyed()) window.webContents.send('export:changed', job);
    },
    changed: snapshot => {
      if (snapshot.kind === 'opened') exportWindow?.projectChanged(snapshot.project);
      if (window && !window.isDestroyed()) window.webContents.send('project:changed', snapshot);
    },
  });
  exportWindow = new ExportWindow(window, projects, indexPath, allowedPage, devURL, checking);
  let closing = false;
  let pollingRender = false;
  const renderTimer = setInterval(() => { if (pollingRender) return; pollingRender = true; void projects.pollRender().finally(() => { pollingRender = false; }); }, 700);
  renderTimer.unref();
  window.on('closed', () => clearInterval(renderTimer));
  let confirmingClose = false;
  window.on('close', event => {
    if (checking || closing || (!projects.summary?.dirty && !projects.hasEditorDraft && !projects.rendering)) return;
    event.preventDefault();
    if (confirmingClose) return;
    confirmingClose = true;
    void projects.confirmClose().then(confirmed => { if (confirmed && window && !window.isDestroyed()) { closing = true; window.close(); } })
      .finally(() => { confirmingClose = false; });
  });
  ipcMain.handle('service:get-status', async event => { checkSender(event); return client.refresh(); });
  ipcMain.handle('service:retry', async event => { checkSender(event); return client.start(); });
  ipcMain.handle('project:list-home', async event => { checkSender(event); return listHomeProjects(projectsDirectory); });
  ipcMain.handle('project:library-titles', async (event, account: ProjectAccount) => {
    checkSender(event);
    return listLibraryTitles(path.join(app.getPath('desktop'), 'CBZ', 'images'), account);
  });
  ipcMain.handle('project:open', async (event, filename?: string) => {
    checkSender(event);
    if (filename !== undefined && !listHomeProjects(projectsDirectory).some(item => item.filePath === filename)) throw new Error('Choose a project from your folders.');
    return projects.open(false, filename);
  });
  ipcMain.handle('project:create', async (event, options?: ProjectCreation) => {
    checkSender(event);
    return projects.create(options === undefined ? undefined : accountProjectPath(projectsDirectory, options));
  });
  ipcMain.handle('panel:copies', async (event, projectId: string, revision: number, request: unknown) => {
    checkSender(event); validateEdit(projectId, revision);
    if (!isPanelCopyRequest(request)) throw new Error('Invalid numbered copy action.');
    return projects.panelCopies(projectId, revision, request);
  });
  ipcMain.handle('panel:upscayl', async (event, projectId: string, revision: number, request: unknown) => {
    checkSender(event); validateEdit(projectId, revision);
    if (!isUpscaylRequest(request)) throw new Error('Invalid Upscayl action.');
    return projects.upscaleAction(projectId, revision, request);
  });
  ipcMain.handle('project:reload', async event => { checkSender(event); return projects.open(true); });
  const validateEdit = (projectId: unknown, revision: unknown): void => {
    if (typeof projectId !== 'string' || !Number.isSafeInteger(revision) || Number(revision) < 0) throw new Error('Invalid project action.');
  };
  ipcMain.handle('project:preview', async (event, projectId: string, revision: number, offset: unknown, captionOffset: unknown) => {
    checkSender(event); validateEdit(projectId, revision);
    if (!Number.isSafeInteger(offset) || Number(offset) < 0 || !Number.isSafeInteger(captionOffset) || Number(captionOffset) < 0)
      throw new Error('Invalid chapter preview page.');
    return client.preview(projectId, revision, Number(offset), Number(captionOffset));
  });
  ipcMain.handle('project:effect-frame', async (event, projectId: string, revision: number, request: unknown) => {
    checkSender(event); validateEdit(projectId, revision);
    if (!isEffectFrameRequest(request)) throw new Error('Invalid effect preview frame.');
    const result = await client.effectFrame(projectId, revision, request);
    if (result.projectId !== projectId || result.revision !== revision || result.requestId !== request.requestId)
      throw new Error('The effect preview changed.');
    if (projects.summary?.projectId !== projectId || projects.summary.revision !== revision)
      throw new Error('The project changed during effect preview.');
    const { framePath, ...metadata } = result;
    const mediaUrl = result.state === 'ready' ? await media.grantFrame(projectId, framePath) : null;
    if (projects.summary?.projectId !== projectId || projects.summary.revision !== revision)
      throw new Error('The project changed during effect media approval.');
    if (result.state === 'ready' && !mediaUrl) throw new Error('The effect frame is no longer available.');
    return { ...metadata, action: request.action, mediaUrl };
  });
  ipcMain.handle('project:rename', async (event, projectId: string, revision: number, name: unknown) => {
    checkSender(event); validateEdit(projectId, revision);
    if (typeof name !== 'string' || !name.trim() || name.length > 512) throw new Error('Use a project name from 1 to 512 characters.');
    return projects.edit(projectId, revision, name);
  });
  ipcMain.handle('story:action', async (event, projectId: string, revision: number, request: unknown) => {
    checkSender(event); validateEdit(projectId, revision);
    if (!isStoryRequest(request)) throw new Error('Invalid script action.');
    return projects.storyAction(projectId, revision, request);
  });
  ipcMain.handle('audio:action', async (event, projectId: string, revision: number, request: unknown) => {
    checkSender(event); validateEdit(projectId, revision);
    if (!isAudioRequest(request)) throw new Error('Invalid transcript/audio action.');
    return projects.audioAction(projectId, revision, request);
  });
  ipcMain.handle('music:action', async (event, command: unknown, params: unknown) => {
    checkSender(event);
    if (musicDownloadChecking && command === 'music.api-key.status') return {configured:true};
    if (musicDownloadChecking && command === 'music.catalog.search') return {kind:'music-candidates',query:'Blender',items:[{videoId:'aqz-KE-bpKQ',title:'Big Buck Bunny — Blender test recording',channelTitle:'Blender Foundation',url:'https://www.youtube.com/watch?v=aqz-KE-bpKQ',durationSeconds:634,live:false}]};
    if (command === 'music.listen' && params && typeof params === 'object' && !Array.isArray(params) && Object.keys(params).join() === 'url')
      return musicListener.play((params as Record<string,unknown>).url, window!);
    if (command === 'music.listen.stop' && params && typeof params === 'object' && !Array.isArray(params) && Object.keys(params).length === 0) return musicListener.stop();
    if (command === 'music.api-key.status' && params && typeof params === 'object' && Object.keys(params).length === 0)
      return { configured: !!youtubeApiKey };
    if (command === 'music.api-key.save' && params && typeof params === 'object' && !Array.isArray(params)) {
      const key = (params as Record<string, unknown>).apiKey;
      if (Object.keys(params).sort().join() !== 'apiKey' || typeof key !== 'string' || !/^[A-Za-z0-9_-]{20,256}$/.test(key)) throw new Error('Enter a valid YouTube Data API key.');
      if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows secure storage is unavailable. Configure MANHWA_YOUTUBE_API_KEY in the app environment instead.');
      youtubeApiKey = key;
      const filename = path.join(app.getPath('userData'), 'youtube-api-key.bin');
      mkdirSync(path.dirname(filename), { recursive: true });
      writeFileSync(filename, safeStorage.encryptString(key));
      return { configured: true };
    }
    if (command === 'music.api-key.clear' && params && typeof params === 'object' && Object.keys(params).length === 0) {
      youtubeApiKey = '';
      try { unlinkSync(path.join(app.getPath('userData'), 'youtube-api-key.bin')); } catch { /* already cleared */ }
      return { configured: false };
    }
    if (command === 'music.open' && params && typeof params === 'object' && !Array.isArray(params)) {
      const value = params as Record<string, unknown>;
      if (Object.keys(value).sort().join() !== 'url' || typeof value.url !== 'string') throw new Error('Choose a valid YouTube page.');
      let parsed: URL;
      try { parsed = new URL(value.url); } catch { throw new Error('Choose a valid YouTube page.'); }
      const validChart = parsed.href === 'https://charts.youtube.com/charts/TopShortsSongs/global/daily';
      const plainHttps = parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.port && !parsed.hash;
      const validWatch = plainHttps && parsed.hostname === 'www.youtube.com' && parsed.pathname === '/watch' && /^[A-Za-z0-9_-]{11}$/.test(parsed.searchParams.get('v') ?? '') && [...parsed.searchParams.keys()].every(key => key === 'v');
      const validPlaylist = plainHttps && parsed.hostname === 'www.youtube.com' && parsed.pathname === '/playlist' && /^[A-Za-z0-9_-]{10,80}$/.test(parsed.searchParams.get('list') ?? '') && [...parsed.searchParams.keys()].every(key => key === 'list');
      if (!validChart && !validWatch && !validPlaylist) throw new Error('Only the Shorts chart and standard YouTube video or playlist pages can be opened.');
      await shell.openExternal(parsed.href);
      return { kind: 'opened-external' };
    }
    if (typeof command === 'string' && command.startsWith('music.catalog.') && params && typeof params === 'object' && !Array.isArray(params)) {
      if (!youtubeApiKey) throw new Error('Add a YouTube Data API key in Music settings first.');
      params = { ...(params as Record<string, unknown>), apiKey: youtubeApiKey };
    }
    return projects.musicAction(command, params);
  });
  let homeConversion: import('./contracts').EngineRenderJob | undefined;
  let choosingConversion = false;
  ipcMain.handle('video:fill-behind', async (event, action: unknown) => {
    checkSender(event);
    if (projects.summary) throw new Error('Use the home page to convert an existing video.');
    if (!['start', 'status', 'cancel', 'open-folder', 'play-output'].includes(String(action))) throw new Error('Choose a video conversion action.');
    if (action === 'start') {
      if (choosingConversion || homeConversion?.state === 'rendering') return { kind: 'cancelled' };
      choosingConversion = true;
      try {
        const chosen = await dialog.showOpenDialog(window!, { title: 'Choose a 4:5 video for fill behind', properties: ['openFile'], filters: [{ name: 'MP4 video', extensions: ['mp4'] }] });
        if (chosen.canceled || !chosen.filePaths[0]) return { kind: 'cancelled' };
        const source = chosen.filePaths[0];
        const output = await dialog.showSaveDialog(window!, { title: 'Save 9:16 video', defaultPath: path.join(path.dirname(source), `${path.parse(source).name} - 9x16.mp4`), filters: [{ name: 'MP4 video', extensions: ['mp4'] }] });
        if (output.canceled || !output.filePath) return { kind: 'cancelled' };
        homeConversion = await client.convertVideo({ action: 'start', source, path: output.filePath });
        media.clear(homeConversion.projectId);
      } finally { choosingConversion = false; }
    } else {
      if (!homeConversion) throw new Error('Choose a 4:5 video first.');
      homeConversion = await client.convertVideo({ action: action === 'cancel' ? 'cancel' : 'status', jobId: homeConversion.jobId });
      if (action === 'open-folder' || action === 'play-output') {
        if (homeConversion.state !== 'ready') throw new Error('Wait for the conversion to finish.');
        if (action === 'open-folder') shell.showItemInFolder(homeConversion.videoPath);
        else { const error = await shell.openPath(homeConversion.videoPath); if (error) throw new Error(error); }
      }
    }
    const { videoPath, ...job } = homeConversion!;
    return { ...job, mediaUrl: job.state === 'ready' ? await media.grantVideo(job.projectId, videoPath) : null };
  });
  ipcMain.handle('export:action', async (event, projectId: string, revision: number, request: unknown) => {
    checkSender(event); validateEdit(projectId, revision);
    if (!isExportRequest(request)) throw new Error('Invalid caption/export action.');
    const result = await projects.exportAction(projectId, revision, request);
    if (request.action === 'export' && isRenderJob(result) && projects.summary) await exportWindow!.show(projects.summary, result);
    return result;
  });
  ipcMain.handle('export:show-window', async (event, projectId: string, revision: number, jobId: unknown) => {
    checkSender(event); validateEdit(projectId, revision);
    const request = { action: 'status', jobId };
    if (!isExportRequest(request)) throw new Error('Choose the current export.');
    const result = await projects.exportAction(projectId, revision, request);
    if (!isRenderJob(result) || !projects.summary) throw new Error(result.kind === 'error' ? result.message : 'This export is no longer available.');
    await exportWindow!.show(projects.summary, result);
  });
  ipcMain.handle('export:pause-window', event => { checkSender(event); exportWindow?.pause(); });
  ipcMain.handle('project:history', async (event, projectId: string, revision: number, direction: unknown) => {
    checkSender(event); validateEdit(projectId, revision);
    if (direction !== 'undo' && direction !== 'redo') throw new Error('Choose undo or redo.');
    return projects.history(projectId, revision, direction);
  });
  ipcMain.handle('project:save', async (event, projectId: string, revision: number, saveAs: unknown) => {
    checkSender(event); validateEdit(projectId, revision);
    if (typeof saveAs !== 'boolean') throw new Error('Choose save or Save as.');
    return projects.save(projectId, revision, saveAs);
  });
  ipcMain.handle('project:panels', async (event, projectId: unknown, offset: unknown) => {
    checkSender(event);
    if (typeof projectId !== 'string' || typeof offset !== 'number') throw new Error('Invalid panel page request.');
    return projects.page(projectId, offset);
  });
  ipcMain.handle('panel:drop', async (event, projectId: string, revision: number, paths: string[]) => {
    checkSender(event); validateEdit(projectId, revision); return projects.importPanels(projectId, revision, paths);
  });
  ipcMain.handle('panel:import', async (event, projectId: string, revision: number) => {
    checkSender(event); validateEdit(projectId, revision); return projects.importPanels(projectId, revision);
  });
  ipcMain.handle('panel:edit', async (event, projectId: string, revision: number, edit: unknown) => {
    checkSender(event); validateEdit(projectId, revision);
    if (!isPanelEdit(edit)) throw new Error('Invalid panel edit.');
    return projects.editPanels(projectId, revision, edit);
  });
  ipcMain.handle('panel:source', async (event, projectId: string, revision: number, index: number) => {
    checkSender(event); validateEdit(projectId, revision); return projects.panelSource(projectId, revision, index);
  });
  ipcMain.handle('playback:prepare', async (event, projectId: unknown) => {
    checkSender(event);
    if (typeof projectId !== 'string') throw new Error('Invalid narration request.');
    try { return { kind: 'ready', source: await projects.preparePlayback(projectId) }; }
    catch (error) { return { kind: 'error', message: error instanceof Error ? error.message.replace(/^[A-Z_]+:\s*/, '') : 'Narration could not be prepared. Reload the project and retry.' }; }
  });
  client.on('status', status => {
    if (status.state !== 'ready') exportWindow?.serviceError(status.message);
    if (window && !window.isDestroyed()) window.webContents.send('service:status', status);
  });
  window.webContents.on('render-process-gone', (_event, details) => {
    if (checking) finishCheck(false, { error: 'Renderer exited', details });
  });
  if (checking) timeout = setTimeout(() => finishCheck(false, { error: 'Desktop check timed out', status: client.status }), realChapterChecking ? 1800000 : process.argv.includes('--alight-check') || timelineMusicChecking || musicDownloadChecking ? 120000 : panelChecking || storyChecking || audioChecking || exportChecking || releaseChecking ? 115000 : projectChecking || playbackChecking || stateChecking || layoutChecking || process.argv.includes('--chapter-preview-check') ? 55000 : 20000);
  const ready = client.start();
  if (devURL) await window.loadURL(devURL);
  else await window.loadFile(indexPath);
  window.webContents.setZoomFactor(1);
  if (initialProject.filename || initialProject.error) {
    await ready;
    await window.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const result = initialProject.error ? {kind: 'error', message: initialProject.error, action: 'Use Open project to choose a saved JSON file.'} : await projects.open(false, initialProject.filename);
    if (!window.isDestroyed()) window.webContents.send('project:changed', result);
    if (launchChecking) {
      window.setContentSize(1600, 900);
      if (process.argv.includes('--alight-check') || timelineMusicChecking || musicDownloadChecking) window.show();
      const until = Date.now() + 15000;
      let details: any;
      do {
        details = await window.webContents.executeJavaScript(`({heading: document.querySelector('h1')?.textContent, opened: !!document.querySelector('[data-project-id]'), error: document.querySelector('[data-project-error]')?.textContent, imageLoaded: (document.querySelector('[data-panel-preview]')?.naturalWidth ?? 0) > 0, effectPreview: !!document.querySelector('[aria-label="Effect preview resolution"]'), captionsReady: !!document.querySelector('[data-caption-field="font_size"]'), nodeExposed: typeof window.require !== 'undefined'})`);
        if ((result.kind === 'opened' && details.opened && details.imageLoaded && (details.captionsReady || details.effectPreview)) || (result.kind === 'error' && details.error)) break;
        await new Promise(resolve => setTimeout(resolve, 50));
      } while (Date.now() < until);
      if (result.kind === 'opened') {
        if (musicDownloadChecking) details.musicDownload = await runMusicDownloadCheck(window, reportDirectory, musicListener);
        if (timelineMusicChecking) details.musicTimeline = await runTimelineMusicCheck(window, reportDirectory);
        if (process.argv.includes('--alight-check')) details.alight = await runAlightCheck(window, reportDirectory);
        if (process.argv.includes('--chapter-preview-check')) details.liveChapter = await runChapterPreviewCheck(window, reportDirectory);
        await window.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
        writeFileSync(path.join(reportDirectory, 'frontend-launch-chapter.png'), (await window.webContents.capturePage()).toPNG());
      }
      finishCheck((result.kind === 'opened' ? details.opened && details.imageLoaded && (details.captionsReady || details.effectPreview) : !!details.error) && !details.nodeExposed,
        {...details, resultKind: result.kind, packaged: app.isPackaged, engineVersion: client.status.state === 'ready' ? client.status.engine.engineVersion : null, nativeDialogGesturesTested: false}); return;
    }
  }
  if (checking) {
    window.webContents.setZoomFactor(1);
    await ready;
    if (notificationChecking) {
      if (!notificationShortcut || !Notification.isSupported()) {
        finishCheck(false, {error: 'Use the owned installed candidate for this Windows notification check.'}); return;
      }
      const notice = new Notification({title: 'Manhwa Studio check', body: 'Windows notification setup check completed. Your saved projects are unchanged.'});
      notice.on('failed', (_event, error) => finishCheck(false, {error}));
      notice.on('show', () => setTimeout(() => {
        try {
          const shortcut = shell.readShortcutLink(notificationShortcut);
          finishCheck(shortcut.appUserModelId === notificationAppId && !!shortcut.toastActivatorClsid,
            {packaged: app.isPackaged, engineVersion: client.status.state === 'ready' ? client.status.engine.engineVersion : null,
              shortcut, nativeShowEvent: true, userSawToast: false, clickTested: false});
        } catch (error) { finishCheck(false, {error: String(error)}); }
      }, 1000));
      notice.show(); return;
    }
    if (homeChecking) {
      const details = await runHomeCheck(window, reportDirectory);
      finishCheck(true, details); return;
    }
    if (realChapterChecking) {
      const details = await runRealChapterCheck(window, process.env.MANHWA_CHECK_REAL_CHAPTER ?? '', reportDirectory);
      finishCheck(true, { ...details, packaged: app.isPackaged, engineVersion: client.status.state === 'ready' ? client.status.engine.engineVersion : null }); return;
    }
    if (releaseChecking) {
      const details = await runReleaseCheck(window, process.env.MANHWA_CHECK_RELEASE_FIXTURE ?? '', reportDirectory);
      finishCheck(true, { ...details, packaged: app.isPackaged, engineVersion: client.status.state === 'ready' ? client.status.engine.engineVersion : null }); return;
    }
    if (exportChecking) {
      const details = await runExportCheck(window, process.env.MANHWA_CHECK_EXPORT_FIXTURE ?? '', reportDirectory, outputEvents, () => projects.confirmClose(), () => exportWindow?.browserWindow);
      finishCheck(true, { ...details, packaged: app.isPackaged, engineVersion: client.status.state === 'ready' ? client.status.engine.engineVersion : null }); return;
    }
    if (audioChecking) {
      const details = await runAudioCheck(window, process.env.MANHWA_CHECK_AUDIO_FIXTURE ?? '', reportDirectory);
      finishCheck(true, { ...details, packaged: app.isPackaged, engineVersion: client.status.state === 'ready' ? client.status.engine.engineVersion : null }); return;
    }
    if (storyChecking) {
      const details = await runStoryCheck(window, process.env.MANHWA_CHECK_STORY_FIXTURE ?? '', reportDirectory);
      finishCheck(true, { ...details, packaged: app.isPackaged, engineVersion: client.status.state === 'ready' ? client.status.engine.engineVersion : null }); return;
    }
    if (panelChecking) {
      const details = await runPanelCheck(window, process.env.MANHWA_CHECK_PANEL_FIXTURE ?? '', reportDirectory);
      finishCheck(true, { ...details, startupMs: performance.now() - started, packaged: app.isPackaged,
        engineVersion: client.status.state === 'ready' ? client.status.engine.engineVersion : null }); return;
    }
    if (layoutChecking) {
      const details = process.argv.includes('--inspector-check') ? await runInspectorCheck(window, reportDirectory) : await runLayoutCheck(window, reportDirectory);
      const accessibility = acceptanceChecking ? await runAccessibilityCheck(window, reportDirectory) : {};
      finishCheck(true, { ...details, ...accessibility, packaged: app.isPackaged }); return;
    }
    if (stateChecking) {
      const details = await runStateCheck(window, process.env.MANHWA_CHECK_STATE_DIR ?? '', reportDirectory);
      finishCheck(true, { ...details, packaged: app.isPackaged }); return;
    }
    if (playbackChecking) {
      const details = await runPlaybackCheck(window, reportDirectory);
      finishCheck(true, { ...details, packaged: app.isPackaged, checkElapsedMs: Math.round(performance.now() - started),
        enginePid: client.pid, engineWorkingSetBytes: await engineMemory(), memory: app.getAppMetrics().map(metric => ({ type: metric.type, pid: metric.pid, workingSetKiB: metric.memory.workingSetSize })) }); return;
    }
    if (projectChecking) {
      if (qualityChecking) { const details = await runQualityCheck(window, reportDirectory); finishCheck(true, { ...details, packaged: app.isPackaged }); return; }
      const details = await runProjectCheck(window, root, actualProjectCheck);
      finishCheck(true, details); return;
    }
    const details = await window.webContents.executeJavaScript(`(async () => {
      const status = await window.manhwa.getServiceStatus();
      // Allow React to consume the status event before inspecting visible content.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return { status, bridgeMethods: Object.keys(window.manhwa).sort(),
        nodeExposed: typeof window.require !== 'undefined' || typeof window.process !== 'undefined',
        heading: document.querySelector('h1')?.textContent,
        visibleState: document.querySelector('[data-service-state]')?.getAttribute('data-service-state'),
        retryVisible: !!document.querySelector('[data-retry-service]'),
        bodyText: document.body.innerText };
    })()`);
    const expectedState = expectedError ? 'error' : 'ready';
    const ok = details.status.state === expectedState && details.visibleState === expectedState
      && details.heading === 'A new story starts here.' && !details.nodeExposed
      && details.bridgeMethods.join(',') === 'audioAction,convertVideo,createProject,editPanels,exportAction,getEffectFrame,getPanelPage,getPanelSource,getPreviewPage,getServiceStatus,importPanels,listHomeProjects,listLibraryTitles,musicAction,onProjectChanged,onRenderChanged,onServiceStatus,openProject,panelCopies,preparePlayback,projectHistory,reloadProject,renameProject,retryService,saveProject,showExportWindow,storyAction,upscaleAction'
      && (!expectedError || details.retryVisible);
    const screenshot = await window.webContents.capturePage();
    mkdirSync(reportDirectory, { recursive: true });
    writeFileSync(path.join(reportDirectory, expectedError ? 'frontend-error-check.png' : 'frontend-startup-check.png'), screenshot.toPNG());
    details.mode = devURL ? 'development' : 'compiled';
    details.packaged = app.isPackaged;
    details.newProjectDefaultPath = nextUntitledProjectPath(projectsDirectory);
    details.runtimes = {electron: process.versions.electron, chromium: process.versions.chrome, node: process.versions.node};
    details.startupMs = Math.round(performance.now() - started);
    details.enginePid = client.pid;
    details.engineWorkingSetBytes = await engineMemory();
    details.memory = app.getAppMetrics().map(metric => ({ type: metric.type, pid: metric.pid, workingSetKiB: metric.memory.workingSetSize }));
    finishCheck(ok, details);
  }
}).catch(error => {
  if (checking) finishCheck(false, { error: String(error) });
  else { console.error(error); client.stop(); app.quit(); }
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { musicListener.stop(); client.stop(); });
