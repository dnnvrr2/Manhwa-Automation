import { useAutoApply } from './auto-apply';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { MOTIONS, ZOOM_ANCHORS, type PanelEdit, type PanelInfo, type ProjectSummary } from '../../desktop/contracts';
import { Button, EmptyState } from './ui';

const time = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;
const effects: Record<string, string> = { zoom_in: 'Zoom in', slide_left: 'Slide left', slide_right: 'Slide right', slide_up: 'Slide up', slide_down: 'Slide down' };
function TimingEditor({ panel, selection, busy, apply }: { panel: PanelInfo; selection: number[]; busy: boolean; apply: (edit: PanelEdit) => void }) {
  const [start, setStart] = useState(String(panel.startTime));
  const [end, setEnd] = useState(String(panel.endTime));
  const [duration, setDuration] = useState(String(panel.endTime > panel.startTime ? panel.endTime - panel.startTime : 3));
  const [edited, setEdited] = useState(false);
  const [timingMode, setTimingMode] = useState<'duration' | 'exact'>('duration');
  useAutoApply({ duration, start, end, timingMode }, 0, edited && !busy && (timingMode === 'duration' ? !!duration && Number(duration) >= .05 && Number(duration) !== panel.endTime - panel.startTime : !!start && !!end && Number(end) > Number(start) && (Number(start) !== panel.startTime || Number(end) !== panel.endTime)), async () => {
    apply(timingMode === 'duration' ? { command: 'panel.duration', changes: { indices: selection, seconds: Number(duration) } } : { command: 'panel.timing', changes: { index: panel.index, start: Number(start), end: Number(end) } });
  });
  return <div className="timing-editor"><h4>Timing</h4>
    <form onSubmit={event => { event.preventDefault(); apply({ command: 'panel.duration', changes: { indices: selection, seconds: Number(duration) } }); }}>
      <label>Duration per selected panel (s)<input data-panel-duration type="number" min={.05} max={86400} step={.05} value={duration} disabled={busy} onChange={event => { setEdited(true); setTimingMode('duration'); setDuration(event.target.value); }} /></label>
      </form>
    <p className="hint">Shifts later panels. Narration and captions keep their timing.</p>
    {selection.length === 1 && <details><summary>Exact start and end</summary><form onSubmit={event => { event.preventDefault(); apply({ command: 'panel.timing', changes: { index: panel.index, start: Number(start), end: Number(end) } }); }}>
      <label>Start (s)<input data-panel-start type="number" min={0} max={86400} step={.01} value={start} disabled={busy} onChange={event => { setEdited(true); setTimingMode('exact'); setStart(event.target.value); }} /></label>
      <label>End (s)<input data-panel-end type="number" min={0} max={86400} step={.01} value={end} disabled={busy} onChange={event => { setEdited(true); setTimingMode('exact'); setEnd(event.target.value); }} /></label>
      </form>
      <p className="hint">Adjacent panels stay fixed. Keep this range between its neighbors.</p></details>}
  </div>;
}
export type InspectorTab = 'panel' | 'project' | 'music' | 'audio' | 'captions';
export function Inspector({ panel, project, selection, busy, apply, crop, tab, onTabChange, music, audio, captions, video }: { panel?: PanelInfo; project: ProjectSummary;
  selection: number[]; busy: boolean; apply: (edit: PanelEdit) => void; crop: () => void; tab: InspectorTab; onTabChange: (tab: InspectorTab) => void; music?: ReactNode; audio?: ReactNode; captions?: ReactNode; video?: ReactNode }) {
  return <aside className="panel-details" aria-label="Contextual inspector" data-inspector-focus tabIndex={-1}>
    <div className="section-heading"><h2>Inspector</h2><span className="count">{selection.length > 1 ? `${selection.length} selected` : 'Panel settings'}</span></div>
    <div className="inspector-tabs" role="group" aria-label="Inspector content">
      <Button variant="quiet" aria-pressed={tab === 'panel'} onClick={() => onTabChange('panel')}>Panel</Button>
      <Button variant="quiet" data-inspector-video-tab aria-pressed={tab === 'project'} onClick={() => onTabChange('project')}>Video</Button>
      {audio && <Button variant="quiet" aria-pressed={tab === 'audio'} onClick={() => onTabChange('audio')}>Audio</Button>}
      {captions && <Button variant="quiet" aria-pressed={tab === 'captions'} onClick={() => onTabChange('captions')}>Captions</Button>}
      {music && <Button variant="quiet" aria-pressed={tab === 'music'} onClick={() => onTabChange('music')}>Music</Button>}</div>
    <div hidden={tab !== 'audio'} className="inspector-audio-content">{audio}</div>
    <div hidden={tab !== 'captions'} className="inspector-caption-content">{captions}</div>
    <div hidden={tab !== 'project'} className="inspector-video-content">{video}</div>
    {tab === 'audio' || tab === 'captions' ? null : tab === 'music' && music ? <div className="inspector-music-content" data-inspector-music>{music}</div> : tab === 'project' ? <>
      <details><summary>Project file location</summary><code>{project.filePath}</code></details></> :
      panel ? <><p className="detail-number">Panel {panel.index + 1}</p><h3>{panel.label}</h3>
        {panel.issue && <div className="detail-warning" data-panel-issue><strong>{panel.issue === 'crop-unavailable' ? 'Original image shown' : panel.issue === 'source-missing' ? 'Original source is missing' : 'Image unavailable'}</strong>
          <p>{panel.issue === 'crop-unavailable' ? 'The saved crop is missing or unsupported. Restore it to see the cropped preview.' : panel.issue === 'image-unsupported' ? 'Use a PNG, JPEG, or WebP panel image.' : 'Restore the missing file at the saved path, then reload the project.'}</p>
          {panel.issuePath && <code>{panel.issuePath}</code>}</div>}
        {project.imageVideo?.mode === 'images' ? <dl className="panel-facts"><div><dt>Duration</dt><dd>{project.imageVideo.duration} s per image</dd></div><div><dt>Overlay</dt><dd>{project.imageVideo.turbulence ? 'Turbulent displacement' : 'Disabled'}</dd></div></dl> : <>
        <dl className="panel-facts"><div><dt>Saved timing</dt><dd>{time(panel.startTime)} – {time(panel.endTime)}</dd></div><div><dt>Duration</dt><dd>{Math.max(0, panel.endTime - panel.startTime).toFixed(2)} s</dd></div>
          <div><dt>Motion</dt><dd>{effects[panel.effect] ?? panel.effect}</dd></div><div><dt>Image</dt><dd>{panel.cropped ? 'Saved crop' : 'Original'}</dd></div></dl>
        </>}
        <div className="panel-edit-fields">{project.imageVideo?.mode !== 'images' && <><label>Motion{selection.length > 1 ? ' for selection' : ''}<select data-panel-effect value={selection.length > 1 ? '' : panel.effect} disabled={busy}
          onChange={event => apply({ command: 'panel.settings', changes: { indices: selection, field: 'effect', value: event.target.value } })}>
          {selection.length > 1 && <option value="" disabled>Choose for selected panels…</option>}
          {!MOTIONS.includes(panel.effect) && <option value={panel.effect}>{panel.effect} (saved)</option>}
          {MOTIONS.map(value => <option key={value} value={value}>{effects[value]}</option>)}</select></label>
          <label>Zoom anchor{selection.length > 1 ? ' for selection' : ''}<select data-panel-anchor value={selection.length > 1 ? '' : panel.zoomAnchor} disabled={busy}
            onChange={event => apply({ command: 'panel.settings', changes: { indices: selection, field: 'zoom_anchor', value: event.target.value } })}>
            {selection.length > 1 && <option value="" disabled>Choose for selected panels…</option>}
            {!ZOOM_ANCHORS.includes(panel.zoomAnchor) && <option value={panel.zoomAnchor}>{panel.zoomAnchor} (saved)</option>}
            {ZOOM_ANCHORS.map(value => <option key={value} value={value}>{value === 'custom' ? 'Custom (legacy)' : value[0].toUpperCase() + value.slice(1)}</option>)}</select></label>
          <p className="hint">Motion follows chapter playback and seeking. Custom retains the legacy anchor value.</p>
          <TimingEditor key={`${project.revision}-${panel.index}-${selection.join(',')}`} panel={panel} selection={selection} busy={busy} apply={apply} />
          </>}
          <div className="panel-tool-actions"><Button variant="secondary" data-open-crop disabled={busy || selection.length !== 1} onClick={crop}>Crop image</Button>
            <Button variant="quiet" data-reset-crop disabled={busy || !panel.cropped && !panel.cropRect || selection.length !== 1} onClick={() => apply({ command: 'panel.crop', changes: { index: panel.index, rect: null } })}>Reset crop</Button></div>
          {selection.length > 1 && <p className="hint">Select one panel to crop it or edit its exact timing.</p>}</div>
        {project.imageVideo?.mode !== 'images' && <><h4>Script paragraph</h4><p className="narration-excerpt">{panel.narration || 'No script paragraph for this panel.'}</p></>}
        <details><summary>Saved source path</summary><code>{panel.sourcePath || 'No source path saved.'}</code></details>
      </> : <EmptyState title={project.panelCount ? 'Loading panel details' : 'No panel selected'}>{project.panelCount ? 'Preparing the saved settings for this panel.' : 'Choose Import images to add your first panels.'}</EmptyState>}
  </aside>;
}
