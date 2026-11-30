import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { isExportPage, isEngineRenderJob, type ExportPage, type EngineRenderJob } from './contracts';
import { isPreviewPage, type PreviewPage } from './contracts';
import { isEngineEffectFrame, type EngineEffectFrame, type EffectFrameRequest } from './contracts';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { isEnginePanelCopyJob, type EnginePanelCopyJob } from './contracts';
import path from 'node:path';
import { isPanelQualityJob, type PanelQualityJob, isUpscaylConfig, isUpscaylJob, type UpscaylConfig, type UpscaylJob } from './upscayl-contracts';
import { isStoryPage, isTranscriptionJob, type StoryPage, type TranscriptionJob } from './contracts';
import { isAudioPage, isWaveform, type AudioPage, type Waveform } from './contracts';
import { MAX_MESSAGE_BYTES, PANEL_PAGE_SIZE, PROTOCOL_VERSION, parseEngineResponse, isMusicCatalogResult,
  isEngineInfo, isProjectSummary, isEnginePanelPage, isPlaybackJob, isTimelinePage, isRecoveryCandidate, type RecoveryCandidate, type PlaybackJob, type TimelinePage,
  type EngineResult, type ProjectSummary, type EnginePanelPage, type ServiceStatus, type MusicCatalogResult } from './contracts';

