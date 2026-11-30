import { type PanelPage, type ProjectOpenResult, type ProjectSummary, type PlaybackSource, type PanelTiming, type RecoveryCandidate } from './contracts';
import { MediaRegistry } from './media-registry';
import { ServiceClient } from './service-client';
import { isPanelEdit, type PanelEdit } from './contracts';
import { isStoryRequest, type StoryRequest, type StoryResult } from './contracts';
import { isAudioRequest, type AudioPage, type AudioRequest, type AudioResult } from './contracts';
import { isExportRequest, type ExportRequest, type ExportResult, type EngineRenderJob, type RenderJob } from './contracts';
import { isPanelCopyRequest, type PanelCopyRequest, type PanelCopyResult, type EnginePanelCopyJob } from './contracts';
import path from 'node:path';
import { isEngineMusicAsset } from './contracts';
import { isUpscaylRequest, type UpscaylRequest, type UpscaylResult } from './upscayl-contracts';

interface ProjectDialogs {
  upscalePath?: (kind: 'engine' | 'models') => Promise<string | null>;
  copyFolder?: () => Promise<string | null>;
  openCopyFolder?: (directory: string) => Promise<void>;
  create?: () => Promise<string | null>;
  exportVideo?: (current: ProjectSummary) => Promise<string | null>;
  openOutput?: (filename: string, folder: boolean) => Promise<void>;
  renderComplete?: (filename: string) => void;
  renderChanged?: (job: RenderJob) => void;
  renderClose?: () => Promise<boolean>;
  importPanels?: () => Promise<string[] | null>;
  importStory?: (kind: 'script' | 'audio' | 'transcript') => Promise<string | null>;
  importMusic?: () => Promise<string | null>;
  save: (current: ProjectSummary) => Promise<string | null>;
  unsaved: () => Promise<'save' | 'discard' | 'cancel'>;
  recovery: (candidate: RecoveryCandidate) => Promise<'recover' | 'saved' | 'cancel'>;
  changed: (snapshot: ProjectOpenResult) => void;
}

export class DesktopProjects {
  async upscaleAction(projectId: string, revision: number, request: UpscaylRequest): Promise<UpscaylResult> {
    try {
      this.require(projectId, revision);
      if (!isUpscaylRequest(request)) throw new Error('Choose a valid Upscayl action.');
      if (request.action === 'scan-quality' || request.action === 'quality-status' || request.action === 'cancel-quality') {
        if (request.action === 'scan-quality' && (this.working || this.opening || this.hasEditorDraft || this.rendering)) throw new Error('Finish current edits or rendering before scanning image quality.');
        const jobId = 'jobId' in request ? request.jobId : undefined;
        const result = await this.client.panelQuality(projectId, revision, request.action, request.action === 'scan-quality' ? {} : { jobId });
        this.require(projectId, revision);
        if (result.projectId !== projectId || result.revision !== revision || (request.action !== 'scan-quality' && result.jobId !== jobId)) throw new Error('The quality scan changed. Scan the current project again.');
        return result;
      }
      if (request.action === 'apply') return this.mutate(projectId, revision, () => this.client.upscaleApply(projectId, revision, request.jobId));
      if (request.action === 'read') return this.client.upscaleConfig(projectId, revision, 'read', {});
      if (request.action === 'choose-engine' || request.action === 'choose-models') {
        if (this.working || this.opening) return { kind: 'cancelled' };
        this.working = true;
        try {
          const chosen = await this.dialogs?.upscalePath?.(request.action === 'choose-engine' ? 'engine' : 'models');
          this.require(projectId, revision);
          if (!chosen) return { kind: 'cancelled' };
          return await this.client.upscaleConfig(projectId, revision, 'configure', { [request.action === 'choose-engine' ? 'executable' : 'modelsPath']: chosen });
        } finally { this.working = false; }
      }
      if (request.action === 'start') {
        if (this.working || this.opening || this.hasEditorDraft || this.rendering) throw new Error('Finish current edits or rendering before upscaling.');
        const { action, ...changes } = request;
        return await this.client.upscaleJob(projectId, revision, action, changes);
      }
      if (request.action === 'status' || request.action === 'cancel') return await this.client.upscaleJob(projectId, revision, request.action, { jobId: request.jobId });
      throw new Error('Choose a valid Upscayl action.');
    } catch (error) { return this.error(error); }
  }
  private current?: ProjectSummary;
  private opening = false;
  private working = false;
  private scriptDraft = false;
  private audioDraft = false;
  private captionDraft = false;
  private pendingScript?: Extract<StoryRequest, { action: 'replace' }>;
  private pendingAudio?: Extract<AudioRequest, { action: 'settings' }>;
  private pendingExport?: Extract<ExportRequest, { action: 'settings' }>;
  private renderJob?: EngineRenderJob;
  private renderUrl?: string;
  private notifiedRender?: string;
  private copyJob?: EnginePanelCopyJob;
  private playback?: { projectId: string; revision: number; promise: Promise<PlaybackSource> };
  private playbackJob?: { projectId: string; revision: number; jobId: string };
  private playbackGeneration = 0;
  constructor(private client: ServiceClient, private media: MediaRegistry,
    private choose: () => Promise<string | null>, private mediaChanged: () => void,
    private dialogs?: ProjectDialogs) {}

