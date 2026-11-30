export const PROTOCOL_VERSION = 1;
import { isPanelQualityJob, type PanelQualityJob, isUpscaylConfig, isUpscaylJob, type UpscaylConfig, type UpscaylJob, type UpscaylRequest, type UpscaylResult } from './upscayl-contracts';
export * from './upscayl-contracts';
export const MAX_MESSAGE_BYTES = 65536;

export interface EngineInfo {
  status: 'ready';
  protocolVersion: 1;
  engineVersion: string;
  pythonVersion: string;
  capabilities: string[];
  diagnostics?: string[];
}

export type ServiceStatus =
  | { state: 'starting'; message: string }
  | { state: 'ready'; message: string; engine: EngineInfo }
  | { state: 'error'; message: string; action: string };

export const PROJECT_ACCOUNTS = ['dsnvr2', '2dsnvr', 'sylver193', 'denvnoir'] as const;
export type ProjectAccount = typeof PROJECT_ACCOUNTS[number];
export interface ProjectCreation { account: ProjectAccount; name: string }
export interface HomeProject { name: string; account: ProjectAccount | null; filePath: string; modified: number }
export interface LibraryTitleSuggestion { name: string; modified: number }

export interface DesktopAPI {
  listHomeProjects(): Promise<HomeProject[]>;
  listLibraryTitles(account: ProjectAccount): Promise<LibraryTitleSuggestion[]>;
  convertVideo(action: 'start' | 'status' | 'cancel' | 'open-folder' | 'play-output'): Promise<ExportResult>;
  upscaleAction(projectId: string, revision: number, request: UpscaylRequest): Promise<UpscaylResult>;
  getPreviewPage(projectId: string, revision: number, offset: number, captionOffset: number): Promise<PreviewPage>;
  getEffectFrame(projectId: string, revision: number, request: EffectFrameRequest): Promise<EffectFrame>;
  panelCopies(projectId: string, revision: number, request: PanelCopyRequest): Promise<PanelCopyResult>;
  exportAction(projectId: string, revision: number, request: ExportRequest): Promise<ExportResult>;
  onRenderChanged(callback: (job: RenderJob) => void): () => void;
  showExportWindow(projectId: string, revision: number, jobId: string): Promise<void>;
  getServiceStatus(): Promise<ServiceStatus>;
  retryService(): Promise<ServiceStatus>;
  onServiceStatus(callback: (status: ServiceStatus) => void): () => void;
  openProject(filename?: string): Promise<ProjectOpenResult>;
  createProject(options?: ProjectCreation): Promise<ProjectOpenResult>;
  reloadProject(): Promise<ProjectOpenResult>;
  getPanelPage(projectId: string, offset: number): Promise<PanelPage>;
  preparePlayback(projectId: string): Promise<PlaybackResult>;
  renameProject(projectId: string, revision: number, name: string): Promise<ProjectOpenResult>;
  projectHistory(projectId: string, revision: number, direction: 'undo' | 'redo'): Promise<ProjectOpenResult>;
  saveProject(projectId: string, revision: number, saveAs: boolean): Promise<ProjectOpenResult>;
  importPanels(projectId: string, revision: number, files?: File[]): Promise<ProjectOpenResult>;
  editPanels(projectId: string, revision: number, edit: PanelEdit): Promise<ProjectOpenResult>;
  getPanelSource(projectId: string, revision: number, index: number): Promise<string | null>;
  onProjectChanged(callback: (snapshot: ProjectOpenResult) => void): () => void;
  storyAction(projectId: string, revision: number, request: StoryRequest): Promise<StoryResult>;
  audioAction(projectId: string, revision: number, request: AudioRequest): Promise<AudioResult>;
  musicAction(command: string, params: Record<string, unknown>): Promise<unknown>;
}

export interface MusicVideoCandidate { videoId:string; title:string; channelTitle:string; url:string; channelId?:string; publishedAt?:string; thumbnailUrl?:string; durationSeconds?:number; live?:boolean }
export interface MusicPlaylistCandidate { playlistId:string; title:string; channelTitle:string; url:string; thumbnailUrl?:string }
export interface MusicDownloadJob {
  kind:'music-download-job'; jobId:string; videoId:string; state:'queued'|'resolving'|'downloading'|'validating'|'cancelling'|'ready'|'error'|'cancelled';
  downloadedBytes:number; totalBytes:number|null; percent:number|null; attempt:number; assetId:string; reused:boolean; errorCode:string; message:string;
}
export interface MusicAsset { assetId:string; videoId:string; title?:string; filename:string; bytes:number; durationSeconds:number; sha256:string }
export interface MusicLibraryPage { kind:'music-library-page'; offset:number; total:number; budgetBytes:number; usedBytes:number; items:MusicAsset[] }
export interface EngineMusicAsset extends MusicAsset { kind:'music-asset'; path:string }
export function isMusicDownloadJob(v:unknown):v is MusicDownloadJob {
  return isRecord(v)&&v.kind==='music-download-job'&&typeof v.jobId==='string'&&/^[a-f0-9]{32}$/.test(v.jobId)
    &&typeof v.videoId==='string'&&/^[A-Za-z0-9_-]{11}$/.test(v.videoId)&&['queued','resolving','downloading','validating','cancelling','ready','error','cancelled'].includes(String(v.state))
    &&integer(v.downloadedBytes)&&Number(v.downloadedBytes)<=200*1024**2&&(v.totalBytes===null||(integer(v.totalBytes)&&Number(v.totalBytes)<=200*1024**2))
    &&(v.percent===null||(finiteNumber(v.percent)&&v.percent>=0&&v.percent<=100))&&integer(v.attempt)
    &&typeof v.assetId==='string'&&(v.assetId===''||/^[a-f0-9]{64}$/.test(v.assetId))&&(v.state!=='ready'||v.assetId.length===64)
    &&typeof v.reused==='boolean'&&typeof v.errorCode==='string'&&typeof v.message==='string'&&v.message.length<=1200;
}
function musicAsset(v:unknown):v is MusicAsset {
  return isRecord(v)&&typeof v.assetId==='string'&&/^[a-f0-9]{64}$/.test(v.assetId)&&v.sha256===v.assetId
    &&typeof v.videoId==='string'&&/^[A-Za-z0-9_-]{11}$/.test(v.videoId)&&typeof v.filename==='string'&&/^audio\.(mp3|ogg|m4a|flac|wav)$/.test(v.filename)
    &&integer(v.bytes)&&Number(v.bytes)>0&&Number(v.bytes)<=200*1024**2&&finiteNumber(v.durationSeconds)&&v.durationSeconds>0&&v.durationSeconds<=1200
    &&(v.title===undefined||(typeof v.title==='string'&&v.title.length<=300));
}
export function isMusicLibraryPage(v:unknown):v is MusicLibraryPage {
  return isRecord(v)&&v.kind==='music-library-page'&&integer(v.offset)&&integer(v.total)&&integer(v.budgetBytes)&&integer(v.usedBytes)
    &&Array.isArray(v.items)&&v.items.length<=40&&v.items.every(musicAsset);
}
export function isEngineMusicAsset(v:unknown):v is EngineMusicAsset {
  return musicAsset(v)&&isRecord(v)&&v.kind==='music-asset'&&typeof v.path==='string'&&v.path.length<=8192;
}
export type MusicCatalogResult =
  | MusicDownloadJob | MusicLibraryPage | EngineMusicAsset
  | { kind:'music-candidates'; query:string; items:MusicVideoCandidate[] }
  | { kind:'music-playlists'; channelId:string; items:MusicPlaylistCandidate[] }
  | { kind:'music-playlist-items'; playlistId:string; items:MusicVideoCandidate[] };
