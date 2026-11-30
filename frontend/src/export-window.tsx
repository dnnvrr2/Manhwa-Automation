import { useEffect, useRef, useState } from 'react';
import { isRenderJob, type ExportWindowAPI, type ExportWindowState } from '../../desktop/contracts';
import { Button, Notice } from './ui';

function time(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function ExportWindowView() {
  const [snapshot, setSnapshot] = useState<ExportWindowState>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const api = window.manhwaExport;
    if (!api) { setError('The export window could not connect. Reopen it from Export.'); return; }
    let alive = true, receivedUpdate = false;
    const unsubscribe = api.onChanged(state => { receivedUpdate = true; if (alive) setSnapshot(state); });
    const stop = api.onPause(() => video.current?.pause());
    void api.getState().then(state => { if (alive && !receivedUpdate) setSnapshot(state); }).catch(reason => { if (alive) setError(String(reason)); });
    return () => { alive = false; unsubscribe(); stop(); };
  }, []);

  async function action(command: Parameters<ExportWindowAPI['action']>[0]) {
    setBusy(true); setError('');
    if (command === 'play-output' || command === 'close' || command === 'fill-behind') video.current?.pause();
    try {
      const result = await window.manhwaExport!.action(command);
      if (result?.kind === 'error') setError(result.message);
      else if (isRenderJob(result)) setSnapshot(current => current ? { ...current, job: result } : current);
    } catch (reason) { setError(String(reason).replace(/^Error: /, '')); }
    finally { setBusy(false); }
  }

  const job = snapshot?.job;
  const rendering = job?.state === 'rendering';
  const ready = job?.state === 'ready';
  const percent = job ? job.stage === 'panels' ? Math.floor(job.completed / Math.max(1, job.total) * 90) : ready ? 100 : 95 : 0;
  return <main className={`export-window ${ready ? 'is-ready' : ''}`} data-export-window data-export-state={job?.state ?? 'loading'}>
    <header className="export-window-header"><div><p className="eyebrow">Manhwa Studio / MP4 export</p>
      <h1>{ready ? 'Your video is ready' : rendering ? 'Exporting your video' : job?.state === 'cancelled' ? 'Export cancelled' : job?.state === 'error' ? 'Export needs attention' : 'Preparing export'}</h1>
      <p>{snapshot?.projectName ?? 'Loading export details…'}</p></div>
      <span className={`export-state-badge ${ready ? 'complete' : ''}`}>{ready ? 'Complete' : rendering ? 'In progress' : job?.state === 'cancelled' ? 'Cancelled' : job?.state === 'error' ? 'Stopped' : 'Preparing'}</span>
    </header>
    {error && <Notice tone="error" title="Export action could not finish">{error}</Notice>}
    {snapshot && job && <>
      {rendering && <section className="export-progress-card" aria-labelledby="export-progress-heading">
        <div className="export-progress-heading"><h2 id="export-progress-heading">{job.stage === 'panels' ? 'Rendering panels' : job.stage === 'joining' ? 'Joining scenes' : 'Encoding MP4'}</h2><span>{job.stage === 'panels' ? `${percent}%` : 'Finishing…'}</span></div>
        <progress data-export-progress max={100} value={job.stage === 'panels' ? percent : undefined} aria-label="MP4 export progress" />
        <p role="status">{job.message}</p><div className="export-progress-meta"><span>{job.completed} of {job.total} panels</span><span>{time(job.elapsed)} elapsed</span></div>
        <div className="panel-tool-actions"><Button data-export-window-cancel variant="secondary" disabled={busy} onClick={() => { void action('cancel'); }}>Cancel export</Button></div>
        <p className="export-background-note">You can close this window while the export continues. Reopen it from Export to check progress.</p>
      </section>}
      {(job.state === 'error' || job.state === 'cancelled') && <Notice tone={job.state === 'error' ? 'error' : 'info'} title={job.state === 'error' ? 'The video could not be exported' : 'Export stopped'}>{job.message} Return to Export to try again.</Notice>}
      <div className={ready ? 'export-result-layout' : 'export-pending-details'}>
        <section className="export-video-details" data-export-video-details aria-labelledby="video-details-heading">
          <h2 id="video-details-heading">Video details</h2><p className="export-filename">{job.outputName || 'MP4 video'}</p>
          <dl><div><dt>Duration</dt><dd>{time(job.duration)} <span>({job.duration.toFixed(2)} s)</span></dd></div>
            <div><dt>Resolution</dt><dd>{snapshot.resolution[0]} × {snapshot.resolution[1]}</dd></div>
            <div><dt>Frame rate</dt><dd>{snapshot.fps} fps</dd></div><div><dt>Format</dt><dd>MP4 · H.264 / AAC</dd></div>
            <div><dt>Panels</dt><dd>{snapshot.panelCount}</dd></div>
            {ready && <div><dt>Export time</dt><dd>{time(job.elapsed)}</dd></div>}
          </dl>
          {ready && snapshot.resolution[0] * 5 === snapshot.resolution[1] * 4 && <div className="export-fill-behind">
            <h3>Make a 9:16 version</h3><p>Keep the full 4:5 video centered. An enlarged, blurred copy fills the background. Save as a separate MP4.</p>
            <Button data-export-fill-behind disabled={busy} onClick={() => { void action('fill-behind'); }}>Make 9:16 - Fill behind...</Button>
          </div>}
          {ready && <><p role="status">{job.message}</p>
            <div className="export-output-actions"><Button data-export-window-folder disabled={busy} onClick={() => { void action('open-folder'); }}><span>Open output folder</span></Button>
              <Button data-export-window-play variant="secondary" disabled={busy} onClick={() => { void action('play-output'); }}><span>Play in video app</span></Button></div></>}
        </section>
        {ready && <section className="export-player" data-export-player aria-label="Exported video player">
          {job.mediaUrl ? <video ref={video} data-export-window-video controls preload="metadata" src={job.mediaUrl} aria-label="Exported video"
            onPlay={() => { void window.manhwaExport?.action('playing').catch(reason => setError(String(reason))); }}
            onError={() => setError('The video could not be played here. Use Play in video app or open the output folder.')} /> : <p>The saved video is available in the output folder.</p>}
        </section>}
      </div>
    </>}
    <div className="export-window-footer"><Button variant="quiet" onClick={() => { void action('close'); }}>{rendering ? 'Close window' : 'Back to editor'}</Button></div>
  </main>;
}