  get summary(): ProjectSummary | undefined { return this.current; }
  async musicAction(command: unknown, params: unknown): Promise<unknown> {
    try {
      const allowed = ['music.catalog.search','music.catalog.playlists','music.catalog.playlist', 'music.download.start', 'music.download.status', 'music.download.cancel', 'music.download.retry', 'music.library.list'];
      if (typeof command !== 'string' || !allowed.includes(command) || !params || typeof params !== 'object' || Array.isArray(params)) throw new Error('Choose a valid music library action.');
      const p = params as Record<string, unknown>;
      if (command === 'music.download.start' && (Object.keys(p).join() !== 'url' || typeof p.url !== 'string' || p.url.length > 2048)) throw new Error('Choose one YouTube recording.');
      if (['music.download.status','music.download.cancel','music.download.retry'].includes(command) && (Object.keys(p).join() !== 'jobId' || typeof p.jobId !== 'string' || !/^[a-f0-9]{32}$/.test(p.jobId))) throw new Error('Choose the current music job.');
      if (command === 'music.library.list' && (Object.keys(p).sort().join() !== 'limit,offset' || !Number.isSafeInteger(p.offset) || Number(p.offset)<0 || !Number.isSafeInteger(p.limit) || Number(p.limit)<1 || Number(p.limit)>40)) throw new Error('Choose a music library page.');
      return this.client.musicCommand(command, p);
    } catch (error) { throw new Error(error instanceof Error ? error.message.replace(/^[A-Z_]+:\s*/, '') : 'Music action failed.'); }
  }
  get hasScriptDraft(): boolean { return this.scriptDraft; }
  get hasEditorDraft(): boolean { return this.scriptDraft || this.audioDraft || this.captionDraft; }
  get rendering(): boolean { return this.renderJob?.state === 'rendering' && this.client.status.state === 'ready'; }

  private error(error: unknown): ProjectOpenResult {
    return { kind: 'error', message: error instanceof Error ? error.message.replace(/^[A-Z_]+:\s*/, '') : 'The project action could not be completed.',
      action: 'Your current project remains available. Check the file location and save status, then retry or use Save as.' };
  }

  private require(projectId: string, revision: number): void {
    if (projectId !== this.current?.projectId || revision !== this.current.revision || !Number.isSafeInteger(revision))
      throw new Error('The project changed. Refresh before applying this action.');
    if (this.client.status.state !== 'ready') throw new Error('Reconnect the engine, then reopen the project or its recovery copy.');
  }

  private async apply(project: ProjectSummary): Promise<Extract<ProjectOpenResult, { kind: 'opened' }>> {
    const changed = !this.current || this.current.projectId !== project.projectId || this.current.revision !== project.revision;
    this.current = project;
    if (changed) {
      this.copyJob = undefined;
      this.renderJob = undefined; this.renderUrl = undefined;
      this.playbackGeneration += 1;
      this.playback = undefined;
      this.playbackJob = undefined;
      this.media.clear(project.projectId); this.mediaChanged();
    }
    const page = await this.page(project.projectId, 0);
    const snapshot = { kind: 'opened' as const, project, page };
    this.dialogs?.changed(snapshot);
    return snapshot;
  }

  private async saveCurrent(filename?: string): Promise<ProjectOpenResult> {
    const current = this.current;
    if (!current) throw new Error('Open a project before saving.');
    const project = await this.client.saveProject(current.projectId, current.revision, filename);
    if (project.projectId !== current.projectId || project.revision <= current.revision) throw new Error('The save response did not match the current project.');
    return this.apply(project);
  }