export function isMusicCatalogResult(value:unknown): value is MusicCatalogResult {
  if(isMusicDownloadJob(value)||isMusicLibraryPage(value)||isEngineMusicAsset(value)) return true;
  if(!isRecord(value)||!Array.isArray(value.items)||value.items.length>25) return false;
  const video=(item:unknown)=>isRecord(item)&&/^[A-Za-z0-9_-]{11}$/.test(String(item.videoId??''))&&typeof item.title==='string'&&item.title.length<=300&&typeof item.channelTitle==='string'&&item.channelTitle.length<=200&&item.url===`https://www.youtube.com/watch?v=${item.videoId}`
    &&(item.channelId===undefined||typeof item.channelId==='string')&&(item.publishedAt===undefined||typeof item.publishedAt==='string')&&(item.thumbnailUrl===undefined||typeof item.thumbnailUrl==='string')
    &&(item.durationSeconds===undefined||(integer(item.durationSeconds)&&item.durationSeconds<=3600))&&(item.live===undefined||typeof item.live==='boolean');
  if(value.kind==='music-candidates') return typeof value.query==='string'&&value.query.length<=120&&value.items.every(video);
  if(value.kind==='music-playlist-items') return typeof value.playlistId==='string'&&/^[A-Za-z0-9_-]{10,80}$/.test(value.playlistId)&&value.items.every(video);
  if(value.kind==='music-playlists') return value.channelId==='UCrKZcyOJVWnJ60zM1XWllNw'&&value.items.every(item=>isRecord(item)&&/^[A-Za-z0-9_-]{10,80}$/.test(String(item.playlistId??''))&&typeof item.title==='string'&&item.title.length<=300&&typeof item.channelTitle==='string'&&typeof item.url==='string'&&item.url===`https://www.youtube.com/playlist?list=${item.playlistId}`&&(item.thumbnailUrl===undefined||typeof item.thumbnailUrl==='string'));
  return false;
}

export type PanelTiming = [number, number, number];
export interface TimelinePage {
  kind: 'timeline-page'; projectId: string; revision: number; offset: number; total: number; timings: PanelTiming[];
}
export interface PlaybackJob {
  kind: 'playback-job'; projectId: string; revision: number; jobId: string;
  state: 'preparing' | 'ready' | 'error' | 'cancelled'; message: string;
  audioPath: string; duration: number; speed: number; pitch: number; cutCount: number;
}
export interface PlaybackSource {
  projectId: string; revision: number; mediaUrl: string; duration: number; speed: number; pitch: number; cutCount: number; timings: PanelTiming[];
}
export type PlaybackResult = { kind: 'ready'; source: PlaybackSource } | { kind: 'error'; message: string };
export function isPlaybackResult(value: unknown): value is PlaybackResult {
  return isRecord(value) && (value.kind === 'ready' ? isPlaybackSource(value.source) : value.kind === 'error' && typeof value.message === 'string');
}

export const PANEL_PAGE_SIZE = 40;
export type CropRect = [number, number, number, number];
export type PanelEdit =
  | { command: 'panel.marker'; changes: { index: number; time: number | null } }
  | { command: 'panel.order'; changes: { action: 'reverse' | 'original' } }
  | { command: 'panel.organize'; changes: { indices: number[]; action: 'move'; to: number } | { indices: number[]; action: 'duplicate' | 'remove' } }
  | { command: 'panel.settings'; changes: { indices: number[]; field: 'effect' | 'zoom_anchor'; value: string } }
  | { command: 'panel.duration'; changes: { indices: number[]; seconds: number } }
  | { command: 'panel.timing'; changes: { index: number; start: number; end: number } }
  | { command: 'panel.crop'; changes: { index: number; rect: CropRect | null } };
