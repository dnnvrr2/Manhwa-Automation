import { createPortal } from 'react-dom';
import { PanelCopies } from './panel-copies';
import { PanelUpscayl } from './panel-upscayl';
import type { PanelCopyRequest, PanelCopyResult } from '../../desktop/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isAudioPage, isPanelPage, PANEL_PAGE_SIZE, type PanelEdit, type PanelInfo, type ProjectOpenResult } from '../../desktop/contracts';
import { PanelLibrary } from './panel-library';
import { usePlayback } from './playback';
import { Button, Dialog, EmptyState, isTyping, Notice } from './ui';
import { Workspace, useMediaQuery } from './workspace';
import { Inspector, type InspectorTab } from './inspector';
import { StageGuide, stages, type Stage } from './workflow';
import { CropEditor } from './crop-editor';
import { ScriptVoice } from './script-voice';
import { AudioEditor } from './audio-editor';
import type { StoryRequest, StoryResult, AudioRequest, AudioResult } from '../../desktop/contracts';
import type { ExportRequest, ExportResult } from '../../desktop/contracts';
import { ExportEditor } from './export-editor';
import { ChapterFrame, useChapterPreview } from './live-preview';
import { previewPanelAtTime } from '../../desktop/preview-timing';
import { Timeline } from './timeline';
import type { TimelineMusic } from '../../desktop/music-timing';

type Snapshot = Extract<ProjectOpenResult, { kind: 'opened' }>;
function readStudioState(projectId: string): { focusedPanelId?: string; focusedIndex?: number; playheadTime?: number } {
  try {
    const value = JSON.parse(localStorage.getItem(`manhwa-editor-state:${projectId}`) || '{}');
    return value && typeof value === 'object' ? {
      focusedPanelId: typeof value.focusedPanelId === 'string' ? value.focusedPanelId : undefined,
      focusedIndex: Number.isSafeInteger(value.focusedIndex) && value.focusedIndex >= 0 ? value.focusedIndex : undefined,
      playheadTime: typeof value.playheadTime === 'number' && Number.isFinite(value.playheadTime) && value.playheadTime >= 0 ? value.playheadTime : undefined,
    } : {};
  }
  catch { return {}; }
}

