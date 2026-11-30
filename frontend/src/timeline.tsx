import { useEffect, useMemo, useRef, useState, type MouseEvent, type WheelEvent, type ReactNode } from 'react';
import { musicClipWindow, musicAtTime, type TimelineMusic } from '../../desktop/music-timing';
import { Icon } from './icons';
import type { PanelInfo, PanelTiming } from '../../desktop/contracts';

const peakCache = new Map<string, number[]>();
const formatTime = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`;

export function Timeline({ projectAudio, onProjectAudio, projectAudioDuration = 0, externalClock = false, projectId, panels, timings, ensure, selected, musicUrl, musicDuration, musicSourceStart = 0, musicPlacementStart = 0, musicTrack, musicSelected = false, musicBusy = false, onAddMusic, onMusicSettings, playhead, playing, loop, onSelect, onSeek, onPlay, onLoop, onMarker, onMove }: {
  projectId: string; projectAudio?: ReactNode; onProjectAudio?: () => void; projectAudioDuration?: number; externalClock?: boolean;
  musicTrack?: TimelineMusic; musicSelected?: boolean; musicBusy?: boolean;
  onAddMusic: () => void; onMusicSettings: () => void;
  panels: Map<number, PanelInfo>; selected: number; musicUrl?: string; musicDuration: number; musicSourceStart?: number; musicPlacementStart?: number; playhead: number; playing: boolean; loop: boolean;
  timings: PanelTiming[]; ensure: (start: number, end: number) => void;
  onSelect: (index: number) => void; onSeek: (seconds: number) => void; onPlay: (value: boolean) => void; onLoop: (value: boolean) => void;
  onMarker: (index: number, time: number | null) => void; onMove: (indices: number[], to: number) => void;
}) {
  const scroll = useRef<HTMLDivElement>(null), audio = useRef<HTMLAudioElement>(null), drag = useRef<number | undefined>(undefined);
  const [zoom, setZoom] = useState(42), [scrollLeft, setScrollLeft] = useState(0), [viewportWidth, setViewportWidth] = useState(700), [peaks, setPeaks] = useState<number[]>([]);
  const [dragMarker, setDragMarker] = useState<{ index: number; time: number }>();
  const playbackState = useRef({ playhead, duration: 1, loop, musicSourceStart, musicPlacementStart, onSeek, onPlay });
  const chapterDuration = timings.at(-1)?.[2] ?? 0;
  const clip = musicTrack ? musicClipWindow(musicTrack, chapterDuration) : undefined;
  const musicEnd = clip?.end ?? musicPlacementStart + Math.max(0, musicDuration - musicSourceStart);
  const duration = Math.max(1, chapterDuration, projectAudioDuration, musicEnd);
  const clipWidth = Math.max(1, ((clip?.end ?? 0) - (clip?.start ?? 0)) * zoom);
  const musicFile = musicTrack?.music.split(/[\\/]/).at(-1) || 'Music';
  const musicName = /^[a-f0-9]{64}\./i.test(musicFile) ? 'Music track' : musicFile;
  playbackState.current = { playhead, duration, loop, musicSourceStart, musicPlacementStart, onSeek, onPlay };
  const width = Math.max(viewportWidth, duration * zoom);
  const targetTime = scrollLeft / zoom;
  let low = 0, high = timings.length;
  while (low < high) { const middle = (low + high) >>> 1; if (timings[middle][2] < targetTime) low = middle + 1; else high = middle; }
  const firstVisible = Math.max(0, low - 3);
  const lastVisible = Math.min(timings.length, firstVisible + 240);
  const visible = timings.slice(firstVisible, lastVisible).flatMap(([index, start, end]) => { const panel = panels.get(index); return panel ? [{ ...panel, startTime: start, endTime: end }] : []; });
  const ordered = visible;

  useEffect(() => {
    try { const saved = Number(localStorage.getItem(`manhwa-timeline-zoom:${projectId}`)); if (Number.isFinite(saved) && saved >= 12 && saved <= 180) setZoom(saved); }
    catch { /* Use the default zoom when local storage is unavailable. */ }
  }, [projectId]);
  useEffect(() => { try { localStorage.setItem(`manhwa-timeline-zoom:${projectId}`, String(zoom)); } catch { /* Keep the current zoom for this session. */ } }, [projectId, zoom]);

  useEffect(() => {
    const element = scroll.current!;
    const observer = new ResizeObserver(entries => setViewportWidth(entries[0].contentRect.width));
    observer.observe(element); return () => observer.disconnect();
  }, []);
  useEffect(() => { if (lastVisible > firstVisible) ensure(firstVisible, lastVisible); }, [firstVisible, lastVisible, ensure]);
  useEffect(() => {
    let alive = true;
    if (!musicUrl) { setPeaks([]); return; }
    const cached = peakCache.get(musicUrl); if (cached) { setPeaks(cached); return; }
    try { const saved = JSON.parse(localStorage.getItem(`manhwa-wave:${musicUrl}`) || 'null'); if (Array.isArray(saved) && saved.length <= 2000 && saved.every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1)) { peakCache.set(musicUrl, saved); setPeaks(saved); return; } } catch { /* Ignore a stale or unavailable waveform cache. */ }
    void (async () => {
      try {
        const response = await fetch(musicUrl); const buffer = await response.arrayBuffer();
        const context = new AudioContext();
        try {
          const decoded = await context.decodeAudioData(buffer), channel = decoded.getChannelData(0), buckets = 1600, step = Math.max(1, Math.floor(channel.length / buckets)), result: number[] = [];
          for (let i = 0; i < buckets; i++) { let max = 0; for (let j = i * step; j < Math.min(channel.length, (i + 1) * step); j += 4) max = Math.max(max, Math.abs(channel[j])); result.push(max); }
          peakCache.set(musicUrl, result); try { localStorage.setItem(`manhwa-wave:${musicUrl}`, JSON.stringify(result)); } catch { /* Keep the in-memory cache. */ } if (alive) setPeaks(result);
        } finally { await context.close(); }
      } catch { if (alive) setPeaks([]); }
    })();
    return () => { alive = false; };
  }, [musicUrl]);
  useEffect(() => {
    const element = audio.current; if (!element || !musicUrl || projectAudio) return;
    const sample = musicTrack ? musicAtTime(musicTrack, chapterDuration, playhead) : null;
    if (!sample) { if (!element.paused) element.pause(); return; }
    element.volume = Math.min(1, Math.max(0, sample.volume));
    if (Math.abs(element.currentTime - sample.sourceTime) > .12) element.currentTime = sample.sourceTime;
    if (playing && element.paused) void element.play().catch(() => onPlay(false));
    if (!playing && !element.paused) element.pause();
  }, [musicUrl, musicTrack, chapterDuration, playhead, playing]);
  useEffect(() => {
    if (!playing || externalClock) return;
    let frame = 0, last = performance.now();
    const tick = (now: number) => { if (now - last >= 33) { const state = playbackState.current, next = state.playhead + (now - last) / 1000; if (next >= state.duration) { state.onSeek(state.loop ? 0 : state.duration); if (!state.loop) state.onPlay(false); } else state.onSeek(next); last = now; } frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick); return () => cancelAnimationFrame(frame);
  }, [playing, externalClock]);
  function placeMarker(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect(), time = Math.max(0, Math.min(musicEnd || duration, (event.clientX - rect.left) / zoom));
    const panel = ordered.find(item => item.index === selected); onMarker(selected, time);
    if (panel) onSeek(time);
  }
  function keyZoom(event: WheelEvent) { if (event.ctrlKey) { event.preventDefault(); setZoom(value => Math.max(12, Math.min(180, value * (event.deltaY < 0 ? 1.12 : .89)))); } }
  const waveform = useMemo(() => {
    if (!peaks.length || !musicTrack || !clip || clip.end <= clip.start) return '';
    const buckets = Math.min(1600, Math.max(2, Math.ceil(clipWidth / 2)));
    const samples = Array.from({ length: buckets }, (_, i) => {
      const seconds = clip.start + i / buckets * (clip.end - clip.start);
      const excerpt = clip.excerpt;
      const source = musicTrack.musicSourceStart + (musicTrack.musicLoop && excerpt ? (seconds - clip.start) % excerpt : seconds - clip.start);
      return peaks[Math.min(peaks.length - 1, Math.floor(source / musicTrack.musicSourceDuration * peaks.length))] ?? 0;
    });
    return samples.map((peak, i) => `M${i / (buckets - 1) * 1000},${18 - peak * 16}v${peak * 32}`).join(' ');
  }, [peaks, musicTrack, clip?.start, clip?.end, clip?.excerpt, clipWidth]);
  return <section className="timeline-panel" aria-label="Timeline preview" data-timeline>
    <div className="timeline-heading"><strong>Timeline</strong><button type="button" onClick={() => onPlay(!playing)} title={playing ? 'Pause preview' : 'Play preview'} aria-label={playing ? 'Pause preview' : 'Play preview'}>{<Icon name={playing ? 'pause' : 'play'} />}</button><button type="button" aria-pressed={loop} aria-label="Loop preview" title="Loop preview" onClick={() => onLoop(!loop)}><Icon name="reverse" /></button>
      <output>{formatTime(playhead)} / {formatTime(duration)}</output><input className="timeline-position" aria-label="Preview position" type="range" min={0} max={duration} step={.01} value={playhead} onChange={event => onSeek(Number(event.target.value))} /><label>Zoom <input type="range" min="12" max="180" value={zoom} onChange={event => setZoom(Number(event.target.value))} /></label></div>
    <div className="timeline-scroll" ref={scroll} onScroll={event => setScrollLeft(event.currentTarget.scrollLeft)} onWheel={keyZoom}>
      <div className="timeline-canvas" style={{ width }}>
        <svg onClick={event => onSeek(Math.max(0, Math.min(duration, (event.clientX - event.currentTarget.getBoundingClientRect().left) / zoom)))} className="timeline-ruler" width={width} height={22}>{Array.from({ length: Math.ceil(duration / Math.max(1, Math.round(80 / zoom))) + 1 }, (_, i) => i * Math.max(1, Math.round(80 / zoom))).map(time => <g key={time}><line x1={time * zoom} x2={time * zoom} y1="13" y2="22"/><text x={time * zoom + 3} y="11">{formatTime(time)}</text></g>)}</svg>
        <div className="timeline-track-label">Images</div><div className="timeline-image-track">{visible.map(panel => {
          const start = panel.startTime, blockWidth = Math.max(1, (panel.endTime - start) * zoom);
          return <div key={panel.id} className={`timeline-image-block ${selected === panel.index ? 'focused' : ''}`} style={{ left: start * zoom, width: blockWidth }} draggable onClick={() => onSelect(panel.index)} onDragStart={event => { drag.current = panel.index; event.dataTransfer.effectAllowed = 'move'; }} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); if (drag.current !== undefined) onMove([drag.current], panel.index); drag.current = undefined; }}>
            <img src={panel.thumbnailUrl ?? ''} alt="" loading="lazy"/><span>P{panel.index + 1}</span></div>;
        })}</div>
        {projectAudio && <><div className="timeline-track-label">Project audio</div><div className="timeline-project-audio-lane">
          <button type="button" data-timeline-project-audio className="timeline-project-audio-clip" style={{ width: Math.max(60, projectAudioDuration * zoom) }} onClick={onProjectAudio} aria-label="Project audio settings"><Icon name="audio" /><span>Project audio</span></button>
          <div className="timeline-audio-player">{projectAudio}</div>
          <div className="timeline-audio-playhead" style={{ left: playhead * zoom }} />
        </div></>}
        <div className="timeline-track-label timeline-music-label"><span>Music</span><button type="button" className="timeline-add-music" data-timeline-add-music aria-label={musicUrl ? 'Replace timeline music' : 'Add timeline music'} title={musicUrl ? 'Replace music' : 'Add music'} disabled={musicBusy} onClick={onAddMusic}><Icon name="plus" /></button>{!musicUrl && <span>Add a music track</span>}</div>
        <div className="timeline-music-lane" onClick={event => { if (event.shiftKey) placeMarker(event); else { const rect = event.currentTarget.getBoundingClientRect(); onSeek(Math.max(0, Math.min(duration, (event.clientX - rect.left) / zoom))); } }} onContextMenu={event => { event.preventDefault(); const item = ordered.find(panel => panel.index === selected); if (item?.markerTime !== null && item?.markerTime !== undefined) onMarker(selected, null); }}>
          {musicUrl && clip && <button type="button" data-timeline-music-clip className={`timeline-music-clip ${musicSelected ? 'selected' : ''} ${musicTrack?.musicEnabled ? '' : 'muted'}`} style={{ left: clip.start * zoom, width: clipWidth }} aria-label={`Music settings for ${musicName}`} aria-haspopup="dialog" aria-pressed={musicSelected} onClick={event => { event.stopPropagation(); onMusicSettings(); }}>
            <svg viewBox="0 0 1000 36" preserveAspectRatio="none" aria-hidden="true"><path d={waveform}/></svg><span>{musicName}{!musicTrack?.musicEnabled ? ' - off' : ''}</span>
          </button>}
          <svg className="timeline-music-track" width={width} height={74} aria-hidden="true">
          <rect width={width} height="74" className="timeline-music-bg"/>
          {ordered.filter(panel => panel.markerTime !== null).map(panel => {
            const marker = dragMarker?.index === panel.index ? dragMarker.time : panel.markerTime ?? 0;
            return <g key={panel.id} className="timeline-marker" style={{ pointerEvents: 'all' }} transform={`translate(${marker * zoom} 0)`} onClick={event => event.stopPropagation()} onPointerDown={event => { event.stopPropagation(); drag.current = panel.index; (event.currentTarget as SVGGElement).setPointerCapture(event.pointerId); }} onPointerMove={event => { if (drag.current !== panel.index || !(event.buttons & 1)) return; setDragMarker({ index: panel.index, time: Math.max(0, Math.min(musicDuration || duration, (event.clientX - event.currentTarget.ownerSVGElement!.getBoundingClientRect().left) / zoom)) }); }} onPointerUp={() => { if (dragMarker?.index === panel.index) onMarker(panel.index, dragMarker.time); drag.current = undefined; setDragMarker(undefined); }} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onMarker(panel.index, null); }}><line x1="0" x2="0" y1="-86" y2="74"/><rect x="3" y="2" width="32" height="18" rx="4"/><text x="19" y="15">P{panel.index + 1}</text></g>;
          })}
          <line className="timeline-playhead" x1={playhead * zoom} x2={playhead * zoom} y1="0" y2="74"/>
          </svg>
        </div>
        <div className="timeline-instructions">Click a music clip for settings. Shift+click the music row to mark the focused image; right-click its marker to remove it. Ctrl+scroll adjusts zoom.</div>
      </div>
    </div>
    {musicUrl && !projectAudio && <audio ref={audio} src={musicUrl} preload="metadata"/>}
  </section>;
}