  async confirmClose(): Promise<boolean> {
    if (this.rendering) {
      if (!await this.dialogs?.renderClose?.()) return false;
      await this.exportAction(this.current!.projectId, this.current!.revision, { action: 'cancel', jobId: this.renderJob!.jobId });
      if (this.rendering) return false;
    }
    if (this.opening || this.working) return false;
    if (!this.hasEditorDraft) return this.confirmUnsaved();
    const choice = await this.dialogs?.unsaved() ?? 'cancel';
    if (choice === 'cancel') return false;
    if (choice === 'discard') return true;
    this.working = true;
    try {
      // Validate every pending editor before changing project state.
      if (this.scriptDraft && !this.pendingScript || this.audioDraft && !this.pendingAudio || this.captionDraft && !this.pendingExport)
        throw new Error('Check the pending editor values before saving.');
      const drafts = [
        { active: this.scriptDraft, request: this.pendingScript, command: 'script.replace', clear: () => { this.scriptDraft = false; this.pendingScript = undefined; } },
        { active: this.audioDraft, request: this.pendingAudio, command: 'audio.settings', clear: () => { this.audioDraft = false; this.pendingAudio = undefined; } },
        { active: this.captionDraft, request: this.pendingExport, command: 'caption.settings', clear: () => { this.captionDraft = false; this.pendingExport = undefined; } },
      ];
      for (const draft of drafts) {
        if (!draft.active || !draft.request) continue;
        const current = this.current!;
        this.require(current.projectId, current.revision);
        const { action: _action, ...changes } = draft.request;
        const result = await this.client.panelCommand(current.projectId, current.revision, draft.command, changes);
        if (result.projectId !== current.projectId || result.revision < current.revision) throw new Error('The editor save response did not match the current project.');
        this.current = result;
        draft.clear();
      }
      await this.saveCurrent();
      return true;
    } catch (error) {
      // Keep successfully applied edits visible if writing the project failed.
      if (this.current && this.client.status.state === 'ready') {
        try { await this.apply(this.current); } catch { /* Report the original save failure below. */ }
      }
      this.emitError(this.error(error));
      return false;
    } finally { this.working = false; }
  }

  private async confirmUnsaved(): Promise<boolean> {
    if (this.rendering) throw new Error('Finish or cancel rendering in Export before switching projects.');
    if (this.hasEditorDraft) throw new Error('Apply or reset your editor changes in Script & voice before continuing.');
    if (!this.current?.dirty) return true;
    const choice = await this.dialogs?.unsaved() ?? 'cancel';
    if (choice === 'cancel') return false;
    if (choice === 'save') {
      try { await this.saveCurrent(); }
      catch (error) {
        const result = this.error(error);
        if (result.kind === 'error') this.emitError(result);
        return false;
      }
    }
    return true;
  }

  private emitError(result: ProjectOpenResult): void {
    // The same callback transports errors for saves requested by native close/open dialogs.
    this.dialogs?.changed(result);
  }

