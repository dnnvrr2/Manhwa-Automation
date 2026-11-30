import { isPanelCopyResult, type PanelCopyRequest, type PanelCopyResult } from '../../desktop/contracts';
import '@fontsource-variable/manrope';
import '@fontsource/ibm-plex-mono/400.css';
﻿import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { isStoryResult, isAudioResult, type StoryRequest, type StoryResult, type AudioRequest, type AudioResult } from '../../desktop/contracts';
import { isServiceStatus, isProjectOpenResult, type PanelEdit, type ProjectOpenResult, type ServiceStatus } from '../../desktop/contracts';
import { ProjectModeDialog } from './project-mode';
import { ProjectViewer } from './project-viewer';
import { Button, Dialog, isTyping } from './ui';
import './styles.css';
import { isExportResult, type ExportRequest, type ExportResult } from '../../desktop/contracts';
import { Home } from './home';
import studioLogo from '../../assets/icons/studio-logo-panels.svg';
import type { ProjectCreation } from '../../desktop/contracts';
import { ExportWindowView } from './export-window';

const initial: ServiceStatus = { state: 'starting', message: 'Connecting to your local engine…' };
type OpenedProject = Extract<ProjectOpenResult, { kind: 'opened' }>;

function RenameDialog({ name, busy, cancel, rename, error }: { name: string; busy: boolean; cancel: () => void; rename: (name: string) => void; error: string | null }) {
  const [value, setValue] = useState(name);
  return <Dialog title="Rename project" busy={busy} close={cancel}>
    <form onSubmit={event => { event.preventDefault(); rename(value.trim()); }}>
      <label htmlFor="project-name">Project name</label><input id="project-name" data-project-name data-dialog-autofocus autoFocus value={value} maxLength={512} disabled={busy} onChange={event => setValue(event.target.value)} />
      <p>Your panels, script, and media stay together. You can undo this change.</p>
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions"><Button variant="secondary" disabled={busy} onClick={cancel}>Cancel</Button>
        <Button data-apply-name type="submit" disabled={busy || !value.trim() || value.trim() === name}>{busy ? 'Applying…' : 'Rename'}</Button></div></form>
  </Dialog>;
}

