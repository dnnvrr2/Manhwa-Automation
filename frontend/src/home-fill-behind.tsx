import { useEffect, useRef, useState } from 'react';
import { isRenderJob, type RenderJob } from '../../desktop/contracts';
import { Button, Notice } from './ui';

export function HomeFillBehind({ connected, disabled, busyChanged }: { connected: boolean; disabled: boolean; busyChanged: (busy: boolean) => void }) {
  const [job, setJob] = useState<RenderJob>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const rendering = job?.state === 'rendering';
  useEffect(() => { busyChanged(busy || !!rendering); return () => busyChanged(false); }, [busy, rendering]);
  useEffect(() => {
    if (!rendering || !connected) return;
    let alive = true;
    const timer = setTimeout(() => {
      window.manhwa!.convertVideo('status').then(result => {
        if (!alive) return;
        if (!isRenderJob(result)) throw new Error(result.kind === 'error' ? result.message : 'The conversion is no longer available.');
        setJob(result);
      }).catch(reason => { if (alive) { setError(String(reason)); setJob(current => current ? { ...current, state: 'error' } : current); } });
    }, 650);
    return () => { alive = false; clearTimeout(timer); };
  }, [job, connected]);
  useEffect(() => {
    if (!connected && rendering) { setError('The engine disconnected. Reconnect and choose the video again.'); setJob(current => current ? { ...current, state: 'error' } : current); }
  }, [connected, rendering]);
  async function action(command: 'start' | 'cancel' | 'open-folder' | 'play-output') {
    setBusy(true); setError(''); video.current?.pause();
    try {
      const result = await window.manhwa!.convertVideo(command);
      if (result.kind === 'error') setError(result.message);
      else if (isRenderJob(result)) setJob(result);
    } catch (reason) { setError(String(reason).replace(/^Error: /, '')); }
    finally { setBusy(false); }
  }
  return <section className="home-fill-behind" data-home-fill-behind aria-labelledby="home-fill-title">
    <h2 id="home-fill-title">Make a 9:16 video</h2>
    <p>Choose an existing 4:5 MP4. Keep the full video centered over a blurred fill behind background, with its audio. Save a separate 9:16 copy.</p>
    <Button data-home-fill-start variant="secondary" disabled={!connected || disabled || busy || rendering} onClick={() => { void action('start'); }}>Choose 4:5 video...</Button>
    {error && <Notice tone="error" title="Conversion could not finish">{error}</Notice>}
    {job && <div data-home-fill-state={job.state}>
      <p role="status">{job.state === 'ready' ? `Saved ${job.outputName} (${job.resolution?.join(' x ')})` : job.message}</p>
      {rendering && <><progress aria-label="Converting video" /><p>{job.elapsed.toFixed(0)} seconds elapsed</p><Button variant="secondary" disabled={busy} onClick={() => { void action('cancel'); }}>Cancel conversion</Button></>}
      {job.state === 'ready' && <><div className="story-actions"><Button disabled={busy} onClick={() => { void action('open-folder'); }}>Open output folder</Button><Button variant="secondary" disabled={busy} onClick={() => { void action('play-output'); }}>Play in video app</Button></div>
        {job.mediaUrl && <video ref={video} controls preload="metadata" src={job.mediaUrl} aria-label="Converted 9:16 video" />}</>}
    </div>}
  </section>;
}