  async edit(projectId: string, revision: number, name: string): Promise<ProjectOpenResult> {
    return this.mutate(projectId, revision, () => this.client.editProject(projectId, revision, name));
  }
  async history(projectId: string, revision: number, direction: 'undo' | 'redo'): Promise<ProjectOpenResult> {
    return this.mutate(projectId, revision, () => this.client.history(projectId, revision, direction));
  }
  async editPanels(projectId: string, revision: number, edit: PanelEdit): Promise<ProjectOpenResult> {
    if (!isPanelEdit(edit)) return this.error(new Error('Choose valid panel settings.'));
    return this.mutate(projectId, revision, () => this.client.panelCommand(projectId, revision, edit.command, edit.changes));
  }
  async importPanels(projectId: string, revision: number, droppedPaths?: string[]): Promise<ProjectOpenResult> {
    if (this.working || this.opening) return { kind: 'cancelled' };
    this.working = true;
    try {
      this.require(projectId, revision);
      if (this.rendering) throw new Error('Finish or cancel rendering before importing panels.');
      if (this.hasEditorDraft) throw new Error('Apply or reset your editor changes before importing panels.');
      if (droppedPaths !== undefined && (!Array.isArray(droppedPaths) || !droppedPaths.length || droppedPaths.length > 100
        || droppedPaths.some(filename => typeof filename !== 'string' || filename.length > 32767 || filename.includes('\0') || !path.isAbsolute(filename) || !/\.(png|jpe?g|webp)$/i.test(filename))))
        throw new Error('Drop 1 to 100 PNG, JPEG, or WebP image files.');
      const paths = droppedPaths ?? await this.dialogs?.importPanels?.();
      if (!paths?.length) return { kind: 'cancelled' };
      this.require(projectId, revision);
      if (paths.length > 100) throw new Error('Choose at most 100 images per import.');
      return await this.apply(await this.client.panelCommand(projectId, revision, 'panel.import', { paths }));
    } catch (error) { return this.error(error); }
    finally { this.working = false; }
  }
  async panelSource(projectId: string, revision: number, index: number): Promise<string | null> {
    this.require(projectId, revision);
    if (!Number.isSafeInteger(index) || index < 0 || index >= this.current!.panelCount) throw new Error('Choose an existing panel.');
    const page = await this.client.getPanelPage(projectId, index);
    this.require(projectId, revision);
    if (page.revision !== revision || page.panels[0]?.index !== index) throw new Error('The panel changed. Reopen the crop editor.');
    const urls = await this.media.grant(projectId, page.panels[0].sourcePath);
    this.require(projectId, revision);
    return urls?.preview ?? null;
  }
  private async mutate(projectId: string, revision: number, operation: () => Promise<ProjectSummary>, allowDraft = false, allowAudioDraft = false, allowCaptionDraft = false): Promise<ProjectOpenResult> {
    if (this.working || this.opening) return { kind: 'cancelled' };
    this.working = true;
    try {
      this.require(projectId, revision);
      if (this.rendering) throw new Error('Finish or cancel rendering in Export before changing the project.');
      if (this.captionDraft && !allowCaptionDraft) throw new Error('Apply or reset caption/video changes in the Inspector before continuing.');
      if (this.scriptDraft && !allowDraft) throw new Error('Apply or discard your script draft in Script & voice before continuing.');
      if (this.audioDraft && !allowAudioDraft) throw new Error('Apply or reset your audio settings in Script & voice before continuing.');
      const project = await operation();
      if (project.projectId !== projectId || project.revision < revision) throw new Error('The edit response did not match the current project.');
      return await this.apply(project);
    } catch (error) { return this.error(error); }
    finally { this.working = false; }
  }
  async save(projectId: string, revision: number, saveAs: boolean): Promise<ProjectOpenResult> {
    if (this.working || this.opening) return { kind: 'cancelled' };
    this.working = true;
    try {
      this.require(projectId, revision);
      if (this.hasEditorDraft) throw new Error('Apply or reset your editor changes before saving the project.');
      if (this.rendering) throw new Error('Finish or cancel rendering before saving the project.');
      const filename = saveAs ? await this.dialogs?.save(this.current!) : undefined;
      if (saveAs && !filename) return { kind: 'cancelled' };
      return await this.saveCurrent(filename ?? undefined);
    } catch (error) { return this.error(error); }
    finally { this.working = false; }
  }

  async open(reload = false, launchFilename?: string): Promise<ProjectOpenResult> {
    if (this.opening || this.working) return { kind: 'cancelled' };
    this.opening = true;
    try {
      if (this.client.status.state !== 'ready') throw new Error('Connect the local engine before opening a project.');
      if (!await this.confirmUnsaved()) return { kind: 'cancelled' };
      const filename = reload ? this.current?.filePath : launchFilename ?? await this.choose();
      if (!filename) return { kind: 'cancelled' };
      const candidate = await this.client.inspectRecovery(filename);
      let recoveryToken: string | undefined;
      if (candidate.available || candidate.message) {
        const decision = await this.dialogs?.recovery(candidate) ?? 'cancel';
        if (decision === 'cancel') return { kind: 'cancelled' };
        if (decision === 'recover') recoveryToken = candidate.token;
      }
      const project = await this.client.openProject(filename, recoveryToken);
      return await this.apply(project);
    } catch (error) {
      return { kind: 'error', message: error instanceof Error ? error.message : 'Cannot open the project.',
        action: 'Choose a Manhwa Studio project JSON file. If it was moved, restore its image files at the paths shown in the project, then reload.' };
    } finally { this.opening = false; }
  }

  async create(creationPath?: string): Promise<ProjectOpenResult> {
    if (this.opening || this.working) return { kind: 'cancelled' };
    this.opening = true;
    try {
      if (this.client.status.state !== 'ready') throw new Error('Connect the engine before creating a project.');
      if (!await this.confirmUnsaved()) return { kind: 'cancelled' };
      const filename = creationPath ?? await this.dialogs?.create?.();
      if (!filename) return { kind: 'cancelled' };
      return await this.apply(await this.client.createProject(filename));
    } catch (error) { return this.error(error); }
    finally { this.opening = false; }
  }