function App() {
  const [status, setStatus] = useState<ServiceStatus>(initial);
  const [project, setProject] = useState<OpenedProject | null>(null);
  const [showHome, setShowHome] = useState(true);
  const [createTrigger, setCreateTrigger] = useState(0);
  useEffect(() => { if (project) setShowHome(false); }, [project?.project.projectId]);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [working, setWorking] = useState(false);
  const [scriptDraft, setScriptDraft] = useState(false);
  const [audioDraft, setAudioDraft] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(false);
  const [renderBusy, setRenderBusy] = useState(false);
  const [choosingMode, setChoosingMode] = useState(false);
  const [modeError, setModeError] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [headerTarget, setHeaderTarget] = useState<HTMLDivElement | null>(null);
  const [help, setHelp] = useState(false);
  const [error, setError] = useState<{ message: string; action: string } | null>(null);

  function acceptStatus(value: unknown) {
    if (isServiceStatus(value)) setStatus(value);
    else setStatus({ state: 'error', message: 'The desktop returned an invalid engine status.',
      action: 'Restart Manhwa Studio. If this continues, rebuild the desktop and frontend together.' });
  }

  useEffect(() => { if (status.state !== 'ready') setRenderBusy(false); }, [status.state]);
  useEffect(() => {
    const api = window.manhwa;
    if (!api) {
      setStatus({ state: 'error', message: 'The desktop connection is unavailable.',
        action: 'Open this application with npm run dev or npm start in the project folder.' });
      return;
    }
    let active = true;
    const unsubscribe = api.onServiceStatus(value => { if (active) acceptStatus(value); });
    const projectUnsubscribe = api.onProjectChanged(value => {
      if (!active || !isProjectOpenResult(value)) return;
      if (value.kind === 'error') { setError(value); return; }
      if (value.kind === 'opened') setProject(previous => !previous ? value : previous.project.projectId === value.project.projectId
        && value.project.revision >= previous.project.revision ? value : previous);
    });
    api.getServiceStatus().then(value => { if (active) acceptStatus(value); }).catch(reason => {
      if (active) setStatus({ state: 'error', message: String(reason), action: 'Restart the desktop application and try again.' });
    });
    return () => { active = false; unsubscribe(); projectUnsubscribe(); };
  }, []);

  async function retry() {
    if (!window.manhwa || busy) return;
    setBusy(true); setStatus(initial);
    try { acceptStatus(await window.manhwa.retryService()); }
    catch (reason) { setStatus({ state: 'error', message: String(reason), action: 'Restart the desktop application and try again.' }); }
    finally { setBusy(false); }
  }

  function startCreation() {
    if (scriptDraft || audioDraft || captionDraft || renderBusy || working || opening) return;
    goHome(); setCreateTrigger(value => value + 1);
  }
  function goHome() {
    if (scriptDraft || audioDraft || captionDraft || renderBusy || working || opening) return;
    document.querySelectorAll<HTMLMediaElement>('audio, video').forEach(media => media.pause());
    setShowHome(true);
    requestAnimationFrame(() => document.getElementById('home-content')?.focus());
  }
  async function open(reload = false, create = false, options?: ProjectCreation, filename?: string): Promise<boolean> {
    if (!window.manhwa || opening || working) return false;
    if (scriptDraft || audioDraft || captionDraft || renderBusy) { setError({ message: 'Editor changes are syncing.', action: 'Wait for syncing to finish before opening another project.' }); return false; }
    setOpening(true); setError(null);
    try {
      const result: unknown = await (create ? window.manhwa.createProject(options) : reload ? window.manhwa.reloadProject() : window.manhwa.openProject(filename));
      if (!isProjectOpenResult(result)) throw new Error('The desktop returned invalid project data.');
      if (result.kind === 'opened') { setProject(result); setShowHome(false); if (create) { setChoosingMode(true); setModeError(''); } requestAnimationFrame(() => document.getElementById('main-content')?.focus()); return true; }
      else if (result.kind === 'error') setError(result);
    } catch (reason) { setError({ message: String(reason), action: 'Check the project file and try opening it again.' }); }
    finally { setOpening(false); }
    return false;
  }

  async function chooseProjectMode(mode: 'narrated' | 'images', resolution: [number, number]) {
    if (!project || !window.manhwa || working) return;
    setWorking(true); setModeError('');
    try {
      const { projectId, revision } = project.project;
      const page = await window.manhwa.exportAction(projectId, revision, { action: 'read' });
      if (page.kind !== 'export-page') throw new Error(page.kind === 'error' ? page.message : 'Project settings could not be read.');
      const updated = await window.manhwa.exportAction(projectId, revision, { action: 'settings', settings: page.settings, resolution: mode === 'images' ? resolution : page.resolution, fps: page.fps,
        imageVideo: { mode, duration: 3, turbulence: true, strength: 48, speed: .2 } });
      if (updated.kind !== 'opened') throw new Error(updated.kind === 'error' ? updated.message : 'Project mode could not be applied.');
      setProject(updated);
      const saved = await window.manhwa.saveProject(projectId, updated.project.revision, false);
      if (saved.kind !== 'opened') throw new Error(saved.kind === 'error' ? saved.message : 'Project mode could not be saved.');
      setProject(saved); setChoosingMode(false);
    } catch (reason) { setModeError(String(reason).replace(/^Error: /, '')); }
    finally { setWorking(false); }
  }

  async function act(action: 'save' | 'save-as' | 'undo' | 'redo' | 'rename', name = '') {
    if (!project || !window.manhwa || working || opening || status.state !== 'ready') return;
    if (scriptDraft || audioDraft || captionDraft || renderBusy) { setError({ message: 'Editor changes are syncing.', action: 'Wait for syncing to finish before continuing.' }); return; }
    setWorking(true); setError(null);
    try {
      const { projectId, revision } = project.project;
      const result: unknown = action === 'rename' ? await window.manhwa.renameProject(projectId, revision, name)
        : action === 'undo' || action === 'redo' ? await window.manhwa.projectHistory(projectId, revision, action)
        : await window.manhwa.saveProject(projectId, revision, action === 'save-as');
      if (!isProjectOpenResult(result)) throw new Error('The editor returned invalid project state. Reopen the project or its recovery copy.');
      if (result.kind === 'opened') {
        setProject(previous => previous?.project.projectId === result.project.projectId && previous.project.revision > result.project.revision ? previous : result);
        if (action === 'rename') setRenaming(false);
      } else if (result.kind === 'error') setError(result);
    } catch (reason) { setError({ message: String(reason), action: 'Keep the editor open and retry. Use Save as if the original file changed or is unavailable.' }); }
    finally { setWorking(false); }
  }
  async function copyAction(request: PanelCopyRequest): Promise<PanelCopyResult> {
    if (!project || !window.manhwa || status.state !== 'ready') return { kind: 'error', message: 'Reconnect the engine before making copies.', action: 'Retry connection.' };
    try {
      const result: unknown = await window.manhwa.panelCopies(project.project.projectId, project.project.revision, request);
      if (!isPanelCopyResult(result)) throw new Error('The desktop returned invalid copy information.');
      return result;
    } catch (reason) { return { kind: 'error', message: String(reason), action: 'Check the destination and sources, then retry.' }; }
  }
  async function panelAction(edit?: PanelEdit, files?: File[]): Promise<OpenedProject | null> {
    if (!project || !window.manhwa || working || opening || status.state !== 'ready') return null;
    if (scriptDraft || audioDraft || captionDraft || renderBusy) return null;
    setWorking(true); setError(null);
    try {
      const { projectId, revision } = project.project;
      const result: unknown = edit ? await window.manhwa.editPanels(projectId, revision, edit) : await window.manhwa.importPanels(projectId, revision, files);
      if (!isProjectOpenResult(result)) throw new Error('The editor returned invalid panel state. Reopen the project or its recovery copy.');
      if (result.kind === 'opened') {
        setProject(previous => previous?.project.projectId === result.project.projectId && previous.project.revision > result.project.revision ? previous : result);
        return result;
      }
      if (result.kind === 'error') setError(result);
    } catch (reason) { setError({ message: String(reason), action: 'Review the selected panels and source files, then retry. Your project remains open.' }); }
    finally { setWorking(false); }
    return null;
  }
  async function storyAction(request: StoryRequest): Promise<StoryResult> {
    if (!project || !window.manhwa || status.state !== 'ready') return { kind: 'error', message: 'Reconnect the engine before editing the script.', action: 'Retry connection.' };
    const mutating = !['read', 'status', 'draft'].includes(request.action);
    if (mutating && (working || opening)) return { kind: 'cancelled' };
    if (mutating) { setWorking(true); setError(null); }
    try {
      const result: unknown = await window.manhwa.storyAction(project.project.projectId, project.project.revision, request);
      if (!isStoryResult(result)) throw new Error('The desktop returned invalid script data.');
      if (result.kind === 'opened') setProject(previous => previous?.project.projectId === result.project.projectId && previous.project.revision > result.project.revision ? previous : result);
      return result;
    } catch (reason) { return { kind: 'error', message: String(reason), action: 'Keep your draft and retry the action.' }; }
    finally { if (mutating) setWorking(false); }
  }
  async function audioAction(request: AudioRequest): Promise<AudioResult> {
    if (!project || !window.manhwa || status.state !== 'ready') return { kind: 'error', message: 'Reconnect the engine before editing audio.', action: 'Retry connection.' };
    const mutating = !['read', 'locate', 'waveform', 'draft', 'cancel-preview'].includes(request.action);
    if (mutating && (working || opening)) return { kind: 'cancelled' };
    if (mutating) { setWorking(true); setError(null); }
    try {
      const result: unknown = await window.manhwa.audioAction(project.project.projectId, project.project.revision, request);
      if (!isAudioResult(result)) throw new Error('The desktop returned invalid transcript/audio data.');
      if (result.kind === 'opened') setProject(previous => previous?.project.projectId === result.project.projectId && previous.project.revision > result.project.revision ? previous : result);
      return result;
    } catch (reason) { return { kind: 'error', message: String(reason), action: 'Keep your work open and retry the action.' }; }
    finally { if (mutating) setWorking(false); }
  }

  async function exportAction(request: ExportRequest): Promise<ExportResult> {
    if (!project || !window.manhwa || status.state !== 'ready') return { kind: 'error', message: 'Reconnect the engine before rendering.', action: 'Retry connection.' };
    const mutating = ['settings','preview','export'].includes(request.action);
    if (mutating && (working || opening)) return { kind: 'cancelled' };
    if (mutating) setWorking(true);
    try {
      const result: unknown = await window.manhwa.exportAction(project.project.projectId, project.project.revision, request);
      if (!isExportResult(result)) throw new Error('The desktop returned invalid export data.');
      if (result.kind === 'opened') setProject(previous => previous?.project.projectId === result.project.projectId && previous.project.revision > result.project.revision ? previous : result);
      return result;
    } catch (reason) { return { kind: 'error', message: String(reason), action: 'Keep the project open, check the output folder, and retry.' }; }
    finally { if (mutating) setWorking(false); }
  }

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === '?' && !isTyping(event.target) && !document.querySelector('dialog[open]')) { event.preventDefault(); setHelp(true); return; }
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.repeat) return;
      if (document.querySelector('dialog[open]')) return;
      const typing = isTyping(event.target);
      const letter = event.key.toLowerCase();
      if (letter === 'n') { event.preventDefault(); startCreation(); return; }
      if (letter === 'o') { event.preventDefault(); void open(); return; }
      if (!project) return;
      if (letter === 's') { event.preventDefault(); void act(event.shiftKey ? 'save-as' : 'save'); }
      else if (!typing && !renaming && (letter === 'z' || letter === 'y')) {
        event.preventDefault();
        const direction = letter === 'y' || event.shiftKey ? 'redo' : 'undo';
        if (direction === 'undo' ? project.project.canUndo : project.project.canRedo) void act(direction);
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [project, working, opening, status.state, renaming, scriptDraft, audioDraft, captionDraft, renderBusy]);

  useEffect(() => {
    document.title = project ? `${project.project.dirty ? '* ' : ''}${project.project.name || 'Untitled project'} - Manhwa Studio` : 'Manhwa Studio';
  }, [project?.project.name, project?.project.dirty]);

  const disabled = captionDraft || renderBusy || working || opening || status.state !== 'ready';
  const saveStatus = project ? project.project.dirty ? 'Unsaved changes' : project.project.autosaveState === 'saved' ? 'Autosaved' : 'Saved' : '';

  return <div className="studio">
    <a className="skip-link" href={showHome ? '#home-content' : '#main-content'}>Skip to workspace</a>
    <header className="topbar">
      <button type="button" className="studio-home" aria-label="Manhwa Studio home" title="Home" disabled={disabled || scriptDraft || audioDraft} onClick={goHome}><img src={studioLogo} width={32} height={32} alt="" /><span>Manhwa <strong>Studio</strong></span></button>
      <div className="top-actions">
        <div className="header-project-tools" ref={setHeaderTarget} />
        {project && !showHome && <><span className="save-state" data-save-state={project.project.dirty ? 'dirty' : 'saved'} data-project-revision={project.project.revision} role="status">{saveStatus}</span>
          <div className="project-actions"><Button variant="secondary" data-project-rename onClick={() => { setError(null); setRenaming(true); }} disabled={disabled || scriptDraft || audioDraft}>Rename project</Button><Button variant="secondary" data-reload-project onClick={() => open(true)} disabled={disabled || scriptDraft || audioDraft}>Reload project</Button><Button variant="secondary" data-project-undo title={project.project.undoLabel || 'Undo'} aria-keyshortcuts="Control+Z" onClick={() => act('undo')} disabled={disabled || !project.project.canUndo}>Undo</Button>
            <Button variant="secondary" data-project-redo title={project.project.redoLabel || 'Redo'} aria-keyshortcuts="Control+Y" onClick={() => act('redo')} disabled={disabled || !project.project.canRedo}>Redo</Button>
            <Button data-project-save onClick={() => act('save')} disabled={disabled} aria-keyshortcuts="Control+S">{working ? 'Working…' : 'Save'}</Button>
            <Button variant="secondary" data-project-save-as onClick={() => act('save-as')} disabled={disabled} aria-keyshortcuts="Control+Shift+S">Save as</Button></div></>}
        <span className="engine-badge" data-service-state={status.state} role="status" title={status.state === 'ready' ? 'Engine ready' : status.message}><span className={`status-dot ${status.state}`} aria-hidden="true" />
          <span className={status.state === 'ready' ? 'sr-only' : ''}>{status.state === 'ready' ? 'Engine ready' : status.state === 'error' ? 'Engine unavailable' : 'Connecting...'}</span></span>
        <Button variant="secondary" data-new-project onClick={startCreation} disabled={disabled || scriptDraft || audioDraft} aria-keyshortcuts="Control+N">New project</Button>
        <Button variant="secondary" data-open-project onClick={() => open()} disabled={status.state !== 'ready' || opening || working} aria-keyshortcuts="Control+O">
          {opening ? 'Opening…' : project ? 'Open another project' : 'Open project'}</Button>
        <Button variant="quiet" data-open-help onClick={() => setHelp(true)} aria-haspopup="dialog" aria-keyshortcuts="Shift+/">Help</Button>
      </div>
    </header>
    {status.state === 'error' && <div className="notice error-notice" role="alert">
      <div><strong>{status.message}</strong><p>{status.action}</p></div>
      {window.manhwa && <Button data-retry-service onClick={retry} disabled={busy}>Retry connection</Button>}
    </div>}
    {error && <div className="notice error-notice" data-project-error role="alert"><div><strong>Project action could not finish</strong><p>{error.message}</p><p>{error.action}</p></div>
      <Button variant="secondary" onClick={() => setError(null)}>Dismiss</Button></div>}
    {scriptDraft && <div className="draft-banner" role="status">Syncing script, captions, and panel timing...</div>}
    {audioDraft && <div className="draft-banner" role="status" data-audio-draft-banner>Syncing audio settings...</div>}
    {captionDraft && <div className="draft-banner" role="status" data-caption-draft-banner>Syncing caption and video settings...</div>}
    {renderBusy && <div className="draft-banner" role="status">Rendering is in progress. Finish or cancel in Export to resume editing.</div>}
    {project && <div className="editor-surface" hidden={showHome}><ProjectViewer key={project.project.projectId} snapshot={project} headerTarget={showHome ? null : headerTarget}
      open={() => open()} panelAction={panelAction} copyAction={copyAction} storyAction={storyAction} audioAction={audioAction} exportAction={exportAction} captionDraftChanged={setCaptionDraft} renderChanged={setRenderBusy} captionDraft={captionDraft} renderBusy={renderBusy}
      draftChanged={setScriptDraft} audioDraftChanged={setAudioDraft} scriptDraft={scriptDraft} audioDraft={audioDraft} reloading={opening || working} connected={status.state === 'ready' && !choosingMode && !showHome} /></div>}
    {showHome && <Home connected={status.state === 'ready'} busy={opening || working || scriptDraft || audioDraft || captionDraft || renderBusy} create={options => open(false, true, options)} open={filename => { void open(false, false, undefined, filename); }} resume={() => setShowHome(false)} hasProject={!!project} busyChanged={setWorking} refreshKey={project?.project.revision ?? 0} createTrigger={createTrigger} />}
    {!showHome && project?.project.recovered && <div className="notice recovery-notice" role="status"><div><strong>Recovered changes are open</strong><p>Review your work, then Save or Save as to keep this version.</p></div></div>}
    {project?.project.autosaveState === 'error' && <div className="notice error-notice" data-autosave-error role="alert"><div><strong>Project could not be autosaved</strong><p>{project.project.autosaveMessage}</p></div></div>}
    {choosingMode && project && <ProjectModeDialog name={project.project.name} busy={working} error={modeError} choose={chooseProjectMode} close={() => { if (!working) setChoosingMode(false); }} />}
    {renaming && project && <RenameDialog name={project.project.name} busy={working} cancel={() => setRenaming(false)} rename={name => act('rename', name)} error={error?.message ?? null} />}
    {help && <Dialog title="Workspace help" close={() => setHelp(false)}><p>Open a project saved by Manhwa Studio. Use the checklist to review sources, script counts, and export preparation.</p>
      {status.state === 'ready' && <section data-dependency-diagnostics aria-label="App diagnostics"><h3>App diagnostics</h3><p>Engine {status.engine.engineVersion} · Python {status.engine.pythonVersion}. Checks reflect this app session; restart after installing dependencies.</p><ul>{status.engine.diagnostics?.map(message => <li key={message}>{message}</li>)}</ul></section>}
      <p><kbd>Ctrl+N</kbd> creates a project; <kbd>Ctrl+O</kbd> opens one. In Script & voice, import ElevenLabs JSON with word timestamps or transcribe locally. Transcript replacement clears existing audio cuts and realigns panels; Undo restores the previous state.</p>
      <dl className="shortcut-list"><div><dt><kbd>Ctrl+S</kbd> / <kbd>Ctrl+Shift+S</kbd></dt><dd>Save / Save as</dd></div>
        <div><dt><kbd>Ctrl+Z</kbd> / <kbd>Ctrl+Y</kbd></dt><dd>Undo / Redo (Ctrl+Shift+Z also redoes)</dd></div>
        <div><dt><kbd>Space</kbd></dt><dd>Play or pause narration outside text fields and controls</dd></div>
        <div><dt><kbd>↑</kbd> <kbd>↓</kbd> / <kbd>Home</kbd> <kbd>End</kbd></dt><dd>Browse panels when the panel library is focused</dd></div>
        <div><dt><kbd>F6</kbd> / <kbd>Shift+F6</kbd></dt><dd>Move between editor panes and playback</dd></div>
        <div><dt><kbd>Ctrl+1</kbd> … <kbd>Ctrl+4</kbd></dt><dd>Switch workflow stages</dd></div></dl>
      <p>On wide windows, drag the dividers or focus one and use Left/Right to resize. Shift changes the step size; Home/End set the limits. Double-click a divider to reset sizes. Pane sizes are remembered on this machine.</p>
      <p>Ctrl-click toggles panel selection, Shift selects a range, and Ctrl+A selects all panels up to 1,000. Drag panels to reorder or use Earlier, Later, and Move. Remove keeps source images and supports Undo.</p>
      <p>Open Inspector to edit motion, anchors, duration, exact timing, and crops. Crop rectangles can be drawn, dragged, resized, or adjusted with percentage fields and arrow keys.</p>
      <p>Click Project audio in the timeline to import scripts and narration in the Inspector and transcribe locally with Phonon 2. Changes sync automatically. Review differences against original recognized words, play passages, and jump to panels.</p>
      <p>Transcript & audio selects recognized words with click/Shift-click or Shift+arrows. Delete cuts the selection; Ctrl+A selects the visible word page. Undo restores words and audio. Speed, pitch, and music changes sync automatically. Seek the waveform, zoom/scroll the timeline, and use Follow playhead to track words. Use the Inspector Captions tab for presets and styling. Use the Video tab in the Inspector for image timing, wave effects, size, and frame rate. Use Export for Render preview and final MP4 export. Wait for settings to sync before rendering. Cancel leaves the previous output intact; completed videos offer Play in video app and Open output folder.</p></Dialog>}
    <footer><span>{project && !showHome ? `${project.project.panelCount} panels | ${project.project.resolution.join(" x ")} | ${project.project.fps} fps` : "Ready"}</span><span>{project && !showHome ? "" : 'On-device processing'}</span></footer>
  </div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode>{location.hash === '#export' ? <ExportWindowView /> : <App />}</StrictMode>);
