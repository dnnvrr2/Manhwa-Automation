import { useAutoApply } from './auto-apply';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { isExportPage, isRenderJob, isExportRequest, type ImageVideoSettings, type CaptionStyle, type ExportPage, type ExportRequest, type ExportResult, type ProjectSummary, type RenderJob } from '../../desktop/contracts';
import { Button, Notice } from './ui';
import { createPortal } from 'react-dom';

const defaultImageVideo: ImageVideoSettings = { mode: 'narrated', duration: 3, turbulence: true, strength: 48, speed: .2 };
const presets: { name: string; note: string; style: Partial<CaptionStyle> }[] = [
  { name: 'Story highlight', note: 'Bold words with a yellow highlight', style: { font: 'Arial', font_size: 96, font_weight: 'Extra Bold', normal_color: 'FFFFFF', highlight_color: 'FFFF00', vertical_position: 960, horizontal_alignment: 'center', outline: 5, shadow: 0, all_caps: true, grouping: '2', highlight_mode: 'word' } },
  { name: 'Clean subtitle', note: 'Mixed case, a smaller line of text', style: { font: 'Arial', font_size: 48, font_weight: 'Bold', normal_color: 'FFFFFF', highlight_color: 'FFFFFF', vertical_position: 1710, horizontal_alignment: 'center', outline: 3, shadow: 1, all_caps: false, grouping: '4', highlight_mode: 'line' } },
  { name: 'Vivid line', note: 'A bright line higher in the frame', style: { font: 'Arial', font_size: 72, font_weight: 'Extra Bold', normal_color: 'FFFFFF', highlight_color: '7FFFD4', vertical_position: 1160, horizontal_alignment: 'center', outline: 6, shadow: 0, all_caps: true, grouping: '3', highlight_mode: 'line' } },
];
function Sample({ style, small = false }: { style: CaptionStyle; small?: boolean }) {
  const scale = small ? .11 : .22;
  const weight = { Regular: 400, Medium: 500, Bold: 700, 'Extra Bold': 800 }[style.font_weight] ?? 700;
  return <div className={`caption-sample ${small ? 'small' : ''}`} aria-label="Approximate caption style sample">
    <div className="sample-scene"><span>Your story</span></div>
    <div className="sample-words" style={{ bottom: `${100 - style.vertical_position / 1920 * 100}%`, left: `${style.horizontal_margin / 1080 * 100}%`, right: `${style.horizontal_margin / 1080 * 100}%`, textAlign: style.horizontal_alignment,
      fontFamily: style.font, fontSize: Math.max(8, style.font_size * scale), fontWeight: weight, textTransform: style.all_caps ? 'uppercase' : 'none', color: `#${style.normal_color}`,
      WebkitTextStroke: `${style.outline * scale}px #${style.outline_color}`, paintOrder: 'stroke fill', textShadow: `${style.shadow * scale}px ${style.shadow * scale}px #${style.shadow_color}` } as CSSProperties}>
      {['Bring','stories','alive'].map((word, i) => <span key={word} style={{ color: style.highlight_mode === 'line' || i === 1 ? `#${style.highlight_color}` : `#${style.normal_color}` }}>{word}{i < 2 ? ' ' : ''}</span>)}
    </div>
  </div>;
}