  async panelCopies(projectId: string, revision: number, request: PanelCopyRequest): Promise<PanelCopyResult> {
    try {
      this.require(projectId, revision);
      if (!isPanelCopyRequest(request)) throw new Error('Invalid numbered copy action.');
      if (request.action === 'start') {
        if (this.working || this.opening) return { kind: 'cancelled' };
        if (this.hasEditorDraft || this.rendering) throw new Error('Apply/reset your editor changes and finish rendering before making numbered copies.');
        if (this.copyJob?.state === 'copying') throw new Error('Finish or cancel the current numbered copy.');
        this.working = true;
        try {
          const directory = await this.dialogs?.copyFolder?.();
          this.require(projectId, revision);
          if (!directory) return { kind: 'cancelled' };
          const started = await this.client.panelCopies(projectId, revision, 'start', { directory });
          this.require(projectId, revision);
          if (started.projectId !== projectId || started.revision !== revision) throw new Error('Copy response belongs to an earlier project version.');
          this.copyJob = started;
        } finally { this.working = false; }
      } else {
        if (!this.copyJob || this.copyJob.projectId !== projectId || this.copyJob.revision !== revision || this.copyJob.jobId !== request.jobId) throw new Error('Choose the current numbered copy job.');
        const updated = await this.client.panelCopies(projectId, revision, request.action === 'open-folder' ? 'status' : request.action, { jobId: request.jobId });
        this.require(projectId, revision);
        if (this.copyJob?.jobId !== request.jobId || updated.jobId !== request.jobId || updated.projectId !== projectId || updated.revision !== revision) throw new Error('Copy response belongs to an earlier project version.');
        this.copyJob = updated;
      }
      this.require(projectId, revision);
      const job = this.copyJob!;
      if (job.projectId !== projectId || job.revision !== revision || ('jobId' in request && job.jobId !== request.jobId)) throw new Error('The numbered copy belongs to an earlier project version.');
      if (request.action === 'open-folder') {
        if (job.state !== 'ready' || !path.isAbsolute(job.folderPath)) throw new Error('Finish making numbered copies before opening the folder.');
        await this.dialogs?.openCopyFolder?.(job.folderPath);
      }
      const { folderPath, ...visible } = job;
      return { ...visible, folderName: folderPath ? path.basename(folderPath).slice(0,256) : '' };
    } catch (error) {
      return { kind: 'error', message: error instanceof Error ? error.message.replace(/^[A-Z_]+:\s*/, '') : 'Numbered copies could not finish.', action: 'Your originals remain intact. Check the destination and sources, then retry.' };
    }
  }

  async storyAction(projectId: string, revision: number, request: StoryRequest): Promise<StoryResult> {
    try {
      if (!isStoryRequest(request)) throw new Error('Invalid script action.');
      if (request.action === 'draft') {
        if (projectId !== this.current?.projectId || revision !== this.current.revision) throw new Error('The project changed. Refresh before editing its script.');
        this.scriptDraft = request.dirty;
        if (!request.dirty) this.pendingScript = undefined;
        else if ('pending' in request) this.pendingScript = request.pending ?? undefined;
        return { kind: 'cancelled' };
      }
      this.require(projectId, revision);
      if (request.action === 'read') {
        const page = await this.client.storyRead(projectId, revision, request.offset, request.mismatchOffset);
        this.require(projectId, revision);
        if (page.projectId !== projectId || page.revision !== revision || page.offset !== request.offset || page.mismatchOffset !== request.mismatchOffset) throw new Error('Script data belongs to a different project version.');
        return page;
      }
      if (request.action === 'replace') {
        const result = await this.mutate(projectId, revision, () => this.client.panelCommand(projectId, revision, 'script.replace',
          { offset: request.offset, length: request.length, text: request.text }), true);
        if (result.kind === 'opened') { this.scriptDraft = false; this.pendingScript = undefined; }
        return result;
      }
      if (this.hasEditorDraft && request.action !== 'cancel') throw new Error('Apply or reset your editor changes before importing or transcribing.');
      if (request.action === 'import-script' || request.action === 'import-audio' || request.action === 'import-transcript') {
        return await this.mutate(projectId, revision, async () => {
          const filename = await this.dialogs?.importStory?.(request.action === 'import-script' ? 'script' : request.action === 'import-transcript' ? 'transcript' : 'audio');
          this.require(projectId, revision);
          if (!filename) return this.current!;
          return this.client.panelCommand(projectId, revision, request.action === 'import-script' ? 'script.import' : request.action === 'import-transcript' ? 'transcript.import' : 'narration.import', { path: filename });
        });
      }
      if (request.action === 'apply') return await this.mutate(projectId, revision, () => this.client.storyApply(projectId, revision, request.jobId));
      const job = await this.client.storyJob(projectId, revision, request.action, 'jobId' in request ? request.jobId : undefined);
      this.require(projectId, revision);
      if (job.projectId !== projectId || job.revision !== revision || ('jobId' in request && job.jobId !== request.jobId)) throw new Error('Transcription belongs to a different project version.');
      return job;
    } catch (error) { return this.error(error); }
  }