export function ProjectViewer({ snapshot, headerTarget, open, panelAction, copyAction, storyAction, audioAction, exportAction, draftChanged, audioDraftChanged, captionDraftChanged, renderChanged, scriptDraft, audioDraft, captionDraft, renderBusy, reloading, connected }: {
  copyAction: (request: PanelCopyRequest) => Promise<PanelCopyResult>;
  snapshot: Snapshot; headerTarget: HTMLElement | null; open: () => void; reloading: boolean; connected: boolean;
  panelAction: (edit?: PanelEdit, files?: File[]) => Promise<Snapshot | null>;
  storyAction: (request: StoryRequest) => Promise<StoryResult>; draftChanged: (dirty: boolean) => void; scriptDraft: boolean;
  audioAction: (request: AudioRequest) => Promise<AudioResult>; audioDraftChanged: (dirty: boolean) => void; audioDraft: boolean;
  exportAction: (request: ExportRequest) => Promise<ExportResult>; captionDraftChanged: (dirty: boolean) => void; renderChanged: (busy: boolean) => void; captionDraft: boolean; renderBusy: boolean;
}) {
  const project = snapshot.project;
  const imagesOnly = project.imageVideo?.mode === 'images';
  const workflowStages = stages.filter(item => item.id !== 'voice');
  const [selected, setSelected] = useState(() => Math.max(0, Math.min(project.panelCount - 1, readStudioState(project.projectId).focusedIndex ?? 0)));
  const [selection, setSelection] = useState<number[]>(project.panelCount ? [selected] : []);
  const [panels, setPanels] = useState(() => new Map(snapshot.page.panels.map(panel => [panel.index, panel])));
  const panel = panels.get(selected);
  const anchor = useRef(0);
  const [cropping, setCropping] = useState<PanelInfo>();
  const [selectionError, setSelectionError] = useState('');
  const [stage, setStage] = useState<Stage>('edit');
  const [imageMusicTime, setImageMusicTime] = useState(() => readStudioState(project.projectId).playheadTime ?? 0);
  const [imageMusicPlaying, setImageMusicPlaying] = useState(false);
  const [previewLoop, setPreviewLoop] = useState(true);
  const [musicUrl, setMusicUrl] = useState<string>();
  const [musicDuration, setMusicDuration] = useState(0);
  const [musicSourceStart, setMusicSourceStart] = useState(0);
  const [musicPlacementStart, setMusicPlacementStart] = useState(0);
  const [musicTrack, setMusicTrack] = useState<TimelineMusic>();
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('panel');
  const [musicAdding, setMusicAdding] = useState(false);
  const [musicError, setMusicError] = useState('');
  const importAudioRef = useRef<() => void>(null);
  const audioActionRef = useRef(audioAction); audioActionRef.current = audioAction;
  const [exportOpen, setExportOpen] = useState(false);
  const navigate = (next: Stage) => {
    if (next === 'export') { playback.pause(); setExportOpen(true); }
    else if (next === 'voice') { setStage('edit'); setInspectorTab(imagesOnly ? 'music' : 'audio'); if (!wide) setInspect(true); }
    else { setExportOpen(false); setStage(next); }
  };
  const [compactView, setCompactView] = useState<'panels' | 'preview'>('preview');
  const [inspect, setInspect] = useState(false);
  const [captionTarget, setCaptionTarget] = useState<HTMLDivElement | null>(null);
  const [videoTarget, setVideoTarget] = useState<HTMLDivElement | null>(null);
  const wide = useMediaQuery('(min-width: 1100px)');
  const compact = useMediaQuery('(max-width: 720px)');
  const livePreview = useChapterPreview(project.projectId, project.revision, connected);
  const selectedImageStart = panel ? livePreview.chapter?.timings[panel.index]?.[1] : undefined;
  useEffect(() => { setImageMusicTime(0); setImageMusicPlaying(false); setInspectorTab('panel'); setMusicTrack(undefined); setMusicUrl(undefined); }, [project.projectId]);
  useEffect(() => {
    const saved = readStudioState(project.projectId), next = Math.max(0, Math.min(project.panelCount - 1, saved.focusedIndex ?? 0));
    setSelected(next); setSelection(project.panelCount ? [next] : []); setImageMusicTime(saved.playheadTime ?? 0); setImageMusicPlaying(false);
  }, [project.projectId]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(`manhwa-editor-state:${project.projectId}`, JSON.stringify({ focusedPanelId: panels.get(selected)?.id, focusedIndex: selected, playheadTime: imageMusicTime, isPlaying: imageMusicPlaying })); }
      catch { /* The editor state remains available until the window closes. */ }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [project.projectId, panels, selected, imageMusicTime, imageMusicPlaying]);
  const playback = usePlayback(project.projectId, project.revision, connected, index => {
    setSelected(index); setSelection(value => value.includes(index) ? value : [index]);
    const timing = livePreview.chapter?.timings[index]; if (timing) setImageMusicTime(timing[1]);
  }, stage === 'edit' || stage === 'voice', livePreview.chapter?.timings, livePreview.chapter?.duration, imagesOnly, previewLoop);
  useEffect(() => { if (!connected) { playback.pause(); setImageMusicPlaying(false); } }, [connected, playback.pause]);
  const previewTime = imagesOnly || !playback.ready ? imageMusicTime : playback.position;
  const musicPreviewIndex = livePreview.chapter ? previewPanelAtTime(livePreview.chapter.timings, previewTime) : null;
  const livePreviewPanel = musicPreviewIndex === null ? panel : panels.get(musicPreviewIndex) ?? panel;
  useEffect(() => { if (stage === 'import' || stage === 'export') playback.pause(); }, [stage, playback.pause]);
  useEffect(() => {
    if (!connected) return;
    let alive = true;
    void audioActionRef.current({ action: 'read', offset: 0 }).then(result => {
      if (alive && isAudioPage(result) && result.projectId === project.projectId && result.revision === project.revision) {
        setMusicUrl(result.musicPreviewUrl ?? undefined); setMusicDuration(result.musicSourceDuration); setMusicSourceStart(result.musicSourceStart); setMusicPlacementStart(result.musicStart);
        setMusicTrack(result);
      }
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [imagesOnly, connected, project.projectId, project.revision]);
  async function addTimelineMusic() {
    setImageMusicPlaying(false); playback.pause(); setMusicAdding(true); setMusicError('');
    try {
      const result = await audioAction({ action: 'import-music' });
      if (result.kind === 'opened') openTimelineMusic();
      else if (result.kind === 'error') setMusicError(result.message);
    } catch (reason) { setMusicError(String(reason)); }
    finally { setMusicAdding(false); }
  }
  function openTimelineMusic() {
    setImageMusicPlaying(false); playback.pause();
    setInspectorTab(imagesOnly ? 'music' : 'audio');
    if (!wide) setInspect(true);
  }
  const selectPanel = (index: number, modifiers?: { toggle?: boolean; range?: boolean }) => {
    if (reloading) return;
    let next = [index];
    if (modifiers?.range) next = Array.from({ length: Math.abs(index - anchor.current) + 1 }, (_, i) => Math.min(index, anchor.current) + i);
    else if (modifiers?.toggle) next = selection.includes(index) ? selection.filter(i => i !== index) : [...selection, index];
    if (next.length > 1000) { setSelectionError('Select up to 1,000 panels per edit. Choose a smaller range.'); return; }
    if (!next.length) next = [index];
    next.sort((a, b) => a - b);
    setInspectorTab('panel');
    setSelectionError(''); setSelection(next); setSelected(next.includes(index) ? index : next[0]);
    if (!modifiers?.range) anchor.current = index;
    const timing = livePreview.chapter?.timings[index]; if (timing) setImageMusicTime(timing[1]);
    if (!modifiers?.toggle && !modifiers?.range) playback.seekPanel(index);
  };
  const selectAll = () => {
    if (project.panelCount > 1000) { setSelectionError('Select up to 1,000 panels per edit. Use Shift to choose a smaller range.'); return; }
    setSelection(Array.from({ length: project.panelCount }, (_, i) => i));
  };
  async function perform(edit?: PanelEdit, files?: File[]): Promise<boolean> {
    const result = await panelAction(edit, files);
    if (!result) return false;
    let next = selection;
    if (!edit) next = Array.from({ length: result.project.panelCount - project.panelCount }, (_, i) => project.panelCount + i);
    else if (edit.command === 'panel.organize') {
      const p = edit.changes;
      if (p.action === 'move') next = p.indices.map((_, i) => p.to + i);
      else if (p.action === 'remove') next = result.project.panelCount ? [Math.min(p.indices[0], result.project.panelCount - 1)] : [];
      else next = [...p.indices].sort((a, b) => a - b).map((index, i) => index + i + 1);
    }
    if (next.length) { setSelected(next[0]); anchor.current = next[0]; }
    setSelection(next); setStage('edit');
    return true;
  }
  const cache = useRef(panels);
  const pending = useRef(new Set<number>());
  const active = useRef(true);
  const blocked = useRef(false);
  const [pageError, setPageError] = useState('');
  const revision = useRef(project.revision);
  revision.current = project.revision;
  useEffect(() => {
    cache.current = new Map(snapshot.page.panels.map(panel => [panel.index, panel]));
    pending.current.clear(); blocked.current = false; setPageError('');
    setPanels(new Map(cache.current));
  }, [project.revision, snapshot.page]);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => { if (wide) setInspect(false); }, [wide]);
  useEffect(() => {
    const bounded = Math.max(0, Math.min(selected, project.panelCount - 1));
    const keep = selection.filter(i => i < project.panelCount);
    const next = keep.length ? keep : project.panelCount ? [bounded] : [];
    setSelected(next.includes(bounded) ? bounded : next[0] ?? 0);
    setSelection(next);
    anchor.current = Math.max(0, Math.min(anchor.current, project.panelCount - 1));
  }, [project.panelCount]);

  const ensure = useCallback((start: number, end: number) => {
    if (blocked.current || !window.manhwa) return;
    for (let index = start; index < Math.min(end, project.panelCount); index++) {
      if (cache.current.has(index) || pending.current.has(index)) continue;
      const offset = index;
      const requested = Array.from({ length: Math.min(PANEL_PAGE_SIZE, project.panelCount - offset) }, (_, i) => offset + i);
      requested.forEach(item => pending.current.add(item));
      window.manhwa.getPanelPage(project.projectId, offset).then(value => {
        if (!active.current || revision.current !== project.revision) return;
        if (!isPanelPage(value) || value.projectId !== project.projectId || value.revision !== project.revision || value.offset !== offset || value.total !== project.panelCount)
          throw new Error('The panel page does not match the current project.');
        value.panels.forEach(panel => cache.current.set(panel.index, panel));
      }).catch(reason => {
        if (active.current && revision.current === project.revision) { blocked.current = true; setPageError(String(reason)); }
      }).finally(() => {
        if (active.current && revision.current === project.revision) {
          requested.forEach(item => pending.current.delete(item));
          setPanels(new Map(cache.current));
        }
      });
    }
  }, [project.projectId, project.panelCount, project.revision]);
  useEffect(() => { if (musicPreviewIndex !== null) ensure(musicPreviewIndex, musicPreviewIndex + 1); }, [musicPreviewIndex, ensure]);
  useEffect(() => { ensure(selected, selected + 1); }, [selected, ensure]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || isTyping(event.target)) return;
      if (event.ctrlKey && !event.altKey && /^[1-4]$/.test(event.key)) {
        const target = workflowStages[Number(event.key) - 1]; if (!target) return;
        event.preventDefault(); const id = target.id; navigate(id); document.getElementById(`stage-${id}`)?.focus();
      } else if (event.key === 'F6' && stage === 'edit') {
        event.preventDefault();
        const candidates = Array.from(document.querySelectorAll<HTMLElement>('[data-panel-library],[data-preview-focus],[data-caption-focus],[data-inspector-focus],[data-playback-toggle]'))
          .filter(element => element.getClientRects().length && !element.hasAttribute('disabled'));
        const current = candidates.findIndex(element => element === document.activeElement || element.contains(document.activeElement));
        candidates[(current + (event.shiftKey ? candidates.length - 1 : 1)) % candidates.length]?.focus();
      } else if (stage === 'edit' && !isTyping(event.target)) {
        const panelMarker = panels.get(selected)?.markerTime;
        if (event.code === 'Space' && imagesOnly) { event.preventDefault(); setImageMusicPlaying(value => !value); }
        else if (event.key === 'ArrowLeft' && selected > 0) { event.preventDefault(); selectPanel(selected - 1); }
        else if (event.key === 'ArrowRight' && selected + 1 < project.panelCount) { event.preventDefault(); selectPanel(selected + 1); }
        else if (event.key.toLowerCase() === 'm') { event.preventDefault(); void perform({ command: 'panel.marker', changes: { index: selected, time: imageMusicTime } }); }
        else if (event.key === 'Delete' && panelMarker !== null && panelMarker !== undefined) { event.preventDefault(); void perform({ command: 'panel.marker', changes: { index: selected, time: null } }); }
      }
    };
    document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key);
  }, [stage, imagesOnly, selected, project.panelCount, panels, imageMusicTime]);
  const edit = () => setStage('edit');
  const showIssue = () => {
    const index = project.readiness.firstPanelIssue;
    if (index !== null) { setSelected(index); setSelection([index]); }
    setStage('edit'); setCompactView('preview'); if (!wide) setInspect(true);
  };
  const musicInspector = <AudioEditor project={project} imagesOnly imageTargetTime={selectedImageStart} chapterDuration={livePreview.chapter?.duration ?? project.duration}
    onMusicTime={setImageMusicTime} onMusicPlaying={setImageMusicPlaying} onMusicSource={(url, duration, sourceStart, placementStart, details) => { setMusicTrack(details); setMusicUrl(url); setMusicDuration(duration); setMusicSourceStart(sourceStart); setMusicPlacementStart(placementStart); }}
    active={imagesOnly && inspectorTab === 'music' && (wide || inspect)} busy={reloading} disabled={reloading || !connected || scriptDraft || captionDraft || renderBusy} action={audioAction} draftChanged={audioDraftChanged}
    player={playback} panel={panel} selectPanel={selectPanel} viewPanel={() => { setInspectorTab('panel'); setStage('edit'); }} />;
  const inspector = <Inspector video={<div ref={setVideoTarget} />} panel={panel} project={project} selection={selection} busy={reloading || !connected || scriptDraft || audioDraft || captionDraft || renderBusy} apply={edit => { void perform(edit); }}
    crop={() => { if (panel) { setInspect(false); setCropping(panel); } }} tab={inspectorTab} onTabChange={setInspectorTab} music={imagesOnly ? musicInspector : undefined} audio={!imagesOnly ? <>      <ScriptVoice importAudioRef={importAudioRef} project={project} active={!imagesOnly} disabled={reloading || !connected || audioDraft || captionDraft || renderBusy} busy={reloading} action={storyAction} draftChanged={draftChanged}
        play={playback.playPassage} playbackReady={playback.ready} jump={index => { selectPanel(index); setStage('edit'); setInspectorTab('panel'); }} />
      <AudioEditor project={project} imageTargetTime={selectedImageStart} chapterDuration={livePreview.chapter?.duration ?? project.duration}
        onMusicTime={setImageMusicTime} onMusicPlaying={setImageMusicPlaying} onMusicSource={(url, duration, sourceStart, placementStart, details) => { setMusicTrack(details); setMusicUrl(url); setMusicDuration(duration); setMusicSourceStart(sourceStart); setMusicPlacementStart(placementStart); }} active={!imagesOnly} busy={reloading} disabled={reloading || !connected || scriptDraft || captionDraft || renderBusy} action={audioAction} draftChanged={audioDraftChanged}
        player={playback} panel={panel} selectPanel={selectPanel} viewPanel={() => { setStage('edit'); setInspectorTab('panel'); }} /></> : undefined} captions={!imagesOnly ? <div ref={setCaptionTarget} className="caption-host" /> : undefined} />;
  const preview = <section className="preview-card" aria-labelledby="preview-title" data-preview-focus tabIndex={-1}>
    <div className="section-heading"><h2 id="preview-title">Preview</h2><span className="count">{project.resolution[0] === project.resolution[1] ? '1:1' : project.resolution[0] * 5 === project.resolution[1] * 4 ? '4:5' : '9:16'}</span></div>
    {project.panelCount > 0 ? <><ChapterFrame panel={livePreviewPanel} chapter={livePreview.chapter} seconds={previewTime} />
      <div className="preview-navigation"><Button variant="secondary" onClick={() => selectPanel(Math.max(0, selected - 1))} disabled={selected === 0} aria-label="Previous panel">← Previous</Button>
        <span data-selection-label aria-live="polite">Panel {selected + 1} of {project.panelCount}</span>
        <Button variant="secondary" onClick={() => selectPanel(Math.min(project.panelCount - 1, selected + 1))} disabled={selected === project.panelCount - 1} aria-label="Next panel">Next →</Button></div>
      {livePreview.error ? <p className="preview-hint" role="alert">{livePreview.error} <Button variant="quiet" onClick={livePreview.retry}>Retry preview</Button></p>
        : <p className="preview-hint">{imagesOnly ? 'Play the timeline to preview effects. Preview size controls playback quality; export keeps full resolution.' : 'Play below to review motion and captions.'}</p>}</> :
      <EmptyState title="No panels to preview" action={<Button variant="secondary" disabled={reloading || !connected} onClick={() => { void perform(); }}>Import images</Button>}>Choose PNG, JPEG, or WebP images to begin your story.</EmptyState>}
  </section>;
  return <main id="main-content" tabIndex={-1} className="project-workspace" data-project-id={project.projectId}>
    <h1 className="sr-only">{project.name || 'Untitled project'}</h1>
    {headerTarget && createPortal(<>
      <Button id="stage-export" data-open-export aria-haspopup="dialog" onClick={() => navigate('export')}>Export</Button>
    </>, headerTarget)}
    {(project.warningCount > 0 || (!imagesOnly && project.audioMissing)) && <div className="notice warning-notice" data-media-warning role="status">
      <div><strong>{project.warningCount ? `${project.warningCount} panel${project.warningCount === 1 ? '' : 's'} need source files checked` : 'Narration file is missing'}</strong>
        <p>Restore missing sources, then reload.{project.audioMissing ? ' The narration source is unavailable.' : ''}</p></div>
      <Button variant="secondary" onClick={project.warningCount ? showIssue : () => navigate('voice')}>Review sources</Button></div>}
    {pageError && <Notice tone="error" title="Panels could not be loaded" action={<Button variant="secondary" onClick={() => { blocked.current = false; setPageError(''); ensure(selected, selected + 1); }}>Retry loading panels</Button>}>{pageError}</Notice>}
    {selectionError && <Notice tone="warning" title="Selection limit" action={<Button variant="quiet" onClick={() => setSelectionError('')}>Dismiss</Button>}>{selectionError}</Notice>}
    <section id="view-edit" aria-label="Panel editor" hidden={stage !== 'edit'}>
      <div className="workspace-toolbar"><p>{imagesOnly ? 'Arrange images. Adjust timing and effects in Inspector → Video.' : 'Browse panels, preview narration, and inspect saved settings.'}</p>
        <div className="workspace-tools">{compact && <div className="compact-switch" role="group" aria-label="Workspace view">
          <Button variant="quiet" aria-pressed={compactView === 'panels'} onClick={() => setCompactView('panels')} data-compact-view="panels">Panels</Button>
          <Button variant="quiet" aria-pressed={compactView === 'preview'} onClick={() => setCompactView('preview')} data-compact-view="preview">Preview</Button></div>}
          {!wide && <Button variant="secondary" data-open-inspector onClick={() => setInspect(true)} aria-haspopup="dialog">Inspector</Button>}</div></div>
      <Workspace wide={wide} compact={compact} view={compactView} resetKey={project.projectId}
        library={<PanelLibrary total={project.panelCount} selected={selected} selection={selection} busy={reloading || !connected || scriptDraft || audioDraft || captionDraft || renderBusy} revision={project.revision} panels={panels} ensure={ensure} onSelect={selectPanel}
          edit={edit => { void perform(edit); }} selectOne={() => setSelection([selected])}
          actions={<PanelCopies projectId={project.projectId} revision={project.revision} total={project.panelCount} disabled={reloading || !connected || scriptDraft || audioDraft || captionDraft || renderBusy} action={copyAction} />}
          upscayl={<PanelUpscayl projectId={project.projectId} revision={project.revision} selected={selection} total={project.panelCount} selectMatches={indices => { if (indices.length) { selectPanel(indices[0]); setSelection(indices); } }} disabled={reloading || !connected || scriptDraft || audioDraft || captionDraft || renderBusy} />}
          selectAll={selectAll} importImages={files => { void perform(undefined, files); }} onRemove={() => { void perform({ command: 'panel.organize', changes: { indices: selection, action: 'remove' } }); }} onMove={(indices, to) => { void perform({ command: 'panel.organize', changes: { indices, action: 'move', to } }); }} />}
        preview={preview} captions={undefined} inspector={inspector} />
      <Timeline projectId={project.projectId} panels={panels} timings={livePreview.chapter?.timings ?? []} ensure={ensure} selected={selected} musicUrl={musicUrl} musicDuration={musicDuration} musicSourceStart={musicSourceStart} musicPlacementStart={musicPlacementStart} musicTrack={musicTrack} musicSelected={inspectorTab === 'music'} musicBusy={musicAdding || reloading || !connected || scriptDraft || audioDraft || captionDraft || renderBusy} onAddMusic={() => void addTimelineMusic()} onMusicSettings={openTimelineMusic} projectAudio={!imagesOnly ? playback.controls : undefined} onProjectAudio={() => { navigate('voice'); if (!project.readiness.hasNarration || project.audioMissing) importAudioRef.current?.(); }} projectAudioDuration={playback.source?.duration ?? project.duration} externalClock={!imagesOnly && playback.ready} playhead={previewTime} playing={imagesOnly || !playback.ready ? imageMusicPlaying : playback.playing} loop={previewLoop}
        onSelect={index => { selectPanel(index); const timing = livePreview.chapter?.timings[index]; if (timing) setImageMusicTime(timing[1]); }} onSeek={seconds => { setImageMusicTime(seconds); if (!imagesOnly) playback.seek(seconds); }} onPlay={value => { if (imagesOnly || !playback.ready) setImageMusicPlaying(value); else if (value !== playback.playing) void playback.toggle(); }} onLoop={setPreviewLoop}
        onMarker={(index, time) => { void perform({ command: 'panel.marker', changes: { index, time } }); }} onMove={(indices, to) => { void perform({ command: 'panel.organize', changes: { indices, action: 'move', to } }); }} />
    </section>
    {musicError && <Notice tone="error" title="Music could not be added" action={<Button variant="quiet" onClick={() => setMusicError('')}>Dismiss</Button>}>{musicError}</Notice>}
    <Dialog title="Export" open={exportOpen} className="export-dialog" close={() => setExportOpen(false)}>
      <ExportEditor project={project} active={exportOpen || stage === 'edit'} captionTarget={captionTarget} videoTarget={videoTarget} disabled={reloading || !connected || scriptDraft || audioDraft} action={exportAction} draftChanged={captionDraftChanged} renderChanged={renderChanged} pause={playback.pause} navigate={navigate} />
    </Dialog>
    {(['import'] as const).map(id => <section key={id} id={`view-${id}`} aria-label="Import sources" hidden={stage !== id}>
      <StageGuide stage={id} project={project} edit={edit} open={open} importPanels={() => { void perform(); }} disabled={reloading || !connected} /></section>)}
    {inspect && !wide && <Dialog title="Inspector" close={() => setInspect(false)} drawer>{inspector}</Dialog>}
    {cropping && <CropEditor panel={cropping} project={project} busy={reloading || !connected} apply={perform} close={() => setCropping(undefined)} />}
  </main>;
}