export function ExportEditor({ project, active, disabled, action, draftChanged, renderChanged, pause, navigate, captionTarget, videoTarget }: {
  captionTarget: HTMLElement | null; videoTarget: HTMLElement | null; project: ProjectSummary; active: boolean; disabled: boolean; action: (request: ExportRequest) => Promise<ExportResult>;
  draftChanged: (dirty: boolean) => void; renderChanged: (busy: boolean) => void; pause: () => void; navigate: (where: 'edit' | 'voice') => void;
}) {
  const [page, setPage] = useState<ExportPage>();
  const [style, setStyle] = useState<CaptionStyle>();
  const [resolution, setResolution] = useState<[number, number]>(project.resolution);
  const [imageVideo, setImageVideo] = useState<ImageVideoSettings>(defaultImageVideo);
  const [fps, setFps] = useState(project.fps);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<RenderJob>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const rendering = job?.state === 'rendering';
  useEffect(() => {
    const audioStarted = (event: Event) => { if (event.target instanceof HTMLAudioElement) video.current?.pause(); };
    document.addEventListener('play', audioStarted, true);
    return () => document.removeEventListener('play', audioStarted, true);
  }, []);
  function mark(next: boolean, notify = true) {
    dirtyRef.current = next; setDirty(next); draftChanged(next);
    if (notify) void window.manhwa?.exportAction(project.projectId, project.revision, { action: 'draft', dirty: next }).catch(reason => setError(String(reason)));
  }
  useEffect(() => {
    setJob(undefined); renderChanged(false); setError('');
  }, [project.projectId, project.revision]);
  useEffect(() => {
    if (!active) { video.current?.pause(); return; }
    let alive = true;
    action({ action: 'read' }).then(result => {
      if (!alive) return;
      if (!isExportPage(result)) throw new Error(result.kind === 'error' ? result.message : 'Export settings could not be read.');
      setPage(result);
      if (!dirtyRef.current) { setStyle(result.settings); setResolution(result.resolution); setFps(result.fps); setImageVideo(result.imageVideo ?? defaultImageVideo); }
    }).catch(reason => { if (alive) setError(String(reason).replace(/^Error: /, '')); });
    return () => { alive = false; };
  }, [project.projectId, project.revision, active, refresh]);
  useEffect(() => {
    if (!job || job.state !== 'rendering') return;
    let alive = true, timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const result = await action({ action: 'status', jobId: job!.jobId });
      if (!alive) return;
      if (isRenderJob(result)) { setJob(result); renderChanged(result.state === 'rendering'); }
      else { setError(result.kind === 'error' ? result.message : 'The render is no longer current.'); renderChanged(false); setJob(undefined); return; }
      if (result.state === 'rendering') timer = setTimeout(poll, 650);
    }
    timer = setTimeout(poll, 200);
    return () => { alive = false; clearTimeout(timer); };
  }, [job?.jobId, job?.state, project.revision]);
  useEffect(() => window.manhwa?.onRenderChanged(next => {
    if (!isRenderJob(next) || next.projectId !== project.projectId || next.revision !== project.revision) return;
    setJob(next); renderChanged(next.state === 'rendering');
  }), [project.projectId, project.revision]);
  useEffect(() => { if (rendering) pause(); }, [rendering, pause]);
  const request: ExportRequest | undefined = style ? { action: 'settings', settings: style, resolution, fps, imageVideo } : undefined;
  const valid = request && isExportRequest(request);
  useEffect(() => {
    if (!dirty) return;
    void window.manhwa?.exportAction(project.projectId, project.revision, { action: 'draft', dirty: true, pending: request && request.action === 'settings' && valid ? request : null }).catch(reason => setError(String(reason)));
  }, [dirty, style, resolution, fps, imageVideo]);

  function update(patch: Partial<CaptionStyle>) { if (style) { setStyle({ ...style, ...patch }); mark(true); } }
  function reset() { if (page) { setStyle(page.settings); setResolution(page.resolution); setFps(page.fps); setImageVideo(page.imageVideo ?? defaultImageVideo); mark(false); setError(''); } }
  async function perform(request: ExportRequest) {
    if (request.action === 'play-output') { video.current?.pause(); pause(); }
    setBusy(true); setError('');
    try {
      const result = await action(request);
      if (result.kind === 'error') setError(result.message);
      else if (result.kind === 'opened') { mark(false, false); setRefresh(v => v + 1); }
      else if (isRenderJob(result)) { setJob(result); renderChanged(result.state === 'rendering'); }
    } catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  }
  const blocked = busy || disabled || !!rendering;
  useAutoApply(request, project.revision, !!dirty && !!valid && !blocked, async () => { if (request) await perform(request); });
  const fields = (key: 'font_size' | 'vertical_position' | 'horizontal_margin' | 'outline' | 'shadow' | 'timing_offset', title: string, min: number, max: number, step = 1) => <label>{title}<input type="number" min={min} max={max} step={step} value={style?.[key] ?? 0} disabled={blocked}
    data-caption-field={key} onChange={event => update({ [key]: event.target.value === '' ? NaN : Number(event.target.value) })} /></label>;
  const select = (key: 'font_weight' | 'horizontal_alignment' | 'grouping' | 'highlight_mode', title: string, choices: string[]) => <label>{title}<select value={style?.[key]} disabled={blocked} data-caption-field={key} onChange={event => update({ [key]: event.target.value })}>{choices.map(v => <option key={v}>{v}</option>)}</select></label>;
  const color = (key: 'normal_color' | 'highlight_color' | 'outline_color' | 'shadow_color', title: string) => <label>{title}<div className="caption-color"><input aria-label={title} type="color" value={`#${style?.[key] ?? 'FFFFFF'}`} disabled={blocked} data-caption-field={key} onChange={event => update({ [key]: event.target.value.slice(1).toUpperCase() })} /><span>#{style?.[key]}</span></div></label>;
  const captionEditor = <section className="caption-editor" data-caption-editor data-caption-focus tabIndex={-1} aria-labelledby="captions-heading">
    <div className="section-heading"><h2 id="captions-heading">Captions</h2><span className="count">{dirty ? 'Syncing?' : 'Saved style'}</span></div>
    {error && <Notice tone="error" title="Settings need attention">{error}</Notice>}
    {!style ? <p role="status">Loading caption settings?</p> : <>
<article className="caption-section"><details className="caption-preset-options"><summary>Caption presets</summary>
        <div className="caption-presets">{presets.map(preset => <button type="button" key={preset.name} data-caption-preset={preset.name} aria-pressed={Object.entries(preset.style).every(([key,value]) => style[key as keyof CaptionStyle] === value)} disabled={blocked} onClick={() => update({ ...preset.style, outline_color: '000000', shadow_color: '000000', horizontal_margin: 50, timing_offset: 0 })}>
          <Sample style={{ ...style, ...preset.style }} small /><strong>{preset.name}</strong><span>{preset.note}</span></button>)}</div></details>
        <div className="caption-style-grid"><div className="caption-fields">
          <label>Font family<input value={style.font} maxLength={128} list="caption-fonts" disabled={blocked} data-caption-field="font" onChange={event => update({ font: event.target.value })} /><datalist id="caption-fonts"><option>Arial</option><option>Montserrat</option><option>Segoe UI</option><option>Verdana</option></datalist></label>
          {fields('font_size','Font size (reference pixels)',16,180)}{fields('vertical_position','Vertical baseline (0–1919)',0,1919)}
          {select('horizontal_alignment','Alignment',['left','center','right'])}{color('normal_color','Text color')}{color('highlight_color','Highlight color')}
          {select('highlight_mode','Highlight',['word','line'])}{select('grouping','Words per caption',['auto','2','3','4'])}
          <label className="audio-checkbox"><input type="checkbox" checked={style.all_caps} disabled={blocked} data-caption-field="all_caps" onChange={event => update({ all_caps: event.target.checked })} />Use uppercase</label>
          <details><summary>Advanced caption settings</summary><div className="caption-advanced">{select('font_weight','Font weight',['Regular','Medium','Bold','Extra Bold'])}{fields('horizontal_margin','Side margin (reference pixels)',0,540)}{fields('outline','Outline (reference pixels)',0,20)}{fields('shadow','Shadow (reference pixels)',0,20)}{color('outline_color','Outline color')}{color('shadow_color','Shadow color')}{fields('timing_offset','Timing offset (seconds)',-10,10,.05)}</div></details>
        </div><details className="caption-sample-column"><summary>Style sample</summary><Sample style={style} small /><p>Approximate style sample, using a 1080 × 1920 reference. Rendered preview verifies real caption timing, fonts, and motion.</p></details></div>
      </article>
      {!valid && <p role="alert">Check the caption values to sync changes.</p>}
    </>}
  </section>;
  const videoEditor = <article className="video-settings-editor" data-video-settings-editor><h3>Video settings</h3>
    {error && <Notice tone="error" title="Video settings need attention">{error}</Notice>}
    {!style ? <p role="status">Loading video settings…</p> : <>
        {imageVideo.mode === 'images' && <><Button variant="secondary" data-image-reference disabled={blocked} onClick={() => { setImageVideo({ ...imageVideo, turbulence: true, strength: 48, speed: .2 }); mark(true); }}>Use Alight reference preset</Button><div className="caption-video-fields">
          <label>Seconds per image<input data-image-duration type="number" min={.5} max={30} step={.5} disabled={blocked} value={imageVideo.duration} onChange={e => { setImageVideo({ ...imageVideo, duration: e.target.valueAsNumber }); mark(true); }} /></label>
          <label className="audio-checkbox"><input data-image-turbulence type="checkbox" disabled={blocked} checked={imageVideo.turbulence} onChange={e => { setImageVideo({ ...imageVideo, turbulence: e.target.checked }); mark(true); }} />Turbulent overlay</label>
          <label>Wave strength<input type="number" min={0} max={100} disabled={blocked} value={imageVideo.strength} onChange={e => { setImageVideo({ ...imageVideo, strength: e.target.valueAsNumber }); mark(true); }} /></label>
          <label>Wave speed<input type="number" min={.1} max={3} step={.1} disabled={blocked} value={imageVideo.speed} onChange={e => { setImageVideo({ ...imageVideo, speed: e.target.valueAsNumber }); mark(true); }} /></label>
        </div></>}
<div className="caption-video-fields"><label>Video size<select data-video-resolution disabled={blocked} value={resolution.join('x')} onChange={event => { setResolution(event.target.value.split('x').map(Number) as [number,number]); mark(true); }}>
        {[[1080,1920],[1080,1350],[1080,1080],[720,1280],[480,854], ...(![[1080,1920],[1080,1350],[1080,1080],[720,1280],[480,854]].some(r => r.join() === resolution.join()) ? [resolution] : [])].map(r => <option key={r.join()} value={r.join('x')}>{r[0]} × {r[1]}{r[0] === r[1] ? ' (1:1)' : r[0] * 5 === r[1] * 4 ? ' (4:5)' : r[0] * 16 === r[1] * 9 ? ' (9:16)' : ''}</option>)}</select></label>
        <label>Frame rate<select data-video-fps disabled={blocked} value={fps} onChange={event => { setFps(Number(event.target.value)); mark(true); }}>{Array.from(new Set([24,30,60,fps])).map(v => <option key={v} value={v}>{v} fps</option>)}</select></label></div>
        {dirty && <p className="warning-text" role="status">Changes sync automatically.</p>}{!valid && <p role="alert">Check the caption values and video settings to sync changes.</p>}
      {dirty && <button type="button" className="quiet" disabled={busy || !!rendering} onClick={reset}>Reset pending changes</button>}
      </>}
      </article>;
  return <>{videoTarget && createPortal(videoEditor, videoTarget)}{imageVideo.mode !== 'images' && captionTarget && createPortal(captionEditor, captionTarget)}<section className="export-editor" data-export-editor aria-labelledby="export-heading">
    <div className="section-heading"><div><p className="eyebrow">Bring the story together</p><h2 id="export-heading">Export video</h2><p>{imageVideo.mode === 'images' ? 'Render a preview, then export your video.' : 'Check a rendered preview, then save the final video. Caption styling is in the Inspector.'}</p></div></div>
    {error && <Notice tone="error" title="Export action could not finish" action={<Button variant="secondary" disabled={busy} onClick={() => { setError(''); setRefresh(v => v + 1); }}>Retry checking</Button>}>{error}</Notice>}
    {!style ? <p role="status">Loading caption and export settings…</p> : <>

    </>}
    {page && <article className="export-section" data-export-preflight><h3>Ready to render?</h3><p>Saved output: {page.resolution.join(' × ')} · {page.fps} fps · {page.duration.toFixed(2)} s. Rendering uses applied project state; Save keeps your edits for later.</p>
      {page.exportIssues.length ? <div className="preflight-issues" role="status"><strong>Final export needs attention</strong><ul>{page.exportIssues.map(issue => <li key={issue}>{issue}</li>)}</ul><div className="panel-tool-actions">{imageVideo.mode !== 'images' && <Button variant="secondary" onClick={() => navigate('voice')}>Review script & voice</Button>}<Button variant="secondary" onClick={() => navigate('edit')}>Review panels</Button></div></div> : <p className="success-text" data-export-ready>Final export checks pass.</p>}
      {!!page.previewIssues.length && <div><strong>Preview needs attention</strong><ul>{page.previewIssues.map(issue => <li key={issue}>{issue}</li>)}</ul></div>}
      <details><summary>Preview and font notes</summary><ul>{page.warnings.map(note => <li key={note}>{note}</li>)}</ul><p>MP4/H.264 video and AAC audio · Render up to 500 panels and one hour · Output under 2 GiB.</p></details>
      <div className="panel-tool-actions"><Button data-render-preview variant="secondary" disabled={blocked || dirty || !!page.previewIssues.length} onClick={() => { pause(); void perform({ action: 'preview' }); }}>Render preview</Button><Button data-render-export disabled={blocked || dirty || !!page.exportIssues.length} onClick={() => { pause(); void perform({ action: 'export' }); }}>Export MP4…</Button></div>
    </article>}
    {job && <article className="export-section" data-render-job data-render-state={job.state} data-render-id={job.jobId} data-render-mode={job.mode}>
      {job.mode === 'export' ? <><h3>{job.state === 'ready' ? 'MP4 export complete' : job.state === 'rendering' ? 'MP4 export in progress' : 'MP4 export stopped'}</h3><p role="status">{job.message}</p>
        <p>Progress and the finished video are in the export window.</p><Button data-show-export-window variant="secondary" onClick={() => {
          void window.manhwa?.showExportWindow(project.projectId, project.revision, job.jobId).catch(reason => setError(String(reason)));
        }}>View export</Button></> : <>
      <h3>{job.mode === 'preview' ? 'Rendered preview' : 'Final video'}</h3><p role="status">{job.message}</p>
      {rendering && <><p>{job.stage === 'panels' ? `${job.completed} of ${job.total} panels rendered` : 'Finishing the video and audio'} · {job.elapsed.toFixed(1)} s elapsed</p><progress max={job.total} value={job.stage === 'panels' ? job.completed : undefined} aria-label="Rendering progress" />
        <p>The project stays unchanged during rendering. Cancel to return to editing.</p><Button data-render-cancel variant="secondary" disabled={busy} onClick={() => { void perform({ action: 'cancel', jobId: job.jobId }); }}>Cancel rendering</Button></>}
      {job.state === 'ready' && job.mediaUrl && <><video ref={video} data-rendered-video controls preload="metadata" src={job.mediaUrl} onPlay={pause} onError={() => setError('The completed video could not be played. Check its output file, or render it again.')} aria-label={job.mode === 'preview' ? 'Rendered preview video' : 'Exported video'} />
        <p>{job.outputName} · {job.duration.toFixed(2)} s · Completed in {job.elapsed.toFixed(1)} s</p><div className="panel-tool-actions"><Button data-play-output variant="secondary" disabled={busy || disabled} onClick={() => { void perform({ action: 'play-output', jobId: job.jobId }); }}>Play in video app</Button><Button data-open-output-folder variant="secondary" disabled={busy || disabled} onClick={() => { void perform({ action: 'open-folder', jobId: job.jobId }); }}>Open output folder</Button></div></>}
      {(job.state === 'error' || job.state === 'cancelled') && <p>Previous output and source files are preserved. Check the issue above, then start another render.</p>}
      </>}
    </article>}
  </section></>;
}