  preparePlayback(projectId: string): Promise<PlaybackSource> {
    if (projectId !== this.current?.projectId) return Promise.reject(new Error('The project changed. Reload it to prepare narration.'));
    const revision = this.current.revision;
    if (this.playback?.projectId === projectId && this.playback.revision === revision) return this.playback.promise;
    const promise = this.loadPlayback(projectId, revision);
    this.playback = { projectId, revision, promise };
    promise.catch(() => { if (this.playback?.promise === promise) this.playback = undefined; });
    return promise;
  }
  async pollRender(): Promise<void> {
    if (!this.rendering || !this.current || !this.renderJob) return;
    try { await this.exportAction(this.current.projectId, this.current.revision, { action: 'status', jobId: this.renderJob.jobId }); } catch { /* Visible status polling handles connection errors. */ }
  }
  private async publishRender(job: EngineRenderJob): Promise<RenderJob> {
    this.require(job.projectId, job.revision);
    if (!this.renderJob || this.renderJob.jobId !== job.jobId) throw new Error('This render is no longer current.');
    this.renderJob = job;
    if (job.state === 'ready' && !this.renderUrl) {
      const url = await this.media.grantVideo(job.projectId, job.videoPath);
      try { this.require(job.projectId, job.revision); if (this.renderJob?.jobId !== job.jobId) throw new Error('Render changed.'); }
      catch (error) { if (url) this.media.revokeVideoUrl(url); throw error; }
      if (!url) throw new Error('The completed video is missing or too large. Check its output folder.');
      this.renderUrl = url;
    }
    if (job.state === 'ready' && job.mode === 'export' && this.notifiedRender !== job.jobId) {
      this.notifiedRender = job.jobId; this.dialogs?.renderComplete?.(job.videoPath);
    }
    const { videoPath: _path, ...publicJob } = job;
    const result = { ...publicJob, mediaUrl: job.state === 'ready' ? this.renderUrl ?? null : null };
    this.dialogs?.renderChanged?.(result);
    return result;
  }
  async exportAction(projectId: string, revision: number, request: ExportRequest): Promise<ExportResult> {
    try {
      if (!isExportRequest(request)) throw new Error('Choose valid caption/export settings.');
      if (request.action === 'draft') {
        if (projectId !== this.current?.projectId || revision !== this.current.revision) throw new Error('The project changed. Refresh before editing captions.');
        this.captionDraft = request.dirty;
        if (!request.dirty) this.pendingExport = undefined;
        else if ('pending' in request) this.pendingExport = request.pending ?? undefined; return { kind: 'cancelled' };
      }
      this.require(projectId, revision);
      if (request.action === 'read') {
        const page = await this.client.exportRead(projectId, revision); this.require(projectId, revision);
        if (page.projectId !== projectId || page.revision !== revision) throw new Error('Export settings belong to an older project.');
        return page;
      }
      if (request.action === 'settings') {
        const { action: _action, ...changes } = request;
        const result = await this.mutate(projectId, revision, () => this.client.panelCommand(projectId, revision, 'caption.settings', changes), false, false, true);
        if (result.kind === 'opened') { this.captionDraft = false; this.pendingExport = undefined; }
        return result;
      }
      if (request.action === 'preview' || request.action === 'export') {
        if (this.working || this.opening || this.rendering) return { kind: 'cancelled' };
        if (this.hasEditorDraft) throw new Error('Apply or reset your editor changes before rendering.');
        this.working = true;
        try {
          const filename = request.action === 'export' ? await this.dialogs?.exportVideo?.(this.current!) : undefined;
          this.require(projectId, revision);
          if (request.action === 'export' && !filename) return { kind: 'cancelled' };
          const job = await this.client.exportJob(projectId, revision, request.action, filename ? { path: filename } : {});
          this.require(projectId, revision);
          if (job.projectId !== projectId || job.revision !== revision || job.mode !== request.action) throw new Error('Render belongs to an older project.');
          this.media.revokeVideo(); this.renderUrl = undefined; this.renderJob = job;
          return await this.publishRender(job);
        } finally { this.working = false; }
      }
      if (!('jobId' in request)) throw new Error('Choose a render action.');
      if (!this.renderJob || request.jobId !== this.renderJob.jobId || this.renderJob.projectId !== projectId || this.renderJob.revision !== revision) throw new Error('Choose the current render job.');
      if (request.action === 'fill-behind') {
        if (this.working || this.opening || this.rendering) return { kind: 'cancelled' };
        if (this.renderJob.state !== 'ready' || this.renderJob.mode !== 'export') throw new Error('Choose a completed 4:5 export.');
        this.working = true;
        try {
          const filename = await this.dialogs?.exportVideo?.({ ...this.current!, name: `${this.current!.name} - 9x16` });
          this.require(projectId, revision);
          if (!filename) return { kind: 'cancelled' };
          const job = await this.client.exportJob(projectId, revision, 'fill-behind', { jobId: request.jobId, path: filename });
          this.require(projectId, revision);
          this.media.revokeVideo(); this.renderUrl = undefined; this.renderJob = job;
          return await this.publishRender(job);
        } finally { this.working = false; }
      }
      if (request.action === 'play-output' || request.action === 'open-folder') {
        const job = await this.client.exportJob(projectId, revision, 'status', { jobId: request.jobId });
        const result = await this.publishRender(job);
        if (job.state !== 'ready') throw new Error('Wait for rendering to finish.');
        await this.dialogs?.openOutput?.(job.videoPath, request.action === 'open-folder');
        return result;
      }
      const job = await this.client.exportJob(projectId, revision, request.action, { jobId: request.jobId });
      this.require(projectId, revision);
      if (job.projectId !== projectId || job.revision !== revision || job.jobId !== request.jobId) throw new Error('Render belongs to an older project.');
      return await this.publishRender(job);
    } catch (error) { return this.error(error); }
  }
  async audioAction(projectId: string, revision: number, request: AudioRequest): Promise<AudioResult> {
    try {
      if (!isAudioRequest(request)) throw new Error('Invalid transcript/audio action.');
      if (request.action === 'draft') {
        if (projectId !== this.current?.projectId || revision !== this.current.revision) throw new Error('The project changed. Refresh before editing audio settings.');
        this.audioDraft = request.dirty;
        if (!request.dirty) this.pendingAudio = undefined;
        else if ('pending' in request) this.pendingAudio = request.pending ?? undefined; return { kind: 'cancelled' };
      }
      this.require(projectId, revision);
      if (request.action === 'read' || request.action === 'locate') {
        const page = await this.client.audioRead(projectId, revision, request.action, request.action === 'read' ? request.offset : request.seconds);
        this.require(projectId, revision);
        if (page.projectId !== projectId || page.revision !== revision || (request.action === 'read' && page.offset !== request.offset)) throw new Error('Transcript data belongs to a different project version.');
        if (request.action === 'read') {
          const internal = page as AudioPage & { musicPath?: string };
          const musicPreviewUrl = internal.musicPath ? await this.media.grantMusic(internal.musicPath) : null;
          const { musicPath: _path, ...safePage } = internal;
          return { ...safePage, musicPreviewUrl };
        }
        return page;
      }
      if (request.action === 'waveform') {
        await this.preparePlayback(projectId); this.require(projectId, revision);
        const job = this.playbackJob;
        if (!job || job.projectId !== projectId || job.revision !== revision) throw new Error('Prepare the current project audio before viewing its waveform.');
        const result = await this.client.waveform(projectId, revision, job.jobId);
        this.require(projectId, revision);
        if (result.projectId !== projectId || result.revision !== revision || result.jobId !== job.jobId || this.playbackJob?.jobId !== job.jobId) throw new Error('The waveform belongs to an older audio job.');
        return result;
      }
      if (request.action === 'cancel-preview') {
        this.playbackGeneration += 1; this.playback = undefined; this.playbackJob = undefined;
        const job = await this.client.cancelPreview(projectId, revision); this.require(projectId, revision);
        if (job.projectId !== projectId || job.revision !== revision || job.state !== 'cancelled') throw new Error('Audio cancellation did not match the current project.');
        this.media.revokeAudio();
        return { kind: 'cancelled' };
      }
      if (request.action === 'import-music') return this.mutate(projectId, revision, async () => {
        const filename = await this.dialogs?.importMusic?.(); this.require(projectId, revision);
        if (!filename) return this.current!;
        return this.client.panelCommand(projectId, revision, 'music.import', { path: filename });
      });
      if (request.action === 'use-music') return this.mutate(projectId, revision, async () => {
        const asset = await this.client.musicCommand('music.library.inspect', { assetId: request.assetId });
        this.require(projectId, revision);
        if (!isEngineMusicAsset(asset) || asset.assetId !== request.assetId || !path.isAbsolute(asset.path)) throw new Error('The downloaded music is unavailable. Download it again.');
        return this.client.panelCommand(projectId, revision, 'music.import', { path: asset.path });
      });
      const command = request.action === 'cut' ? 'transcript.cut' : request.action === 'settings' ? 'audio.settings' : request.action === 'remove-music' ? 'music.remove' : 'music.settings';
      const { action: _action, ...changes } = request;
      const result = await this.mutate(projectId, revision, () => this.client.panelCommand(projectId, revision, command, changes), false, request.action === 'settings');
      if (request.action === 'settings' && result.kind === 'opened') { this.audioDraft = false; this.pendingAudio = undefined; }
      return result;
    } catch (error) { return this.error(error); }
  }

