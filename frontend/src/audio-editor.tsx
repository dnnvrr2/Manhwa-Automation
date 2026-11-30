import { useAutoApply } from './auto-apply';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isAudioPage, isAudioRequest, isAudioResult, isWaveform, type AudioPage, type AudioRequest, type AudioResult, type AudioWord, type PanelInfo, type ProjectSummary, type Waveform } from '../../desktop/contracts';
import type { usePlayback } from './playback';
import { Button, Notice } from './ui';
import { MusicLibrary } from './music-library';

type Player = ReturnType<typeof usePlayback>;
type Form = { speed:string; pitch:string; volume:string; enabled:boolean; sourceStart:string; sourceEnd:string; musicStart:string; musicEnd:string; loop:boolean; fadeIn:string; fadeOut:string; ducking:boolean };
type Selection = { first: number; last: number; start: number; end: number };
const time = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(2).padStart(5, '0')}`;

export function AudioEditor({ project, imagesOnly = false, imageTargetTime, chapterDuration = project.duration, onMusicTime, onMusicPlaying, onMusicSource, active, busy, disabled, action, draftChanged, player, panel, selectPanel, viewPanel }: {
  imagesOnly?: boolean;
  imageTargetTime?: number;
  chapterDuration?: number;
  onMusicTime?: (seconds: number) => void;
  onMusicPlaying?: (playing: boolean) => void;
  onMusicSource?: (url: string | undefined, duration: number, sourceStart: number, placementStart: number, details: AudioPage) => void;
  project: ProjectSummary; active: boolean; busy: boolean; disabled: boolean; action: (request: AudioRequest) => Promise<AudioResult>;
  draftChanged: (dirty: boolean) => void; player: Player; panel?: PanelInfo; selectPanel: (index: number) => void; viewPanel: () => void;
}) {
  const [page, setPage] = useState<AudioPage>();
  const pageRef = useRef<AudioPage | undefined>(undefined);
  const musicSourceChanged = useRef(onMusicSource); musicSourceChanged.current = onMusicSource;
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [wave, setWave] = useState<Waveform>();
  const [waveError, setWaveError] = useState('');
  const [musicMarker, setMusicMarker] = useState<{ sourceTime: number; videoTime: number; alignedImage?: number }>();
  const musicAudition = useRef<HTMLAudioElement>(null);
  useEffect(() => { if (!active) musicAudition.current?.pause(); }, [active]);
  const musicElapsed = useRef(0);
  const lastMusicSourceTime = useRef(0);
  const [selection, setSelection] = useState<Selection>();
  const anchor = useRef<AudioWord | undefined>(undefined);
  const [focused, setFocused] = useState(0);
  const focusAfterLoad = useRef(false);
  const pendingWordAction = useRef<((word: AudioWord) => void) | undefined>(undefined);
  const [follow, setFollow] = useState(true);
  const [form, setForm] = useState<Form>({ speed:'1', pitch:'0', volume:'16', enabled:false, sourceStart:'0', sourceEnd:'0', musicStart:'0', musicEnd:'0', loop:true, fadeIn:'0', fadeOut:'0', ducking:false });
  const savedForm = useRef<Form | undefined>(undefined);
  const formRevision = useRef(-1);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [zoom, setZoom] = useState(1);
  const scroll = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [left, setLeft] = useState(0);
  const locating = useRef(false);
  const { pause, seek, queueSeek } = player;
  const current = page?.revision === project.revision;
  const musicLabel = page?.music && /^[a-f0-9]{64}\./i.test(page.music) ? 'Selected music track' : page?.music;
  const editable = current && !disabled && !dirty && !loading;
  const valid = Number.isFinite(Number(form.speed)) && Number(form.speed) >= .5 && Number(form.speed) <= 2
    && Number.isInteger(Number(form.pitch)) && Number(form.pitch) >= -12 && Number(form.pitch) <= 12
    && Number.isFinite(Number(form.volume)) && Number(form.volume) >= 0 && Number(form.volume) <= 100
    && [form.sourceStart,form.sourceEnd,form.musicStart,form.musicEnd,form.fadeIn,form.fadeOut].every(value=>value.trim()!==''&&Number.isFinite(Number(value))&&Number(value)>=0&&Number(value)<=3600)
    && (!Number(form.sourceEnd)||Number(form.sourceEnd)>Number(form.sourceStart))
    && (!!page?.musicSourceDuration || (Number(form.sourceStart)===0&&Number(form.sourceEnd)===0))
    && (!page?.musicSourceDuration || Number(form.sourceEnd)===0 || Number(form.sourceEnd)<=page.musicSourceDuration)
    && (!page?.musicSourceDuration || Number(form.sourceStart)<page.musicSourceDuration)
    && (!Number(form.musicEnd)||Number(form.musicEnd)>Number(form.musicStart))
    && Number(form.fadeIn)<=30&&Number(form.fadeOut)<=30
    && (!Number(form.musicEnd)||Number(form.fadeIn)+Number(form.fadeOut)<=Number(form.musicEnd)-Number(form.musicStart))
    && form.speed.trim() !== '' && form.pitch.trim() !== '' && form.volume.trim() !== '';

  function markDraft(next: boolean, notify = true) {
    if (next === dirtyRef.current) return;
    dirtyRef.current = next; setDirty(next); draftChanged(next);
    if (notify) void window.manhwa?.audioAction(project.projectId, project.revision, { action: 'draft', dirty: next }).catch(reason => setError(String(reason)));
  }
  function change(patch: Partial<Form>) {
    const next = { ...form, ...patch }; setForm(next);
    const saved = savedForm.current;
    markDraft(!saved || (Object.keys(next) as (keyof Form)[]).some(key=>next[key]!==saved[key]));
  }
  function settingsRequest(value:Form): Extract<AudioRequest,{action:'settings'}> {
    return { action:'settings', speed:Number(value.speed), pitch:Number(value.pitch), volume:Number(value.volume)/100, enabled:value.enabled,
      musicSourceStart:Number(value.sourceStart), musicSourceEnd:Number(value.sourceEnd), musicStart:Number(value.musicStart), musicEnd:Number(value.musicEnd),
      musicLoop:value.loop, musicFadeIn:Number(value.fadeIn), musicFadeOut:Number(value.fadeOut), musicDucking:value.ducking };
  }
  useEffect(() => {
    if (!dirty) return;
    const pending: AudioRequest = settingsRequest(form);
    void window.manhwa?.audioAction(project.projectId, project.revision, { action: 'draft', dirty: true, pending: valid && isAudioRequest(pending) ? pending : null }).catch(reason => setError(String(reason)));
  }, [dirty, form, valid]);

  useAutoApply(form, project.revision, dirty && valid && current && !disabled && !busy, () => perform(settingsRequest(form), form));

  const accept = useCallback((result: AudioPage) => {
    pageRef.current = result; setPage(result);
    musicSourceChanged.current?.(result.musicPreviewUrl ?? undefined, result.musicSourceDuration, result.musicSourceStart, result.musicStart, result);
    if (formRevision.current !== result.revision && !dirtyRef.current) {
      const next:Form = { speed:String(result.speed), pitch:String(result.pitch), volume:String(Math.round(result.musicVolume*10000)/100), enabled:result.musicEnabled,
        sourceStart:String(result.musicSourceStart), sourceEnd:String(result.musicSourceEnd), musicStart:String(result.musicStart), musicEnd:String(result.musicEnd),
        loop:result.musicLoop, fadeIn:String(result.musicFadeIn), fadeOut:String(result.musicFadeOut), ducking:result.musicDucking };
      savedForm.current = next; formRevision.current = result.revision; setForm(next);
    }
    setFocused(value => value >= result.offset && value < result.offset + result.words.length ? value : result.offset);
    if (pendingWordAction.current && result.words[0]) { const apply = pendingWordAction.current; pendingWordAction.current = undefined; apply(result.words[0]); }
    if (focusAfterLoad.current) {
      focusAfterLoad.current = false;
      requestAnimationFrame(() => (document.querySelector(`[data-audio-word="${result.offset}"]`) as HTMLElement | null ?? document.getElementById('audio-editor'))?.focus({ preventScroll: true }));
    }
  }, []);

  useEffect(() => {
    setSelection(undefined); anchor.current = undefined; pendingWordAction.current = undefined; setError(''); setWave(undefined); setWaveError('');
  }, [project.projectId, project.revision]);
  useEffect(() => {
    if (!active) return;
    let alive = true; setLoading(true);
    action({ action: 'read', offset }).then(async result => {
      if (!alive) return;
      if (result.kind === 'error' && offset > 0) {
        result = await action({ action: 'read', offset: 0 });
        if (!alive) return;
        if (isAudioPage(result)) setOffset(0);
      }
      if (!isAudioPage(result)) throw new Error(result.kind === 'error' ? result.message : 'Transcript could not be loaded.');
      if (result.projectId !== project.projectId || result.revision !== project.revision) throw new Error('Transcript belongs to an older project version.');
      accept(result);
    }).catch(reason => { if (alive) setError(String(reason).replace(/^Error: /, '')); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [project.projectId, project.revision, active, offset, refresh, accept]);
  useEffect(() => {
    if (!active || !player.ready) { setWave(undefined); return; }
    let alive = true; setWaveError('');
    action({ action: 'waveform' }).then(result => {
      if (!alive) return;
      if (!isWaveform(result)) throw new Error(result.kind === 'error' ? result.message : 'Waveform could not be loaded.');
      if (result.projectId !== project.projectId || result.revision !== project.revision) throw new Error('Waveform belongs to older audio.');
      setWave(result);
    }).catch(reason => { if (alive) setWaveError(String(reason).replace(/^Error: /, '')); });
    return () => { alive = false; };
  }, [project.projectId, project.revision, active, player.ready, refresh]);

  const clockBucket = Math.floor(player.position * 2);
  useEffect(() => {
    if (!active || !follow || !player.ready || locating.current) return;
    const p = pageRef.current;
    if (!p?.words.length || p.revision !== project.revision) return;
    const first = p.words[0].start, end = Math.max(...p.words.map(w => w.end));
    if (!(player.position < first && p.offset > 0) && !(player.position >= end && p.offset + p.words.length < p.total)) return;
    let alive = true; locating.current = true;
    action({ action: 'locate', seconds: player.position }).then(result => {
      if (alive && isAudioPage(result) && result.projectId === project.projectId && result.revision === project.revision) accept(result);
    }).finally(() => { locating.current = false; });
    return () => { alive = false; };
  }, [clockBucket, follow, active, player.ready, project.revision]);
  useEffect(() => {
    if (!active || !scroll.current) return;
    const element = scroll.current;
    const observer = new ResizeObserver(() => { setWidth(Math.max(280, element.clientWidth)); setLeft(element.scrollLeft); });
    observer.observe(element); return () => observer.disconnect();
  }, [active]);

  const duration = wave?.duration ?? player.source?.duration ?? Math.max(1, project.duration);
  const trackWidth = width * zoom;
  const ticks = Math.max(2, Math.min(10, Math.floor(trackWidth / 70)));
  useEffect(() => {
    if (!follow || !player.ready || !scroll.current) return;
    const x = player.position / duration * trackWidth;
    if (x < scroll.current.scrollLeft + 15 || x > scroll.current.scrollLeft + width - 30) scroll.current.scrollLeft = Math.max(0, x - width * .3);
  }, [clockBucket, follow, zoom, width, duration, player.ready]);
  const waveform = useMemo(() => {
    if (!wave) return '';
    const scale = Math.max(.001, ...wave.peaks);
    return wave.peaks.map((peak, i) => {
      const x = i / wave.peaks.length * trackWidth, height = Math.max(1, peak / scale * 50);
      return `M${x.toFixed(2)},${(58 - height).toFixed(2)}v${(height * 2).toFixed(2)}`;
    }).join('');
  }, [wave, trackWidth]);
  const visiblePanels = useMemo(() => (player.source?.timings ?? []).filter(([, start, end]) => end > start && end / duration * trackWidth >= left && start / duration * trackWidth <= left + width).slice(0, 200), [player.source, duration, trackWidth, left, width]);
  const activeWord = current ? page?.words.find(w => w.end > w.start && player.position + .000001 >= w.start && player.position + .000001 < w.end)?.index : undefined;

  const select = useCallback((word: AudioWord, range: boolean) => {
    const origin = range && anchor.current ? anchor.current : word;
    const first = Math.min(origin.index, word.index), last = Math.max(origin.index, word.index) + 1;
    if (last - first > 1000) { setError('Select up to 1,000 words per cut. Choose a smaller range.'); return; }
    if (!range) anchor.current = word;
    setSelection({ first, last, start: Math.min(origin.start, word.start), end: Math.max(origin.end, word.end) });
    setFocused(word.index); setFollow(false); pause(); seek(word.start);
  }, [pause, seek]);

  async function perform(request: AudioRequest, submittedForm?: Form): Promise<boolean> {
    setError(''); pause();
    const oldSelection = selection;
    const result = await action(request);
    if (!isAudioResult(result)) { setError('The desktop returned invalid audio state. Retry.'); return false; }
    if (result.kind === 'error') { setError(result.message); return false; }
    if (result.kind === 'opened') {
      if (request.action === 'settings') {
        markDraft(false, false); savedForm.current = { ...(submittedForm ?? form) }; setForm(submittedForm ?? form); formRevision.current = result.project.revision;
      }
      if (request.action === 'cut' && oldSelection) {
        const total = Math.max(0, (page?.total ?? 0) - (oldSelection.last - oldSelection.first));
        setOffset(Math.min(oldSelection.first, Math.max(0, total - 1))); focusAfterLoad.current = true;
        queueSeek(Math.max(0, oldSelection.start - .2), result.project.revision);
      } else queueSeek(request.action === 'settings' && Number(form.speed) !== page?.speed ? 0 : player.position, result.project.revision);
      setSelection(undefined); setRefresh(v => v + 1);
      return true;
    }
    return false;
  }
  function updateMusicPreview() {
    const element = musicAudition.current;
    if (!element || !page?.musicSourceDuration) return;
    if (!element.paused) onMusicPlaying?.(true);
    const sourceStart = Number(form.sourceStart) || 0;
    const sourceEnd = Number(form.sourceEnd) || page.musicSourceDuration;
    const sourceTime = element.currentTime;
    if (sourceTime >= sourceEnd - .02) {
      musicElapsed.current += Math.max(0, sourceEnd - lastMusicSourceTime.current);
      const videoTime = Number(form.musicStart) + musicElapsed.current;
      const stopAt = Number(form.musicEnd) || chapterDuration;
      if (form.loop && (!stopAt || videoTime < stopAt - .02)) {
        element.currentTime = sourceStart;
        lastMusicSourceTime.current = sourceStart;
      } else {
        onMusicTime?.(Math.min(videoTime, stopAt || videoTime));
        element.pause();
        return;
      }
    } else if (sourceTime < lastMusicSourceTime.current) {
      musicElapsed.current = Math.max(0, sourceTime - sourceStart);
      lastMusicSourceTime.current = sourceTime;
    } else {
      musicElapsed.current += sourceTime - lastMusicSourceTime.current;
      lastMusicSourceTime.current = sourceTime;
    }
    const videoTime = Number(form.musicStart) + musicElapsed.current;
    const stopAt = Number(form.musicEnd) || chapterDuration;
    onMusicTime?.(Math.min(videoTime, stopAt || videoTime));
    if (stopAt && videoTime >= stopAt - .02) element.pause();
  }
  function startMusicPreview() {
    const element = musicAudition.current;
    if (!element || !page?.musicSourceDuration) return;
    const sourceStart = Number(form.sourceStart) || 0;
    const sourceEnd = Number(form.sourceEnd) || page.musicSourceDuration;
    if (element.currentTime < sourceStart || element.currentTime >= sourceEnd) element.currentTime = sourceStart;
    musicElapsed.current = Math.max(0, element.currentTime - sourceStart);
    lastMusicSourceTime.current = element.currentTime;
    onMusicPlaying?.(true);
    onMusicTime?.(Number(form.musicStart) + musicElapsed.current);
  }
  function recordMusicMarker() {
    const element = musicAudition.current;
    if (!element || !page?.musicSourceDuration) return;
    const sourceTime = element.currentTime;
    const sourceStart = Number(form.sourceStart) || 0;
    const sourceEnd = Number(form.sourceEnd) || page.musicSourceDuration;
    if (sourceTime < sourceStart || sourceTime > sourceEnd) {
      setError('Seek inside the selected music excerpt before placing its marker.');
      return;
    }
    setError('');
    setMusicMarker({ sourceTime, videoTime: Number(form.musicStart) + sourceTime - sourceStart });
  }
  async function alignMarkerToSelectedImage() {
    if (!musicMarker || imageTargetTime === undefined || !panel || !page?.musicSourceDuration || dirty) return;
    const next = { ...form };
    const currentMarkerTime = Number(next.musicStart) + musicMarker.sourceTime - Number(next.sourceStart);
    const delta = imageTargetTime - currentMarkerTime;
    if (delta > 0) next.musicStart = String(Number(next.musicStart) + delta);
    else if (delta < 0) next.sourceStart = String(Number(next.sourceStart) - delta);
    const sourceStart = Number(next.sourceStart), sourceEnd = Number(next.sourceEnd) || page.musicSourceDuration;
    if (sourceStart > musicMarker.sourceTime || sourceStart >= sourceEnd || Number(next.musicStart) >= (Number(next.musicEnd) || 3601)) {
      setError('This image is before the music marker’s available excerpt. Choose a later image or place a new marker.');
      return;
    }
    setForm(next);
    if (await perform(settingsRequest(next), next)) {
      const start = Number(next.sourceStart);
      musicElapsed.current = 0; lastMusicSourceTime.current = start;
      if (musicAudition.current) musicAudition.current.currentTime = start;
      onMusicTime?.(Number(next.musicStart));
      setMusicMarker(marker => marker ? { ...marker, alignedImage: panel.index } : marker);
    }
  }
  async function locate() {
    setFollow(true);
    const result = await action({ action: 'locate', seconds: player.position });
    if (isAudioPage(result) && result.projectId === project.projectId && result.revision === project.revision) { accept(result); setOffset(result.offset); }
    else if (result.kind === 'error') setError(result.message);
  }
  function keyboard(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!(event.target instanceof HTMLElement) || !event.target.closest('[data-audio-word]') || !page || !current) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault(); if (editable && page.canCut && selection) void perform({ action: 'cut', first: selection.first, last: selection.last }); return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault(); const a = page.words[0], b = page.words.at(-1);
      if (a && b) { anchor.current = a; select(b, true); } return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? page.offset : event.key === 'End' ? page.offset + page.words.length - 1 : focused + (event.key === 'ArrowRight' ? 1 : -1);
    const word = page.words.find(w => w.index === next);
    if (word) { select(word, event.shiftKey); (document.querySelector(`[data-audio-word="${next}"]`) as HTMLElement)?.focus(); }
    else if (next >= 0 && next < page.total) {
      const range = event.shiftKey; pendingWordAction.current = word => select(word, range);
      setFollow(false); setOffset(next); focusAfterLoad.current = true;
    }
  }

  return <section id="audio-editor" tabIndex={-1} className="audio-editor" aria-labelledby="audio-editor-title" data-audio-editor data-images-only-music={imagesOnly || undefined}>
    <div className="story-heading"><div><p className="eyebrow">{imagesOnly ? 'Images only' : 'Transcript & audio'}</p><h2 id="audio-editor-title">{imagesOnly ? 'Add music to your image video' : 'Shape the recording around your story'}</h2>
      {imagesOnly && <p className="hint">Music is included in the rendered preview and export. Narration and captions stay off.</p>}</div>
      {panel && <div className="audio-panel-cue">{panel.thumbnailUrl && <img src={panel.thumbnailUrl} alt="" />}<span data-audio-panel-cue>Panel {panel.index + 1}</span><Button variant="quiet" onClick={viewPanel}>View panel</Button></div>}</div>
    {error && <Notice title="Audio action could not finish" tone="error" action={<Button variant="secondary" onClick={() => { setOffset(0); setRefresh(v => v + 1); }}>Refresh audio</Button>}><p data-audio-error>{error}</p></Notice>}
    <div className="audio-settings story-card"><h3>{imagesOnly ? 'Music settings' : 'Audio settings'}</h3><p className="hint">{imagesOnly ? 'Changes update the music automatically.' : 'Changes rebuild the preview mix automatically. Speed also rebuilds caption and panel timing; pitch keeps the timing.'}</p>
      <div className="audio-setting-fields">
        {!imagesOnly && <label>Voice speed<input data-audio-speed type="number" min={.5} max={2} step={.05} value={form.speed} disabled={disabled || !current} onChange={e => change({ speed: e.target.value })} /></label>}
        {!imagesOnly && <label>Pitch (semitones)<input data-audio-pitch type="number" min={-12} max={12} step={1} value={form.pitch} disabled={disabled || !current} onChange={e => change({ pitch: e.target.value })} /></label>}
        <label>Music level (%)<input data-music-volume type="number" min={0} max={100} step={1} value={form.volume} disabled={disabled || !current} onChange={e => change({ volume: e.target.value })} /></label>
        <label className="check-field"><input data-music-enabled type="checkbox" checked={form.enabled} disabled={disabled || !current} onChange={e => change({ enabled: e.target.checked })} />Include music</label>
      </div>
      <div className="music-treatment-fields">
        <label>Source in (sec)<input type="number" min={0} max={page?.musicSourceDuration||3600} step={.1} value={form.sourceStart} disabled={disabled||!current||!page?.musicSourceDuration} onChange={e=>change({sourceStart:e.target.value})}/></label>
        <label>Source out (sec, 0 = end)<input type="number" min={0} max={page?.musicSourceDuration||3600} step={.1} value={form.sourceEnd} disabled={disabled||!current||!page?.musicSourceDuration} onChange={e=>change({sourceEnd:e.target.value})}/></label>
        <label>Chapter start (sec)<input type="number" min={0} max={3600} step={.1} value={form.musicStart} disabled={disabled||!current} onChange={e=>change({musicStart:e.target.value})}/></label>
        <label>Chapter end (sec, 0 = end)<input type="number" min={0} max={3600} step={.1} value={form.musicEnd} disabled={disabled||!current} onChange={e=>change({musicEnd:e.target.value})}/></label>
        <label>Fade in (sec)<input type="number" min={0} max={30} step={.1} value={form.fadeIn} disabled={disabled||!current} onChange={e=>change({fadeIn:e.target.value})}/></label>
        <label>Fade out (sec)<input type="number" min={0} max={30} step={.1} value={form.fadeOut} disabled={disabled||!current} onChange={e=>change({fadeOut:e.target.value})}/></label>
        <label className="check-field"><input type="checkbox" checked={form.loop} disabled={disabled||!current} onChange={e=>change({loop:e.target.checked})}/>Loop music</label>
        <label className="check-field"><input type="checkbox" checked={form.ducking} disabled={disabled||!current} onChange={e=>change({ducking:e.target.checked})}/>Lower music during narration</label>
      </div>
      <p className="hint">Source in/out selects the excerpt. Chapter start/end places it on the chapter timeline. “0 = end” uses the full remaining source or chapter.</p>
      <div className="story-actions">
        <Button variant="secondary" data-reset-audio-settings disabled={busy || !dirty} onClick={() => { if (savedForm.current) setForm(savedForm.current); markDraft(false); }}>Reset changes</Button>
        <Button variant="secondary" data-import-music disabled={!editable} onClick={() => perform({ action: 'import-music' })}>Choose music</Button>
        <Button variant="quiet" data-remove-music disabled={!editable || (!page?.music && !page?.musicEnabled && !page?.legacyMusic)} onClick={() => perform({ action: 'remove-music' })}>Use no music</Button></div>
      <p data-music-source>{musicLabel || 'No music selected'}{page?.music ? ` · ${form.loop ? 'Loops through the selected chapter interval' : 'Plays the selected excerpt once'}` : ''}</p>
      {page?.musicPreviewUrl&&<div className="music-local-preview"><span>Preview this local track</span><audio ref={musicAudition} data-music-audition controls preload="metadata" src={page.musicPreviewUrl} onPlay={() => { pause(); startMusicPreview(); }} onPause={() => onMusicPlaying?.(false)} onTimeUpdate={updateMusicPreview} onSeeking={() => { if (imagesOnly) onMusicPlaying?.(true); updateMusicPreview(); }} onEnded={() => { if (imagesOnly && form.loop && musicAudition.current && page.musicSourceDuration) { musicAudition.current.currentTime = Number(form.sourceStart) || 0; void musicAudition.current.play(); } else onMusicPlaying?.(false); }}/></div>}
      {imagesOnly && page?.musicPreviewUrl && <div className="music-marker-tools" data-music-markers>
        <p className="hint">Play the music and add one marker at a beat. Select the image in Edit, return here, then align that image to the marker. Image durations stay unchanged.</p>
        <Button variant="secondary" data-add-music-marker disabled={!editable || !page.musicEnabled} onClick={recordMusicMarker}>{musicMarker ? 'Replace music marker' : 'Add music marker'}</Button>
        {musicMarker && <div className="music-marker-row"><span data-music-marker-time>Marker {time(musicMarker.sourceTime)} in song · {time(musicMarker.videoTime)} in video</span>
          {musicMarker.alignedImage !== undefined && <span data-marker-aligned>Aligned to Image {musicMarker.alignedImage + 1}</span>}
          <Button data-align-image-marker disabled={!editable || !page.musicEnabled || !panel || imageTargetTime === undefined} onClick={() => void alignMarkerToSelectedImage()}>
            {panel ? `Align Image ${panel.index + 1}` : 'Select an image in Edit'}</Button>
        </div>}
      </div>}
      {dirty && <p role="status">Changes sync automatically.</p>}
      {page?.musicMissing && <p className="story-warning">Music is missing. Restore its file, choose another track, or use no music.</p>}
      {page?.legacyMusic && <p className="hint">Older projects may use a default track in the existing editor. Choose music or Use no music to save an explicit choice.</p>}
    </div>
    <MusicLibrary project={project} active={active} disabled={!editable} useAsset={assetId => perform({ action: 'use-music', assetId })} />
    {!imagesOnly && <><div className="story-card"><div className="story-heading"><h3>Audio timeline</h3><span>{page?.cutCount ?? 0} audio cuts</span></div>
      <div className="story-actions audio-timeline-tools"><Button data-audio-play disabled={!player.ready} onClick={player.toggle}>{player.playing ? 'Pause' : 'Play'}</Button>
        <output data-audio-clock>{time(player.position)} / {time(player.ready ? player.duration : duration)}</output>
        <label className="check-field"><input data-follow-audio type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)} />Follow playhead</label>
        <Button variant="quiet" disabled={!current || !player.ready} onClick={locate}>Show current words</Button>
        <label>Zoom<input data-timeline-zoom type="range" min={1} max={16} step={1} value={zoom} aria-valuetext={`${zoom} times`} onChange={e => setZoom(Number(e.target.value))} /></label><span>{zoom}×</span></div>
      <label className="timeline-seek">Playhead<input data-timeline-seek type="range" min={0} max={duration} step={.05} value={Math.min(duration, player.position)} disabled={!player.ready} aria-valuetext={time(player.position)} onChange={e => { setFollow(true); seek(Number(e.target.value)); }} /></label>
      {!wave && <p className="hint" data-waveform-pending>{waveError || 'Prepare project audio to view its waveform. Retry audio playback if preparation failed.'}</p>}
      <div className="timeline-scroll" ref={scroll} onScroll={e => setLeft(e.currentTarget.scrollLeft)} data-timeline-scroll>
        <svg data-audio-timeline width={trackWidth} height={205} viewBox={`0 0 ${trackWidth} 205`} role="group" aria-label="Processed audio waveform and panel timeline"
          onPointerDown={e => { if (player.ready) { setFollow(true); const rect = e.currentTarget.getBoundingClientRect(); seek(Math.max(0, Math.min(duration, (e.clientX - rect.left) / trackWidth * duration))); } }}>
          <rect width={trackWidth} height={205} className="timeline-background" />
          {selection && <rect data-audio-range x={selection.start / duration * trackWidth} y={5} width={Math.max(2, (selection.end - selection.start) / duration * trackWidth)} height={108} className="timeline-selection" />}
          <path d={waveform} className="waveform-path" fill="none" aria-hidden="true" />
          {visiblePanels.map(([index, start, end]) => <g key={index} data-timeline-panel={index} role="button" tabIndex={panel?.index === index ? 0 : -1}
            aria-label={`Panel ${index + 1}, ${time(start)} to ${time(end)}`} aria-pressed={panel?.index === index}
            onPointerDown={e => { e.stopPropagation(); selectPanel(index); }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectPanel(index); } }}>
            <rect x={start / duration * trackWidth} y={120} width={Math.max(1, (end - start) / duration * trackWidth)} height={28} className={panel?.index === index ? 'timeline-panel selected' : 'timeline-panel'} />
            {(end - start) / duration * trackWidth > 40 && <text x={start / duration * trackWidth + 6} y={139}>{index + 1}</text>}
          </g>)}
          <rect x={0} y={158} width={trackWidth} height={20} className={page?.musicEnabled ? 'timeline-music' : 'timeline-no-music'} />
          <text x={8} y={172}>{page?.musicEnabled ? 'Music · looped' : 'Music off'}</text>
          <line data-timeline-playhead x1={player.position / duration * trackWidth} x2={player.position / duration * trackWidth} y1={0} y2={184} className="timeline-playhead" />
          {Array.from({ length: ticks + 1 }, (_, i) => <text key={i} x={i / ticks * trackWidth} y={201} textAnchor={i === ticks ? 'end' : 'start'}>{time(i / ticks * duration)}</text>)}
        </svg>
      </div><p className="hint">Waveform shows the prepared voice/music mix; peak heights scale for visibility. Click to seek, zoom, and scroll to inspect passages. Panel blocks follow saved timing; zoom in for dense timelines.</p>
    </div>
    <div className="story-card" onKeyDown={keyboard}><div className="story-heading"><h3>Recognized transcript</h3><span data-audio-word-count>{page?.total ?? 0} words</span></div>
      <p className="hint">Click a word, then Shift-click or Shift+arrow to select a range. Delete cuts selected words and matching script wording. Empty paragraphs collapse; review panel alignment afterward. Undo restores the recording edit.</p>
      {page?.cutReason && <p className="story-warning">{page.cutReason}</p>}
      <div className="transcript-words" role="group" aria-label="Recognized words" aria-busy={loading}>{page?.words.map(word => <button key={word.index} type="button" data-audio-word={word.index}
        data-active-word={word.index === activeWord} data-word-start={word.start} data-word-end={word.end}
        className={`transcript-word ${selection && word.index >= selection.first && word.index < selection.last ? 'selected' : ''} ${word.index === activeWord ? 'active-word' : ''}`}
        tabIndex={word.index === focused ? 0 : -1} aria-pressed={!!selection && word.index >= selection.first && word.index < selection.last}
        title={`${time(word.start)}–${time(word.end)}${word.panelIndex >= 0 ? ` · Panel ${word.panelIndex + 1}` : ''}`} disabled={disabled || !current || loading}
        onFocus={() => setFocused(word.index)} onClick={e => select(word, e.shiftKey)}>{word.text}</button>)}</div>
      {!page?.words.length && <p>{loading ? 'Loading transcript…' : page?.cutCount ? 'No transcript words remain. Undo the cut to restore them, or transcribe new narration.' : 'Transcribe narration to select and cut words.'}</p>}
      <div className="story-actions"><Button data-cut-words disabled={!editable || !page?.canCut || !selection} onClick={() => selection && perform({ action: 'cut', first: selection.first, last: selection.last })}>Cut selected words</Button>
        <Button variant="secondary" data-play-words disabled={!player.ready || !selection || selection.end <= selection.start} onClick={() => selection && player.playPassage(selection.start, selection.end)}>Play selection</Button>
        <Button variant="quiet" disabled={!selection} onClick={() => { setSelection(undefined); anchor.current = undefined; }}>Clear selection</Button>
        <output data-word-selection role="status">{selection ? `Words ${selection.first + 1}–${selection.last} · ${selection.last - selection.first} selected · ${(selection.end - selection.start).toFixed(2)} s` : 'Select words to edit the recording.'}</output></div>
      {page && <div className="story-actions transcript-paging"><Button variant="quiet" data-words-previous disabled={loading || !page.offset} onClick={() => { setFollow(false); setOffset(Math.max(0, page.offset - 100)); focusAfterLoad.current = true; }}>Previous words</Button>
        <span>Showing {page.total ? page.offset + 1 : 0}–{page.offset + page.words.length} of {page.total}</span>
        <Button variant="quiet" data-words-next disabled={loading || page.offset + page.words.length >= page.total} onClick={() => { setFollow(false); setOffset(page.offset + page.words.length); focusAfterLoad.current = true; }}>Next words</Button></div>}
    </div></>}
  </section>;
}