export const MOTIONS = ['zoom_in', 'slide_left', 'slide_right', 'slide_up', 'slide_down'];
export const ZOOM_ANCHORS = ['center', 'top', 'bottom', 'left', 'right', 'custom'];
export function isCropRect(value: unknown): value is CropRect {
  return Array.isArray(value) && value.length === 4 && value.every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1)
    && value[2] > 0 && value[3] > 0 && value[0] + value[2] <= 1.0000001 && value[1] + value[3] <= 1.0000001;
}
export function isPanelEdit(value: unknown): value is PanelEdit {
  if (!isRecord(value) || Object.keys(value).sort().join() !== 'changes,command' || !isRecord(value.changes)) return false;
  const p = value.changes;
  const keys = (expected: string[]) => Object.keys(p).sort().join() === expected.sort().join();
  const index = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v < 50000;
  const selection = Array.isArray(p.indices) && p.indices.length > 0 && p.indices.length <= 1000 && p.indices.every(index) && new Set(p.indices).size === p.indices.length;
  const time = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 86400;
  switch (value.command) {
    case 'panel.marker': return keys(['index', 'time']) && index(p.index) && (p.time === null || time(p.time));
    case 'panel.order': return keys(['action']) && ['reverse', 'original'].includes(String(p.action));
    case 'panel.organize': return selection && (p.action === 'move' ? keys(['indices', 'action', 'to']) && index(p.to) : keys(['indices', 'action']) && ['duplicate', 'remove'].includes(String(p.action)));
    case 'panel.settings': return selection && keys(['indices', 'field', 'value']) && typeof p.value === 'string'
      && (p.field === 'effect' ? MOTIONS.includes(p.value) : p.field === 'zoom_anchor' && ZOOM_ANCHORS.includes(p.value));
    case 'panel.duration': return selection && keys(['indices', 'seconds']) && time(p.seconds) && Number(p.seconds) >= .05;
    case 'panel.timing': return keys(['index', 'start', 'end']) && index(p.index) && time(p.start) && time(p.end) && Number(p.end) > Number(p.start);
    case 'panel.crop': return keys(['index', 'rect']) && index(p.index) && (p.rect === null || isCropRect(p.rect));
    default: return false;
  }
}
export interface ProjectSummary {
  imageVideo?: ImageVideoSettings;
  kind: 'project'; projectId: string; name: string; filePath: string;
  resolution: [number, number]; fps: number; panelCount: number;
  warningCount: number; missingPanelCount: number; duration: number; audioMissing: boolean;
  revision: number; dirty: boolean; canUndo: boolean; canRedo: boolean; undoLabel: string; redoLabel: string;
  autosaveState: 'none' | 'saved' | 'error'; autosaveMessage: string; recovered: boolean; schemaVersion: 1;
  readiness: { hasNarration: boolean; paragraphCount: number; wordCount: number; captionCount: number; firstPanelIssue: number | null };
}
export interface RecoveryCandidate {
  kind: 'recovery'; available: boolean; token: string; name: string; timestamp: number; conflict: boolean; message: string;
}
export function isRecoveryCandidate(value: unknown): value is RecoveryCandidate {
  return isRecord(value) && value.kind === 'recovery' && typeof value.available === 'boolean'
    && typeof value.token === 'string' && (!value.available || /^[a-f0-9]{64}$/.test(value.token))
    && typeof value.name === 'string' && finiteNumber(value.timestamp) && typeof value.conflict === 'boolean' && typeof value.message === 'string';
}
export interface EnginePanel {
  index: number; id: string; label: string; sourcePath: string; mediaPath: string;
  issue: 'crop-unavailable' | 'image-missing' | 'image-unsupported' | 'source-missing' | null;
  issuePath: string; cropped: boolean; startTime: number; endTime: number; markerTime: number | null; effect: string; zoomAnchor: string; cropRect: CropRect | null; narration: string;
}
export interface EnginePanelPage {
  kind: 'panel-page'; projectId: string; revision: number; offset: number; total: number; panels: EnginePanel[];
}
export interface PanelInfo extends Omit<EnginePanel, 'mediaPath'> {
  mediaUrl: string | null; thumbnailUrl: string | null;
}
export interface PanelPage extends Omit<EnginePanelPage, 'panels'> { panels: PanelInfo[] }
export type ProjectOpenResult =
  | { kind: 'cancelled' }
  | { kind: 'opened'; project: ProjectSummary; page: PanelPage }
  | { kind: 'error'; message: string; action: string };

const finiteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const integer = (value: unknown): value is number => finiteNumber(value) && Number.isInteger(value);
export function isTimelinePage(value: unknown): value is TimelinePage {
  return isRecord(value) && value.kind === 'timeline-page' && typeof value.projectId === 'string' && integer(value.revision)
    && integer(value.offset) && integer(value.total) && value.total <= 50000 && value.offset <= value.total
    && Array.isArray(value.timings) && value.timings.length <= 500 && value.offset + value.timings.length <= value.total
    && (value.offset === value.total || value.timings.length > 0)
    && value.timings.every((t, i) => Array.isArray(t) && t.length === 3 && t[0] === Number(value.offset) + i && t.every(finiteNumber));
}
export function isPlaybackJob(value: unknown): value is PlaybackJob {
  return isRecord(value) && value.kind === 'playback-job' && typeof value.projectId === 'string' && integer(value.revision)
    && typeof value.jobId === 'string' && ['preparing', 'ready', 'error', 'cancelled'].includes(String(value.state))
    && typeof value.message === 'string' && typeof value.audioPath === 'string' && finiteNumber(value.duration)
    && finiteNumber(value.speed) && value.speed >= .5 && value.speed <= 2 && typeof value.pitch === 'number'
    && Number.isInteger(value.pitch) && value.pitch >= -12 && value.pitch <= 12 && integer(value.cutCount)
    && (value.state !== 'ready' || (value.duration > 0 && value.audioPath.length > 0));
}
export function isPlaybackSource(value: unknown): value is PlaybackSource {
  return isRecord(value) && typeof value.projectId === 'string' && typeof value.mediaUrl === 'string'
    && /^manhwa-media:\/\/project\/[a-f0-9-]{36}\/audio$/.test(value.mediaUrl)
    && isPlaybackJob({ ...value, kind: 'playback-job', jobId: '', message: '', state: 'ready', audioPath: 'processed.wav' })
    && Array.isArray(value.timings) && value.timings.length <= 50000
    && value.timings.every((t, i) => Array.isArray(t) && t.length === 3 && t[0] === i && t.every(finiteNumber));
}
export function isProjectSummary(value: unknown): value is ProjectSummary {
  return isRecord(value) && (value.imageVideo === undefined || isImageVideoSettings(value.imageVideo)) && value.kind === 'project' && typeof value.projectId === 'string'
    && typeof value.name === 'string' && typeof value.filePath === 'string'
    && Array.isArray(value.resolution) && value.resolution.length === 2
    && value.resolution.every(item => integer(item) && item > 0)
    && finiteNumber(value.fps) && value.fps > 0 && integer(value.panelCount) && value.panelCount <= 50000
    && integer(value.warningCount) && value.warningCount <= value.panelCount
    && integer(value.missingPanelCount) && value.missingPanelCount <= value.panelCount
    && finiteNumber(value.duration) && typeof value.audioMissing === 'boolean'
    && integer(value.revision) && typeof value.dirty === 'boolean' && typeof value.canUndo === 'boolean' && typeof value.canRedo === 'boolean'
    && typeof value.undoLabel === 'string' && typeof value.redoLabel === 'string' && ['none', 'saved', 'error'].includes(String(value.autosaveState))
    && typeof value.autosaveMessage === 'string' && typeof value.recovered === 'boolean' && value.schemaVersion === 1
    && isRecord(value.readiness) && typeof value.readiness.hasNarration === 'boolean'
    && integer(value.readiness.paragraphCount) && integer(value.readiness.wordCount) && integer(value.readiness.captionCount)
    && (value.readiness.firstPanelIssue === null || (integer(value.readiness.firstPanelIssue) && value.readiness.firstPanelIssue < value.panelCount));
}
function isPanel(value: unknown): value is EnginePanel {
  return isRecord(value) && integer(value.index)
    && ['id', 'label', 'sourcePath', 'issuePath', 'effect', 'zoomAnchor', 'narration'].every(key => typeof value[key] === 'string')
    && (value.cropRect === null || isCropRect(value.cropRect))
    && (value.issue === null || ['crop-unavailable', 'image-missing', 'image-unsupported', 'source-missing'].includes(String(value.issue)))
    && typeof value.cropped === 'boolean' && finiteNumber(value.startTime) && finiteNumber(value.endTime)
    && (value.markerTime === null || finiteNumber(value.markerTime));
}
export function isEnginePanelPage(value: unknown): value is EnginePanelPage {
  return isRecord(value) && value.kind === 'panel-page' && typeof value.projectId === 'string' && integer(value.revision)
    && integer(value.offset) && integer(value.total) && value.offset <= value.total
    && Array.isArray(value.panels) && value.panels.length <= PANEL_PAGE_SIZE
    && value.offset + value.panels.length <= value.total
    && (value.offset === value.total || value.panels.length > 0)
    && value.panels.every((panel, i) => isPanel(panel) && panel.index === Number(value.offset) + i
      && isRecord(panel) && typeof panel.mediaPath === 'string');
}
function isMediaUrl(value: unknown): boolean {
  return value === null || (typeof value === 'string' && /^manhwa-media:\/\/project\/[a-f0-9-]+\/(preview|thumbnail)$/.test(value));
}
export function isPanelPage(value: unknown): value is PanelPage {
  if (!isRecord(value) || !Array.isArray(value.panels)) return false;
  const enginePage = { ...value, panels: value.panels.map(panel => isRecord(panel) ? { ...panel, mediaPath: '' } : panel) };
  return isEnginePanelPage(enginePage) && value.panels.every(panel => isRecord(panel)
    && isMediaUrl(panel.mediaUrl) && isMediaUrl(panel.thumbnailUrl));
}
export function isProjectOpenResult(value: unknown): value is ProjectOpenResult {
  if (!isRecord(value)) return false;
  if (value.kind === 'cancelled') return true;
  if (value.kind === 'error') return typeof value.message === 'string' && typeof value.action === 'string';
  return value.kind === 'opened' && isProjectSummary(value.project) && isPanelPage(value.page)
    && value.project.projectId === value.page.projectId && value.project.panelCount === value.page.total && value.project.revision === value.page.revision;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isEngineInfo(value: unknown): value is EngineInfo {
  return isRecord(value) && value.status === 'ready' && value.protocolVersion === 1
    && typeof value.engineVersion === 'string' && typeof value.pythonVersion === 'string'
    && Array.isArray(value.capabilities) && value.capabilities.every(item => typeof item === 'string')
    && value.capabilities.includes('service.handshake') && value.capabilities.includes('service.status')
    && (value.diagnostics === undefined || (Array.isArray(value.diagnostics) && value.diagnostics.length <= 12 && value.diagnostics.every(item => typeof item === 'string' && item.length <= 500)));
}

export function isServiceStatus(value: unknown): value is ServiceStatus {
  if (!isRecord(value) || typeof value.message !== 'string') return false;
  if (value.state === 'starting') return true;
  if (value.state === 'error') return typeof value.action === 'string';
  return value.state === 'ready' && isEngineInfo(value.engine);
}

export interface StoryMismatch {
  index: number; kind: string; script: string; recognized: string; excerpt: boolean;
  start: number; end: number; panelIndex: number; scriptOffset: number;
}
export interface StoryPage {
  kind: 'story-page'; projectId: string; revision: number; offset: number; length: number; total: number; text: string;
  paragraphCount: number; wordCount: number; narration: string; audioAvailable: boolean; transcriptionAvailable: boolean;
  mismatchOffset: number; mismatchTotal: number; mismatches: StoryMismatch[];
}
export interface TranscriptionJob {
  kind: 'transcription-job'; projectId: string; revision: number; jobId: string;
  state: 'preparing' | 'transcribing' | 'ready' | 'error' | 'cancelled'; message: string;
}
export type StoryRequest =
  | { action: 'read'; offset: number; mismatchOffset: number }
  | { action: 'replace'; offset: number; length: number; text: string }
  | { action: 'import-script' | 'import-audio' | 'import-transcript' | 'start' }
  | { action: 'status' | 'cancel' | 'apply'; jobId: string }
  | { action: 'draft'; dirty: boolean; pending?: Extract<StoryRequest, { action: 'replace' }> | null };
export type StoryResult = StoryPage | TranscriptionJob | ProjectOpenResult;
export function isStoryRequest(value: unknown): value is StoryRequest {
  if (!isRecord(value)) return false;
  const keys = (expected: string[]) => Object.keys(value).sort().join() === expected.sort().join();
  switch (value.action) {
    case 'read': return keys(['action', 'offset', 'mismatchOffset']) && integer(value.offset) && integer(value.mismatchOffset);
    case 'replace': return keys(['action', 'offset', 'length', 'text']) && integer(value.offset) && integer(value.length) && value.length <= 4000
      && typeof value.text === 'string' && Array.from(value.text).length <= 4000 && !value.text.includes('\0');
    case 'import-script': case 'import-audio': case 'import-transcript': case 'start': return keys(['action']);
    case 'draft': return (keys(['action', 'dirty']) || keys(['action', 'dirty', 'pending'])) && typeof value.dirty === 'boolean' && (value.pending == null || (isRecord(value.pending) && value.pending.action === 'replace' && isStoryRequest(value.pending)));
    case 'status': case 'cancel': case 'apply': return keys(['action', 'jobId']) && typeof value.jobId === 'string' && value.jobId.length > 0 && value.jobId.length <= 128;
    default: return false;
  }
}
export function isStoryPage(value: unknown): value is StoryPage {
  return isRecord(value) && value.kind === 'story-page' && typeof value.projectId === 'string' && integer(value.revision)
    && integer(value.offset) && integer(value.length) && value.length <= 4000 && integer(value.total) && value.offset + value.length <= value.total
    && typeof value.text === 'string' && Array.from(value.text).length === value.length
    && integer(value.paragraphCount) && integer(value.wordCount) && typeof value.narration === 'string'
    && typeof value.audioAvailable === 'boolean' && typeof value.transcriptionAvailable === 'boolean'
    && integer(value.mismatchOffset) && integer(value.mismatchTotal) && value.mismatchOffset <= value.mismatchTotal
    && Array.isArray(value.mismatches) && value.mismatches.length <= 5 && value.mismatchOffset + value.mismatches.length <= value.mismatchTotal
    && (value.mismatchOffset === value.mismatchTotal || value.mismatches.length > 0)
    && value.mismatches.every((item, index) => isRecord(item) && item.index === Number(value.mismatchOffset) + index
      && ['Different words', 'Missing from transcript', 'Extra in transcript'].includes(String(item.kind))
      && typeof item.script === 'string' && typeof item.recognized === 'string' && typeof item.excerpt === 'boolean'
      && finiteNumber(item.start) && finiteNumber(item.end) && item.end >= item.start
      && typeof item.panelIndex === 'number' && Number.isInteger(item.panelIndex) && item.panelIndex >= -1 && item.panelIndex < 50000 && integer(item.scriptOffset));
}
export function isTranscriptionJob(value: unknown): value is TranscriptionJob {
  return isRecord(value) && value.kind === 'transcription-job' && typeof value.projectId === 'string' && integer(value.revision)
    && typeof value.jobId === 'string' && value.jobId.length > 0 && value.jobId.length <= 128
    && ['preparing', 'transcribing', 'ready', 'error', 'cancelled'].includes(String(value.state)) && typeof value.message === 'string';
}
export function isStoryResult(value: unknown): value is StoryResult {
  return isStoryPage(value) || isTranscriptionJob(value) || isProjectOpenResult(value);
}
export interface AudioWord {
  index: number; text: string; start: number; end: number; originalStart: number | null; originalEnd: number | null; panelIndex: number;
}
export interface AudioPage {
  kind: 'audio-page'; projectId: string; revision: number; offset: number; total: number; words: AudioWord[];
  canCut: boolean; cutReason: string; speed: number; pitch: number; cutCount: number;
  music: string; musicEnabled: boolean; musicVolume: number; musicMissing: boolean; legacyMusic: boolean;
  musicSourceStart:number; musicSourceEnd:number; musicSourceDuration:number; musicStart:number; musicEnd:number; musicLoop:boolean; musicFadeIn:number; musicFadeOut:number; musicDucking:boolean;
  musicPreviewUrl?:string|null;
}
export interface Waveform {
  kind: 'waveform'; projectId: string; revision: number; jobId: string; duration: number; peaks: number[];
}
export type AudioRequest =
  | { action: 'use-music'; assetId: string }
  | { action: 'read'; offset: number }
  | { action: 'locate'; seconds: number }
  | { action: 'cut'; first: number; last: number }
  | { action: 'settings'; speed: number; pitch: number; volume: number; enabled: boolean; musicSourceStart?:number; musicSourceEnd?:number; musicStart?:number; musicEnd?:number; musicLoop?:boolean; musicFadeIn?:number; musicFadeOut?:number; musicDucking?:boolean }
  | { action: 'import-music' | 'remove-music' | 'waveform' | 'cancel-preview' }
  | { action: 'music-settings'; volume: number; enabled: boolean }
  | { action: 'draft'; dirty: boolean; pending?: Extract<AudioRequest, { action: 'settings' }> | null };
export type AudioResult = AudioPage | Waveform | ProjectOpenResult;
export function isAudioRequest(value: unknown): value is AudioRequest {
  if (!isRecord(value)) return false;
  const keys = (names: string[]) => Object.keys(value).sort().join() === names.sort().join();
  switch (value.action) {
    case 'use-music': return keys(['action','assetId']) && typeof value.assetId === 'string' && /^[a-f0-9]{64}$/.test(value.assetId);
    case 'read': return keys(['action', 'offset']) && integer(value.offset) && value.offset <= 12000;
    case 'locate': return keys(['action', 'seconds']) && finiteNumber(value.seconds);
    case 'cut': return keys(['action', 'first', 'last']) && integer(value.first) && integer(value.last) && value.first < value.last && value.last <= 12000 && value.last - value.first <= 1000;
    case 'settings': {
      const base = keys(['action', 'speed', 'pitch', 'volume', 'enabled']);
      const extended = keys(['action','speed','pitch','volume','enabled','musicSourceStart','musicSourceEnd','musicStart','musicEnd','musicLoop','musicFadeIn','musicFadeOut','musicDucking']);
      return (base || extended) && typeof value.speed === 'number' && Number.isFinite(value.speed) && value.speed >= .5 && value.speed <= 2
        && typeof value.pitch === 'number' && Number.isInteger(value.pitch) && value.pitch >= -12 && value.pitch <= 12 && finiteNumber(value.volume) && value.volume <= 1 && typeof value.enabled === 'boolean'
        && (!extended || ['musicSourceStart','musicSourceEnd','musicStart','musicEnd','musicFadeIn','musicFadeOut'].every(key => finiteNumber(value[key]) && Number(value[key]) <= 3600)
          && typeof value.musicLoop === 'boolean' && typeof value.musicDucking === 'boolean'
          && (!value.musicSourceEnd || Number(value.musicSourceEnd) > Number(value.musicSourceStart))
          && (!value.musicEnd || Number(value.musicEnd) > Number(value.musicStart))
          && Number(value.musicFadeIn) <= 30 && Number(value.musicFadeOut) <= 30);
    }
    case 'draft': return (keys(['action', 'dirty']) || keys(['action', 'dirty', 'pending'])) && typeof value.dirty === 'boolean' && (value.pending == null || (isRecord(value.pending) && value.pending.action === 'settings' && isAudioRequest(value.pending)));
    case 'music-settings': return keys(['action', 'volume', 'enabled']) && finiteNumber(value.volume) && value.volume <= 1 && typeof value.enabled === 'boolean';
    case 'import-music': case 'remove-music': case 'waveform': case 'cancel-preview': return keys(['action']);
    default: return false;
  }
}
export function isAudioPage(value: unknown): value is AudioPage {
  return isRecord(value) && value.kind === 'audio-page' && typeof value.projectId === 'string' && integer(value.revision)
    && integer(value.offset) && integer(value.total) && value.total <= 12000 && value.offset <= value.total
    && Array.isArray(value.words) && value.words.length <= 100 && value.offset + value.words.length <= value.total
    && (value.offset === value.total || value.words.length > 0)
    && value.words.every((word, i) => isRecord(word) && word.index === Number(value.offset) + i && typeof word.text === 'string'
      && finiteNumber(word.start) && finiteNumber(word.end) && word.end >= word.start
      && (word.originalStart === null ? word.originalEnd === null : finiteNumber(word.originalStart) && finiteNumber(word.originalEnd) && word.originalEnd >= word.originalStart)
      && typeof word.panelIndex === 'number' && Number.isInteger(word.panelIndex) && word.panelIndex >= -1 && word.panelIndex < 50000)
    && typeof value.canCut === 'boolean' && typeof value.cutReason === 'string'
    && finiteNumber(value.speed) && value.speed >= .5 && value.speed <= 2 && typeof value.pitch === 'number' && Number.isInteger(value.pitch) && value.pitch >= -12 && value.pitch <= 12
    && integer(value.cutCount) && typeof value.music === 'string' && typeof value.musicEnabled === 'boolean'
    && finiteNumber(value.musicVolume) && value.musicVolume <= 1 && typeof value.musicMissing === 'boolean' && typeof value.legacyMusic === 'boolean'
    && ['musicSourceStart','musicSourceEnd','musicStart','musicEnd','musicFadeIn','musicFadeOut'].every(key=>finiteNumber(value[key])&&Number(value[key])<=3600)
    && finiteNumber(value.musicSourceDuration)&&value.musicSourceDuration<=3600
    && (value.musicPreviewUrl===undefined||value.musicPreviewUrl===null||(typeof value.musicPreviewUrl==='string'&&/^manhwa-media:\/\/music\/[a-f0-9-]{36}\/audio$/.test(value.musicPreviewUrl)))
    && typeof value.musicLoop==='boolean'&&typeof value.musicDucking==='boolean'
    && (!value.canCut || value.words.every(word => isRecord(word) && finiteNumber(word.originalStart) && finiteNumber(word.originalEnd)));
}
export function isWaveform(value: unknown): value is Waveform {
  return isRecord(value) && value.kind === 'waveform' && typeof value.projectId === 'string' && integer(value.revision)
    && typeof value.jobId === 'string' && value.jobId.length > 0 && finiteNumber(value.duration) && value.duration > 0
    && Array.isArray(value.peaks) && value.peaks.length > 0 && value.peaks.length <= 2048 && value.peaks.every(peak => finiteNumber(peak) && peak <= 1);
}
export function isAudioResult(value: unknown): value is AudioResult {
  return isAudioPage(value) || isWaveform(value) || isProjectOpenResult(value);
}
export interface CaptionStyle {
  font: string; font_size: number; vertical_position: number; normal_color: string; highlight_color: string;
  outline: number; shadow: number; all_caps: boolean; grouping: string; horizontal_alignment: string; horizontal_margin: number;
  font_weight: string; outline_color: string; shadow_color: string; timing_offset: number; highlight_mode: string;
}
export interface PreviewCaption { start: number; end: number; words: { text: string; start: number; end: number }[] }
export interface EffectFrameRequest { requestId: string; seconds: number; size: 180 | 360 | 720; action: 'render' | 'status' | 'cancel' }
export interface EffectFrame extends EffectFrameRequest {
  kind: 'effect-frame'; projectId: string; revision: number; sampleTime: number; panel: number;
  width: number; height: number; elapsed: number; state: 'pending' | 'ready' | 'error' | 'cancelled'; message: string; mediaUrl: string | null;
}
export type EngineEffectFrame = Omit<EffectFrame, 'mediaUrl' | 'action'> & { framePath: string };
export function isEffectFrameRequest(v: unknown): v is EffectFrameRequest {
  return isRecord(v) && Object.keys(v).sort().join() === 'action,requestId,seconds,size'
    && typeof v.requestId === 'string' && v.requestId.length > 0 && v.requestId.length <= 128
    && finiteNumber(v.seconds) && v.seconds >= 0 && [180,360,720].includes(Number(v.size)) && typeof v.size === 'number'
    && ['render','status','cancel'].includes(String(v.action));
}
function effectFrameShape(v: unknown): v is Record<string, unknown> {
  return isRecord(v) && v.kind === 'effect-frame' && typeof v.projectId === 'string'
    && integer(v.revision) && typeof v.requestId === 'string' && v.requestId.length > 0 && v.requestId.length <= 128
    && finiteNumber(v.seconds) && v.seconds >= 0 && finiteNumber(v.sampleTime) && v.sampleTime >= 0
    && [180,360,720].includes(Number(v.size)) && integer(v.panel)
    && integer(v.width) && Number(v.width) >= 2 && Number(v.width) <= 720
    && integer(v.height) && Number(v.height) >= 2 && Number(v.height) <= 720
    && finiteNumber(v.elapsed) && v.elapsed >= 0 && ['pending','ready','error','cancelled'].includes(String(v.state))
    && typeof v.message === 'string' && v.message.length <= 1000;
}
export function isEngineEffectFrame(v: unknown): v is EngineEffectFrame {
  return effectFrameShape(v) && typeof v.framePath === 'string' && v.framePath.length <= 8192 && (v.state !== 'ready' || v.framePath.length > 0);
}
export function isEffectFrame(v: unknown): v is EffectFrame {
  return effectFrameShape(v) && (v.mediaUrl === null || (typeof v.mediaUrl === 'string' && /^manhwa-media:\/\/project\/[a-f0-9-]{36}\/preview$/.test(v.mediaUrl))) && (v.state !== 'ready' || typeof v.mediaUrl === 'string');
}
export interface PreviewPage {
  kind: 'preview-page'; projectId: string; revision: number; offset: number; total: number; timings: PanelTiming[];
  captionOffset: number; captionTotal: number; captions: PreviewCaption[]; settings: CaptionStyle; fps: number; duration: number; resolution?: [number, number]; imageVideo?: ImageVideoSettings;
}
export function isPreviewPage(v: unknown): v is PreviewPage {
  if (!isRecord(v)) return false;
  return (v.imageVideo === undefined || isImageVideoSettings(v.imageVideo))
    && (v.resolution === undefined || (Array.isArray(v.resolution) && v.resolution.length === 2 && v.resolution.every(n => integer(n) && n > 0)))
    && isTimelinePage({ ...v, kind: 'timeline-page' }) && (v.timings as unknown[]).length <= 100
    && integer(v.captionOffset) && integer(v.captionTotal) && Number(v.captionTotal) <= 12000 && Number(v.captionOffset) <= Number(v.captionTotal)
    && Array.isArray(v.captions) && v.captions.length <= 100 && Number(v.captionOffset) + v.captions.length <= Number(v.captionTotal)
    && (v.captionOffset === v.captionTotal || v.captions.length > 0)
    && v.captions.every(c => isRecord(c) && finiteNumber(c.start) && finiteNumber(c.end) && c.end >= c.start
      && Array.isArray(c.words) && c.words.length <= 12000 && c.words.every(w => isRecord(w) && typeof w.text === 'string' && w.text.length <= 8192
        && finiteNumber(w.start) && finiteNumber(w.end) && w.end >= w.start))
    && isCaptionStyle(v.settings) && integer(v.fps) && Number(v.fps) >= 1 && Number(v.fps) <= 60 && finiteNumber(v.duration);
}
export interface ImageVideoSettings { mode: 'narrated' | 'images'; duration: number; turbulence: boolean; strength: number; speed: number }
export function isImageVideoSettings(v: unknown): v is ImageVideoSettings {
  return isRecord(v) && Object.keys(v).sort().join() === 'duration,mode,speed,strength,turbulence'
    && ['narrated','images'].includes(String(v.mode)) && typeof v.turbulence === 'boolean'
    && [['duration',.5,30],['strength',0,100],['speed',.1,3]].every(([key,lo,hi]) => typeof v[String(key)] === 'number' && Number.isFinite(v[String(key)]) && Number(v[String(key)]) >= Number(lo) && Number(v[String(key)]) <= Number(hi));
}
export interface ExportPage {
  kind: 'export-page'; projectId: string; revision: number; settings: CaptionStyle; resolution: [number, number]; fps: number;
  imageVideo?: ImageVideoSettings; previewIssues: string[]; exportIssues: string[]; warnings: string[]; duration: number;
}
export interface RenderJob {
  kind: 'render-job'; projectId: string; revision: number; jobId: string; mode: 'preview' | 'export'; state: 'rendering' | 'ready' | 'error' | 'cancelled';
  stage: string; completed: number; total: number; elapsed: number; message: string; outputName: string; duration: number; resolution?: [number, number]; mediaUrl: string | null;
}
export interface ExportWindowState {
  projectName: string; resolution: [number, number]; fps: number; panelCount: number; job: RenderJob;
}
export interface ExportWindowAPI {
  getState(): Promise<ExportWindowState>;
  action(action: 'cancel' | 'play-output' | 'open-folder' | 'fill-behind' | 'close' | 'playing'): Promise<ExportResult | void>;
  onChanged(callback: (state: ExportWindowState) => void): () => void;
  onPause(callback: () => void): () => void;
}
export type EngineRenderJob = Omit<RenderJob, 'mediaUrl'> & { videoPath: string };
export type ExportRequest = { action: 'read' | 'preview' | 'export' } | { action: 'draft'; dirty: boolean; pending?: Extract<ExportRequest, { action: 'settings' }> | null }
  | { action: 'settings'; settings: CaptionStyle; resolution: [number, number]; fps: number; imageVideo?: ImageVideoSettings }
  | { action: 'status' | 'cancel' | 'play-output' | 'open-folder' | 'fill-behind'; jobId: string };
export type ExportResult = ExportPage | RenderJob | ProjectOpenResult;
export function isCaptionStyle(v: unknown): v is CaptionStyle {
  if (!isRecord(v) || Object.keys(v).sort().join() !== 'all_caps,font,font_size,font_weight,grouping,highlight_color,highlight_mode,horizontal_alignment,horizontal_margin,normal_color,outline,outline_color,shadow,shadow_color,timing_offset,vertical_position') return false;
  return typeof v.font === 'string' && v.font.trim().length > 0 && v.font.length <= 128 && !/[,{}\\\r\n\u0000]/.test(v.font)
    && [['font_size',16,180],['vertical_position',0,1919],['horizontal_margin',0,540],['outline',0,20],['shadow',0,20]].every(([key,lo,hi]) => integer(v[String(key)]) && Number(v[String(key)]) >= Number(lo) && Number(v[String(key)]) <= Number(hi))
    && ['normal_color','highlight_color','outline_color','shadow_color'].every(key => typeof v[key] === 'string' && /^[a-f0-9]{6}$/i.test(String(v[key])))
    && ['auto','2','3','4'].includes(String(v.grouping)) && ['left','center','right'].includes(String(v.horizontal_alignment))
    && ['Regular','Medium','Bold','Extra Bold'].includes(String(v.font_weight)) && ['word','line'].includes(String(v.highlight_mode))
    && typeof v.all_caps === 'boolean' && typeof v.timing_offset === 'number' && Number.isFinite(v.timing_offset) && Math.abs(v.timing_offset) <= 10;
}
export function isExportRequest(v: unknown): v is ExportRequest {
  if (!isRecord(v)) return false;
  const keys = (...names: string[]) => Object.keys(v).sort().join() === names.sort().join();
  if (['read','preview','export'].includes(String(v.action))) return keys('action');
  if (v.action === 'draft') return (keys('action','dirty') || keys('action','dirty','pending')) && typeof v.dirty === 'boolean' && (v.pending == null || (isRecord(v.pending) && v.pending.action === 'settings' && isExportRequest(v.pending)));
  if (['status','cancel','play-output','open-folder','fill-behind'].includes(String(v.action))) return keys('action','jobId') && typeof v.jobId === 'string' && v.jobId.length > 0 && v.jobId.length <= 128;
  return v.action === 'settings' && (keys('action','settings','resolution','fps') || (keys('action','settings','resolution','fps','imageVideo') && isImageVideoSettings(v.imageVideo))) && isCaptionStyle(v.settings)
    && Array.isArray(v.resolution) && v.resolution.length === 2 && v.resolution.every(n => integer(n) && n >= 160 && n % 2 === 0)
    && v.resolution[0] <= 2160 && v.resolution[1] <= 3840 && v.resolution[0] * v.resolution[1] <= 8294400 && integer(v.fps) && v.fps >= 1 && v.fps <= 60;
}
export function isExportPage(v: unknown): v is ExportPage {
  return isRecord(v) && v.kind === 'export-page' && (v.imageVideo === undefined || isImageVideoSettings(v.imageVideo)) && typeof v.projectId === 'string' && integer(v.revision) && isCaptionStyle(v.settings)
    && Array.isArray(v.resolution) && v.resolution.length === 2 && v.resolution.every(n => integer(n) && n > 0) && finiteNumber(v.fps) && v.fps > 0 && finiteNumber(v.duration)
    && ['previewIssues','exportIssues','warnings'].every(key => Array.isArray(v[key]) && (v[key] as unknown[]).length <= 12 && (v[key] as unknown[]).every(item => typeof item === 'string' && item.length <= 8192));
}
function renderShape(v: unknown): v is Record<string, unknown> {
  return isRecord(v) && (v.resolution === undefined || (Array.isArray(v.resolution) && v.resolution.length === 2 && v.resolution.every(n => integer(n) && n > 0 && n <= 3840))) && v.kind === 'render-job' && typeof v.projectId === 'string' && integer(v.revision) && typeof v.jobId === 'string' && v.jobId.length > 0 && v.jobId.length <= 128
    && ['preview','export'].includes(String(v.mode)) && ['rendering','ready','error','cancelled'].includes(String(v.state)) && typeof v.stage === 'string'
    && ['panels','joining','encoding','complete','stopped'].includes(String(v.stage)) && integer(v.completed) && integer(v.total) && v.total <= 500 && v.completed <= v.total && finiteNumber(v.elapsed) && typeof v.message === 'string' && v.message.length <= 1200
    && typeof v.outputName === 'string' && v.outputName.length <= 256 && finiteNumber(v.duration);
}
export function isEngineRenderJob(v: unknown): v is EngineRenderJob { return renderShape(v) && typeof v.videoPath === 'string' && (v.state !== 'ready' || v.videoPath.length > 0); }
export function isRenderJob(v: unknown): v is RenderJob { return renderShape(v) && (v.mediaUrl === null || (typeof v.mediaUrl === 'string' && /^manhwa-media:\/\/project\/[a-f0-9-]{36}\/video$/.test(v.mediaUrl))) && (v.state !== 'ready' || typeof v.mediaUrl === 'string'); }
export function isExportResult(v: unknown): v is ExportResult { return isExportPage(v) || isRenderJob(v) || isProjectOpenResult(v); }
export type EngineResult = PanelQualityJob | UpscaylConfig | UpscaylJob | EngineEffectFrame | EngineInfo | ProjectSummary | EnginePanelPage | TimelinePage | PreviewPage | PlaybackJob | RecoveryCandidate | StoryPage | TranscriptionJob | AudioPage | Waveform | ExportPage | EngineRenderJob | EnginePanelCopyJob | MusicCatalogResult;

export type PanelCopyRequest = { action: 'start' } | { action: 'status' | 'cancel' | 'open-folder'; jobId: string };
export interface EnginePanelCopyJob {
  kind: 'panel-copy-job'; projectId: string; revision: number; jobId: string;
  state: 'copying' | 'ready' | 'cancelled' | 'error'; completed: number; total: number; message: string; folderPath: string;
}
export type PanelCopyJob = Omit<EnginePanelCopyJob, 'folderPath'> & { folderName: string };
export type PanelCopyResult = PanelCopyJob | { kind: 'cancelled' } | { kind: 'error'; message: string; action: string };
export function isPanelCopyRequest(v: unknown): v is PanelCopyRequest {
  return isRecord(v) && (v.action === 'start' ? Object.keys(v).join() === 'action' : ['status', 'cancel', 'open-folder'].includes(String(v.action))
    && Object.keys(v).sort().join() === 'action,jobId' && typeof v.jobId === 'string' && v.jobId.length > 0 && v.jobId.length <= 128);
}
function copyShape(v: unknown): v is Record<string, unknown> {
  return isRecord(v) && v.kind === 'panel-copy-job' && typeof v.projectId === 'string' && integer(v.revision)
    && typeof v.jobId === 'string' && v.jobId.length > 0 && v.jobId.length <= 128 && ['copying','ready','cancelled','error'].includes(String(v.state))
    && integer(v.completed) && integer(v.total) && v.total > 0 && v.total <= 500 && v.completed <= v.total && (v.state !== 'ready' || v.completed === v.total) && typeof v.message === 'string' && v.message.length <= 1200;
}
export function isEnginePanelCopyJob(v: unknown): v is EnginePanelCopyJob {
  return copyShape(v) && typeof v.folderPath === 'string' && v.folderPath.length <= 8192 && !v.folderPath.includes('\0')
    && (v.state !== 'ready' || (v.completed === v.total && v.folderPath.length > 0));
}
export function isPanelCopyResult(v: unknown): v is PanelCopyResult {
  return isRecord(v) && (v.kind === 'cancelled' || (v.kind === 'error' && typeof v.message === 'string' && typeof v.action === 'string')
    || (copyShape(v) && typeof v.folderName === 'string' && v.folderName.length <= 256 && !('folderPath' in v)));
}
export type EngineResponse =
  | { version: 1; id: string; ok: true; result: EngineResult }
  | { version: 1; id: string | null; ok: false; error: { code: string; message: string } };

export function parseEngineResponse(line: string): EngineResponse {
  const value: unknown = JSON.parse(line);
  if (!isRecord(value) || value.version !== PROTOCOL_VERSION
      || (typeof value.id !== 'string' && value.id !== null)) {
    throw new Error('The Python service returned an incompatible response.');
  }
  if (value.ok === true && typeof value.id === 'string'
      && (isPanelQualityJob(value.result) || isUpscaylConfig(value.result) || isUpscaylJob(value.result) || isEngineEffectFrame(value.result) || isEngineInfo(value.result) || isProjectSummary(value.result) || isEnginePanelPage(value.result) || isTimelinePage(value.result) || isPreviewPage(value.result) || isPlaybackJob(value.result) || isRecoveryCandidate(value.result) || isStoryPage(value.result) || isTranscriptionJob(value.result) || isAudioPage(value.result) || isWaveform(value.result) || isExportPage(value.result) || isEngineRenderJob(value.result) || isEnginePanelCopyJob(value.result) || isMusicCatalogResult(value.result))) {
    return value as EngineResponse;
  }
  if (value.ok === false && isRecord(value.error)
      && typeof value.error.code === 'string' && typeof value.error.message === 'string') {
    return value as EngineResponse;
  }
  throw new Error('The Python service returned an invalid response.');
}