  private async loadPlayback(projectId: string, revision: number): Promise<PlaybackSource> {
    const generation = this.playbackGeneration;
    const current = () => {
      if (generation !== this.playbackGeneration || projectId !== this.current?.projectId || revision !== this.current.revision || this.client.status.state !== 'ready') throw new Error('Audio preparation was cancelled or the project changed. Prepare the current project audio again.');
    };
    let job = await this.client.preparePlayback(projectId);
    if (job.revision !== revision) throw new Error('Narration belongs to a different project version.');
    const until = Date.now() + 15 * 60 * 1000;
    while (job.state === 'preparing') {
      current();
      if (Date.now() > until) throw new Error('Narration preparation timed out. Reload the project and retry.');
      await new Promise(resolve => setTimeout(resolve, 150));
      job = await this.client.playbackStatus(projectId, job.jobId);
      if (job.revision !== revision) throw new Error('Narration belongs to a different project version.');
    }
    current();
    if (job.state !== 'ready') throw new Error(job.message);
    this.playbackJob = { projectId, revision, jobId: job.jobId };
    const timings: PanelTiming[] = [];
    do {
      const page = await this.client.timeline(projectId, timings.length);
      current();
      if (page.total !== this.current!.panelCount || page.revision !== revision) throw new Error('The playback timeline changed. Reload the project.');
      timings.push(...page.timings);
    } while (timings.length < this.current!.panelCount);
    const mediaUrl = await this.media.grantAudio(projectId, job.audioPath);
    try { current(); } catch (error) { if (mediaUrl) this.media.revokeAudioUrl(mediaUrl); throw error; }
    if (!mediaUrl) throw new Error('Processed narration is unavailable. Reload the project and retry.');
    return { projectId, revision, mediaUrl, duration: job.duration, speed: job.speed, pitch: job.pitch, cutCount: job.cutCount, timings };
  }

  async page(projectId: string, offset: number): Promise<PanelPage> {
    if (typeof projectId !== 'string' || projectId !== this.current?.projectId || !Number.isInteger(offset)
        || offset < 0 || offset > this.current.panelCount) throw new Error('The requested panel page is not part of the current project.');
    const result = await this.client.getPanelPage(projectId, offset);
    const revision = result.revision;
    if (projectId !== this.current.projectId || revision !== this.current.revision) throw new Error('The project changed while loading panels.');
    const panels = await Promise.all(result.panels.map(async panel => {
      const { mediaPath, ...details } = panel;
      const urls = await this.media.grant(projectId, mediaPath);
      return { ...details, mediaUrl: urls?.preview ?? null, thumbnailUrl: urls?.thumbnail ?? null,
        issue: !urls && mediaPath ? 'image-missing' as const : details.issue,
        issuePath: !urls && mediaPath ? mediaPath : details.issuePath };
    }));
    if (projectId !== this.current.projectId || revision !== this.current.revision) throw new Error('The project changed while loading images.');
    return { ...result, panels };
  }
}