interface PendingRequest {
  resolve: (value: EngineResult) => void;
  validate: (value: unknown) => boolean;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export class ServiceClient extends EventEmitter {
  panelQuality(projectId: string, revision: number, action: string, changes: Record<string, unknown>): Promise<PanelQualityJob> {
    return this.request('project.upscayl', { projectId, revision, action, changes }, isPanelQualityJob);
  }
  upscaleConfig(projectId: string, revision: number, action: string, changes: Record<string, unknown>): Promise<UpscaylConfig> {
    return this.request('project.upscayl', { projectId, revision, action, changes }, isUpscaylConfig);
  }
  upscaleJob(projectId: string, revision: number, action: string, changes: Record<string, unknown>): Promise<UpscaylJob> {
    return this.request('project.upscayl', { projectId, revision, action, changes }, isUpscaylJob, 60000);
  }
  upscaleApply(projectId: string, revision: number, jobId: string): Promise<ProjectSummary> {
    return this.request('project.upscayl', { projectId, revision, action: 'apply', changes: { jobId } }, isProjectSummary, 60000);
  }
  status: ServiceStatus = { state: 'starting', message: 'Starting the local Python engine…' };
  private child?: ChildProcessWithoutNullStreams;
  private pending = new Map<string, PendingRequest>();
  private generation = 0;
  private startup?: Promise<ServiceStatus>;
  private buffer = '';
  private diagnostic = '';

  constructor(private root: string, private python?: string, private timeoutMs = 10000,
    private bundled?: { executable: string; ffmpeg: string; ffprobe: string; cache: string }) {
    super();
  }

  private setStatus(status: ServiceStatus): void {
    this.status = status;
    this.emit('status', status);
  }

  start(): Promise<ServiceStatus> {
    if (this.startup) return this.startup;
    if (this.status.state === 'ready' && this.child) return Promise.resolve(this.status);
    this.stop();
    const generation = this.generation;
    this.buffer = '';
    this.diagnostic = '';
    this.setStatus({ state: 'starting', message: 'Connecting to the local Python engine…' });
    const venvPython = path.join(this.root, '.venv', 'Scripts', 'python.exe');
    const executable = this.bundled?.executable ?? this.python ?? process.env.MANHWA_PYTHON
      ?? (existsSync(venvPython) ? venvPython : 'python');
    const child = spawn(executable, this.bundled ? [] : ['-u', '-m', 'app.service'], {
      cwd: this.root, windowsHide: true, shell: false,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1',
        ...(this.bundled ? { MANHWA_FFMPEG: this.bundled.ffmpeg, MANHWA_FFPROBE: this.bundled.ffprobe, MANHWA_CACHE_DIR: this.bundled.cache, MANHWA_RENDER_CACHE: path.join(this.bundled.cache, '..', 'render-cache') } : {}) },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = child;
    const active = () => generation === this.generation;
    const fail = (message: string) => {
      if (!active()) return;
      this.fail(message);
    };
    child.on('error', error => fail(`Could not start Python: ${error.message}`));
    child.on('exit', (code, signal) => fail(
      `The Python engine stopped (${signal ?? `exit ${code}`}).${this.diagnostic ? ` ${this.diagnostic.trim()}` : ''}`,
    ));
    child.stdin.on('error', error => fail(`Could not send a command to Python: ${error.message}`));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      if (!active()) return;
      this.buffer += chunk;
      for (;;) {
        const newline = this.buffer.indexOf('\n');
        if (newline === -1) break;
        const line = this.buffer.slice(0, newline);
        this.buffer = this.buffer.slice(newline + 1);
        if (Buffer.byteLength(line, 'utf8') + 1 > MAX_MESSAGE_BYTES) {
          fail('The Python engine sent an oversized response.'); return;
        }
        try {
          const response = parseEngineResponse(line);
          const pending = response.id ? this.pending.get(response.id) : undefined;
          if (!pending) throw new Error('The Python engine returned an unknown request ID.');
          if (response.ok && !pending.validate(response.result)) throw new Error('The Python engine returned the wrong result for this command.');
          clearTimeout(pending.timer);
          this.pending.delete(response.id!);
          if (response.ok) pending.resolve(response.result);
          else pending.reject(new Error(`${response.error.code}: ${response.error.message}`));
        } catch (error) {
          fail(error instanceof Error ? error.message : 'Invalid Python response.'); return;
        }
      }
      if (Buffer.byteLength(this.buffer, 'utf8') > MAX_MESSAGE_BYTES) {
        fail('The Python engine sent an oversized response.');
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      if (active()) this.diagnostic = (this.diagnostic + chunk).slice(-2000);
    });
    const startup = this.request('service.handshake', {}, isEngineInfo).then(engine => {
      if (active()) this.setStatus({ state: 'ready', message: 'Local engine connected.', engine });
      return this.status;
    }).catch(error => {
      fail(error instanceof Error ? error.message : 'Python handshake failed.');
      return this.status;
    }).finally(() => {
      if (this.startup === startup) this.startup = undefined;
    });
    this.startup = startup;
    return startup;
  }

  async refresh(): Promise<ServiceStatus> {
    if (this.status.state !== 'ready') return this.status;
    try {
      const engine = await this.request('service.status', {}, isEngineInfo);
      this.setStatus({ state: 'ready', message: 'Local engine connected.', engine });
    } catch (error) {
      this.fail(error instanceof Error ? error.message : 'The engine did not respond.');
    }
    return this.status;
  }

  async openProject(filename: string, recoveryToken?: string): Promise<ProjectSummary> {
    if (this.status.state !== 'ready') throw new Error('Connect the local engine before opening a project.');
    return this.request('project.open', { path: filename, ...(recoveryToken ? { recoveryToken } : {}) }, isProjectSummary, 120000);
  }

  createProject(filename: string): Promise<ProjectSummary> {
    return this.request('project.create', { path: filename }, isProjectSummary);
  }

  panelCopies(projectId: string, revision: number, action: string, changes: Record<string, unknown>): Promise<EnginePanelCopyJob> {
    return this.request('project.panel-copies', { projectId, revision, action, changes }, isEnginePanelCopyJob, 15000);
  }

  inspectRecovery(filename: string): Promise<RecoveryCandidate> {
    return this.request('project.recovery', { path: filename }, isRecoveryCandidate, 120000);
  }
  editProject(projectId: string, revision: number, name: string): Promise<ProjectSummary> {
    return this.request('project.rename', { projectId, revision, changes: { name } }, isProjectSummary);
  }
  panelCommand(projectId: string, revision: number, command: string, changes: Record<string, unknown>): Promise<ProjectSummary> {
    return this.request(command, { projectId, revision, changes }, isProjectSummary, 60000);
  }
  storyRead(projectId: string, revision: number, offset: number, mismatchOffset: number): Promise<StoryPage> {
    return this.request('project.story', { projectId, revision, action: 'read', changes: { offset, mismatchOffset } }, isStoryPage, 60000);
  }
  storyJob(projectId: string, revision: number, action: string, jobId?: string): Promise<TranscriptionJob> {
    return this.request('project.story', { projectId, revision, action, changes: jobId ? { jobId } : {} }, isTranscriptionJob);
  }
  storyApply(projectId: string, revision: number, jobId: string): Promise<ProjectSummary> {
    return this.request('project.story', { projectId, revision, action: 'apply', changes: { jobId } }, isProjectSummary, 60000);
  }
  audioRead(projectId: string, revision: number, action: 'read' | 'locate', value: number): Promise<AudioPage> {
    return this.request('project.audio', { projectId, revision, action, changes: action === 'read' ? { offset: value } : { seconds: value } }, isAudioPage, 60000);
  }
  waveform(projectId: string, revision: number, jobId: string): Promise<Waveform> {
    return this.request('project.audio', { projectId, revision, action: 'waveform', changes: { jobId } }, isWaveform);
  }
  cancelPreview(projectId: string, revision: number): Promise<PlaybackJob> {
    return this.request('project.audio', { projectId, revision, action: 'cancel-preview', changes: {} }, isPlaybackJob);
  }
  history(projectId: string, revision: number, direction: 'undo' | 'redo'): Promise<ProjectSummary> {
    return this.request(`project.${direction}`, { projectId, revision }, isProjectSummary);
  }
  saveProject(projectId: string, revision: number, filename?: string): Promise<ProjectSummary> {
    return this.request('project.save', { projectId, revision, ...(filename ? { path: filename } : {}) }, isProjectSummary, 60000);
  }

  async getPanelPage(projectId: string, offset: number): Promise<EnginePanelPage> {
    if (this.status.state !== 'ready') throw new Error('The local engine is unavailable. Reconnect, then open the project again.');
    const page = await this.request('project.panels', { projectId, offset, limit: PANEL_PAGE_SIZE }, isEnginePanelPage);
    if (page.projectId !== projectId || page.offset !== offset) {
      this.fail('The Python engine returned a panel page for a different project.');
      throw new Error('The panel page did not match the request.');
    }
    return page;
  }

  get pid(): number | undefined { return this.child?.pid; }
  convertVideo(params: Record<string, unknown>): Promise<EngineRenderJob> {
    return this.request('video.fill-behind', params, isEngineRenderJob, 20000);
  }
  exportRead(projectId: string, revision: number): Promise<ExportPage> {
    return this.request('project.export', { projectId, revision, action: 'read', changes: {} }, isExportPage);
  }
  exportJob(projectId: string, revision: number, action: string, changes: Record<string, unknown>): Promise<EngineRenderJob> {
    return this.request('project.export', { projectId, revision, action, changes }, isEngineRenderJob, 15000);
  }

  async preparePlayback(projectId: string): Promise<PlaybackJob> {
    return this.playbackRequest('playback.prepare', { projectId }, projectId);
  }
  async playbackStatus(projectId: string, jobId: string): Promise<PlaybackJob> {
    const result = await this.playbackRequest('playback.status', { projectId, jobId }, projectId);
    if (result.jobId !== jobId) throw new Error('Narration preparation changed. Retry playback.');
    return result;
  }
  private async playbackRequest(command: string, params: Record<string, unknown>, projectId: string): Promise<PlaybackJob> {
    const result = await this.request(command, params, isPlaybackJob);
    if (result.projectId !== projectId) throw new Error('The narration belongs to a different project.');
    return result;
  }
  effectFrame(projectId: string, revision: number, request: EffectFrameRequest): Promise<EngineEffectFrame> {
    return this.request('project.effect-frame', { projectId, revision, ...request }, isEngineEffectFrame);
  }

  async preview(projectId: string, revision: number, offset: number, captionOffset: number): Promise<PreviewPage> {
    const result = await this.request('project.preview', { projectId, revision, offset, captionOffset }, isPreviewPage);
    if (result.projectId !== projectId || result.revision !== revision || result.offset !== offset || result.captionOffset !== captionOffset)
      throw new Error('The preview changed. Reload the current chapter preview.');
    return result;
  }
  async timeline(projectId: string, offset: number): Promise<TimelinePage> {
    const result = await this.request('project.timeline', { projectId, offset }, isTimelinePage);
    if (result.projectId !== projectId || result.offset !== offset) throw new Error('The timeline belongs to a different project.');
    return result;
  }

  private request<T extends EngineResult>(command: string, params: Record<string, unknown>, validate: (value: unknown) => value is T, timeoutMs = this.timeoutMs): Promise<T> {
    const child = this.child;
    if (!child || !child.stdin.writable) return Promise.reject(new Error('The Python engine is unavailable.'));
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('The Python engine did not respond in time.'));
      }, timeoutMs);
      this.pending.set(id, { resolve: value => resolve(value as T), reject, timer, validate });
      const message = JSON.stringify({ version: PROTOCOL_VERSION, id, command, params }) + '\n';
      if (Buffer.byteLength(message, 'utf8') > MAX_MESSAGE_BYTES) {
        clearTimeout(timer); this.pending.delete(id); reject(new Error('The command exceeds the 64 KiB message limit.')); return;
      }
      child.stdin.write(message);
    });
  }

  musicCommand(command: string, params: Record<string, unknown>): Promise<MusicCatalogResult> {
    return this.request(command, params, isMusicCatalogResult, 15000);
  }

  private fail(message: string): void {
    this.stop(false);
    this.setStatus({ state: 'error', message,
      action: this.bundled ? 'Keep the complete prototype folder together, including resources/backend and resources/tools. Extract a fresh copy, then retry.'
        : 'Check that Python 3 is installed and this checkout contains app/service. Set MANHWA_PYTHON to your Python executable if needed, then retry.' });
  }

  stop(graceful = true): void {
    this.generation += 1;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('The Python engine connection closed.'));
    }
    this.pending.clear();
    const child = this.child;
    if (child && !graceful) child.kill();
    else if (child) {
      // EOF lets Python cancel and reap its FFmpeg child before exiting.
      child.stdin.end();
      const force = setTimeout(() => child.kill(), 12000);
      force.unref();
      child.once('exit', () => clearTimeout(force));
    }
    this.child = undefined;
  }
}
