import { useCallback, useEffect, useRef, useState } from 'react';
import { isPlaybackResult, isAudioResult, type PlaybackSource } from '../../desktop/contracts';
import { panelAtTime } from '../../desktop/playback-timing';
import { previewPanelAtTime } from '../../desktop/preview-timing';
import type { PanelTiming } from '../../desktop/contracts';
import { Button, isTyping } from './ui';

const time = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;

export function usePlayback(projectId: string, revision: number, connected: boolean, select: (index: number) => void, keyboardActive = true, previewTimings?: PanelTiming[], previewDuration = 0, imagesOnly = false, loop = false) {
  const audio = useRef<HTMLAudioElement>(null);
  const [source, setSource] = useState<PlaybackSource>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [position, setPosition] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const duration = Math.max(audioDuration, previewDuration);
  const tail = useRef<{ seconds: number; started?: number } | undefined>(undefined);
  const [playing, setPlaying] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const selectRef = useRef(select);
  const passageEnd = useRef<number | undefined>(undefined);
  const requestGeneration = useRef(0);
  const queuedSeek = useRef<{ revision: number; seconds: number } | undefined>(undefined);
  const lastProject = useRef(projectId);
  const positionRef = useRef(position);
  positionRef.current = position;
  selectRef.current = select;

  useEffect(() => {
    let active = true;
    const generation = ++requestGeneration.current;
    if (lastProject.current === projectId && queuedSeek.current?.revision !== revision)
      queuedSeek.current = { revision, seconds: positionRef.current };
    lastProject.current = projectId;
    setError(''); setSource(undefined); setLoaded(false); setPosition(0); setPlaying(false);
    tail.current = undefined; setAudioDuration(0);
    passageEnd.current = undefined;
    if (imagesOnly || !connected) return () => { active = false; };
    window.manhwa?.preparePlayback(projectId).then(value => {
      if (!active || generation !== requestGeneration.current) return;
      if (!isPlaybackResult(value)) throw new Error('Playback data could not be read. Reload and retry.');
      if (value.kind === 'error') { setError(value.message); return; }
      if (value.source.projectId !== projectId || value.source.revision !== revision) throw new Error('Playback data did not match this project version. Reload and retry.');
      setSource(value.source); setAudioDuration(value.source.duration);
    }).catch(reason => { if (active && generation === requestGeneration.current) setError(String(reason).replace(/^Error: /, '')); });
    return () => { active = false; audio.current?.pause(); };
  }, [projectId, revision, attempt, imagesOnly, connected]);

  const readClock = useCallback(() => {
    const element = audio.current;
    if (!element || !source) return;
    if (passageEnd.current !== undefined && element.currentTime >= passageEnd.current) {
      const end = passageEnd.current; passageEnd.current = undefined; element.pause(); element.currentTime = end;
    }
    const seconds = tail.current ? Math.min(duration, tail.current.seconds + (tail.current.started === undefined ? 0 : (performance.now() - tail.current.started) / 1000)) : element.currentTime;
    if (tail.current && seconds >= duration) { tail.current = loop ? undefined : { seconds: duration }; if (loop) { element.currentTime = 0; void element.play().catch(reason => setError(String(reason))); } else setPlaying(false); }
    setPosition(seconds);
    const index = previewTimings ? previewPanelAtTime(previewTimings, seconds) : panelAtTime(source.timings, seconds);
    if (index !== null) selectRef.current(index);
  }, [source, previewTimings, duration, loop]);

  useEffect(() => {
    if (!connected) {
      if (tail.current?.started !== undefined) tail.current = { seconds: Math.min(duration, tail.current.seconds + (performance.now() - tail.current.started) / 1000) };
      audio.current?.pause(); setPlaying(false);
    }
  }, [connected]);
  useEffect(() => {
    if (!playing) return;
    let frame: number;
    const tick = () => { readClock(); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, readClock]);

  const seek = useCallback((seconds: number) => {
    const element = audio.current;
    if (!element || !loaded || !Number.isFinite(seconds)) return;
    passageEnd.current = undefined;
    const target = Math.min(Math.max(0, seconds), duration);
    const wasTail = !!tail.current;
    tail.current = target >= audioDuration && duration > audioDuration ? { seconds: target, started: playing ? performance.now() : undefined } : undefined;
    element.currentTime = Math.min(target, audioDuration);
    if (tail.current) element.pause();
    else if (wasTail && playing) void element.play().catch(reason => setError(String(reason)));
    readClock();
  }, [duration, audioDuration, playing, loaded, readClock]);
  const seekPanel = useCallback((index: number) => {
    const timing = (previewTimings ?? source?.timings)?.[index];
    if (timing && timing[2] > timing[1]) {
      if (loaded) seek(timing[1]); else queuedSeek.current = { revision, seconds: timing[1] };
    }
  }, [source, previewTimings, seek, loaded, revision]);

  const toggle = useCallback(async () => {
    const element = audio.current;
    if (!element || !loaded || !connected) return;
    passageEnd.current = undefined;
    if (tail.current) {
      if (tail.current.started !== undefined) {
        tail.current = { seconds: Math.min(duration, tail.current.seconds + (performance.now() - tail.current.started) / 1000) }; setPlaying(false); readClock(); return;
      }
      if (tail.current.seconds < duration) { tail.current.started = performance.now(); setPlaying(true); return; }
      tail.current = undefined; element.currentTime = 0;
    }
    if (!element.paused) element.pause();
    else {
      if (element.ended) element.currentTime = 0;
      try { await element.play(); }
      catch (reason) { setError(`Playback could not start. ${String(reason)}`); }
    }
  }, [loaded, connected, duration, readClock]);
  const playPassage = useCallback(async (start: number, end: number) => {
    const element = audio.current;
    if (!element || !loaded || !connected || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return;
    seek(start); passageEnd.current = Math.min(end, duration);
    try { await element.play(); }
    catch (reason) { passageEnd.current = undefined; setError(`Playback could not start. ${String(reason)}`); }
  }, [loaded, connected, duration, seek]);
  const pause = useCallback(() => {
    passageEnd.current = undefined;
    if (tail.current?.started !== undefined) tail.current = { seconds: Math.min(duration, tail.current.seconds + (performance.now() - tail.current.started) / 1000) };
    audio.current?.pause(); setPlaying(false); readClock();
  }, [duration, readClock]);
  const queueSeek = useCallback((seconds: number, targetRevision: number) => {
    if (!Number.isFinite(seconds) || seconds < 0) return;
    if (targetRevision === revision && loaded) seek(seconds);
    else queuedSeek.current = { revision: targetRevision, seconds };
  }, [revision, loaded, seek]);
  const cancelPreparation = async () => {
    requestGeneration.current += 1; pause(); setSource(undefined); setLoaded(false);
    setError('Audio preparation cancelled. Retry project audio when ready.');
    try {
      const result = await window.manhwa?.audioAction(projectId, revision, { action: 'cancel-preview' });
      if (!isAudioResult(result) || result.kind === 'error') setError(result?.kind === 'error' ? result.message : 'Cancellation could not be confirmed. Retry project audio.');
    } catch (reason) { setError(String(reason)); }
  };

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!keyboardActive || event.defaultPrevented || event.key !== ' ' || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !loaded || !connected
          || document.querySelector('dialog[open]') || isTyping(event.target)) return;
      if (event.target instanceof Element && event.target.closest('button,a,summary,video,audio,[role="separator"],[role="button"],[role="slider"]')) return;
      event.preventDefault(); void toggle();
    };
    document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key);
  }, [toggle, loaded, connected, keyboardActive]);

  const controls = <section className="playback-bar" aria-label="Narration playback" data-playback-state={error ? 'error' : loaded ? 'ready' : 'preparing'}>
    <audio ref={audio} data-narration-audio src={source?.mediaUrl} preload="metadata"
      onLoadedMetadata={() => { const value = audio.current!.duration; if (source?.revision === revision && audio.current!.currentSrc === source.mediaUrl && Number.isFinite(value) && value > 0) {
        setAudioDuration(value); setLoaded(true);
        if (queuedSeek.current?.revision === revision) { audio.current!.currentTime = Math.min(value, queuedSeek.current.seconds); queuedSeek.current = undefined; readClock(); }
      } }}
      onPlay={() => setPlaying(true)} onPause={() => { setPlaying(tail.current?.started !== undefined); readClock(); }}
      onEnded={() => {
        if (!tail.current && duration > audioDuration + .001) { tail.current = { seconds: audioDuration, started: performance.now() }; setPlaying(true); }
        else if (loop) { tail.current = undefined; audio.current!.currentTime = 0; void audio.current!.play().catch(reason => setError(String(reason))); } else setPlaying(tail.current?.started !== undefined);
        readClock();
      }} onTimeUpdate={readClock} onSeeked={readClock}
      onError={() => { if (source) { setLoaded(false); setError('The prepared narration could not be played. Reload the project and retry.'); } }} />
    <div className="playback-heading"><strong>Project audio</strong><span>{source ? `${source.speed}× speed · ${source.pitch > 0 ? '+' : ''}${source.pitch} semitones · ${source.cutCount} saved cut${source.cutCount === 1 ? '' : 's'}` : 'Processed audio preview'}</span></div>
    {error ? <div className="playback-error" role="alert"><p data-playback-error>{error}</p><Button variant="secondary" disabled={!connected} onClick={() => setAttempt(value => value + 1)}>Retry narration</Button></div> :
      <div className="playback-controls"><Button data-playback-toggle onClick={toggle} disabled={!loaded || !connected} aria-label={playing ? 'Pause narration' : 'Play narration'} aria-keyshortcuts="Space">{playing ? 'Pause' : 'Play'}</Button>
        <label className="seek-control"><span className="sr-only">Narration position</span><input data-playback-seek type="range" min={0} max={duration || 1} step={.01} value={position} disabled={!loaded || !connected}
          aria-valuetext={`${time(position)} of ${time(duration)}`} onChange={event => seek(Number(event.target.value))} /></label>
        <output data-playback-time>{loaded ? `${time(position)} / ${time(duration)}` : 'Preparing project audio…'}</output>
        {!loaded && <Button variant="secondary" data-cancel-preview disabled={!connected} onClick={cancelPreparation}>Cancel preparation</Button>}</div>}
    <p className="playback-note">Panel selection follows saved timings. Select a timed panel to jump to its narration.</p>
  </section>;
  return { controls, seekPanel, playPassage, ready: loaded && connected && source?.revision === revision, source, position, duration, playing, seek, pause, toggle, queueSeek };
}
