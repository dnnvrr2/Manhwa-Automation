import { useEffect, useMemo, useRef, useState } from 'react';
import { isEffectFrame, isPreviewPage, type EffectFrameRequest, type ImageVideoSettings, type CaptionStyle, type PanelInfo, type PanelTiming, type PreviewCaption } from '../../desktop/contracts';
import { motionFrame, previewCaptionAtTime } from '../../desktop/preview-timing';
import { EmptyState } from './ui';
import { useMediaQuery } from './workspace';

interface ChapterPreview { projectId: string; revision: number; timings: PanelTiming[]; captions: PreviewCaption[]; settings: CaptionStyle; fps: number; duration: number; resolution?: [number, number]; imageVideo?: ImageVideoSettings }
export function useChapterPreview(projectId: string, revision: number, connected: boolean) {
  const [chapter, setChapter] = useState<ChapterPreview>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setChapter(undefined); setError('');
    if (!connected) return;
    async function load() {
      let offset = 0, captionOffset = 0;
      const timings: PanelTiming[] = [], captions: PreviewCaption[] = [];
      for (;;) {
        const page = await window.manhwa!.getPreviewPage(projectId, revision, offset, captionOffset);
        if (!alive) return;
        if (!isPreviewPage(page) || page.projectId !== projectId || page.revision !== revision || page.offset !== offset || page.captionOffset !== captionOffset)
          throw new Error('The chapter preview changed. Retry for the current project.');
        timings.push(...page.timings); captions.push(...page.captions);
        offset += page.timings.length; captionOffset += page.captions.length;
        if (offset === page.total && captionOffset === page.captionTotal) {
          setChapter({ projectId, revision, timings, captions, settings: page.settings, fps: page.fps, duration: page.duration, resolution: page.resolution, imageVideo: page.imageVideo }); return;
        }
      }
    }
    void load().catch(reason => { if (alive) setError(String(reason).replace(/^Error: /, '')); });
    return () => { alive = false; };
  }, [projectId, revision, connected, attempt]);
  return { chapter: chapter?.revision === revision ? chapter : undefined, error, retry: () => setAttempt(v => v + 1) };
}

function LiveCaption({ caption, settings, seconds }: { caption: PreviewCaption; settings: CaptionStyle; seconds: number }) {
  const [fontRevision, setFontRevision] = useState(0);
  useEffect(() => { let alive = true; void document.fonts.ready.then(() => { if (alive) setFontRevision(v => v + 1); }); return () => { alive = false; }; }, [settings.font]);
  const layout = useMemo(() => {
    const weight = ({ Regular: 400, Medium: 500, Bold: 700, 'Extra Bold': 800 } as Record<string, number>)[settings.font_weight] || 700;
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = `${weight} ${settings.font_size}px ${JSON.stringify(settings.font)}`;
    const words = caption.words.map(word => (settings.all_caps ? word.text.toUpperCase() : word.text).replace(/\\/g, '＼').replace(/\{/g, '｛').replace(/\}/g, '｝').replace(/[\r\n]/g, ' '));
    const widths = words.map(word => context.measureText(word).width), gap = context.measureText(' ').width;
    const width = widths.reduce((sum, value) => sum + value, 0) + gap * Math.max(0, words.length - 1);
    let x = settings.horizontal_alignment === 'left' ? settings.horizontal_margin : settings.horizontal_alignment === 'right' ? 1080 - settings.horizontal_margin - width : (1080 - width) / 2;
    const metrics = context.measureText('Mg');
    const baseline = Math.max(metrics.actualBoundingBoxAscent, Math.min(1920 - metrics.actualBoundingBoxDescent, settings.vertical_position));
    return { weight, baseline, words: words.map((text, i) => { const item = { text, x }; x += widths[i] + gap; return item; }) };
  }, [caption, settings, fontRevision]);
  const activeWord = caption.words.findIndex(word => seconds >= word.start + settings.timing_offset && seconds <= word.end + settings.timing_offset);
  return <svg className="live-caption" viewBox="0 0 1080 1920" aria-label={layout.words.map(w => w.text).join(' ')} data-live-caption>
    <text y={layout.baseline} fontFamily={settings.font} fontSize={settings.font_size} fontWeight={layout.weight}
      stroke={`#${settings.outline_color}`} strokeWidth={settings.outline * 2} strokeLinejoin="round" paintOrder="stroke fill"
      style={{ filter: settings.shadow ? `drop-shadow(${settings.shadow}px ${settings.shadow}px 0 #${settings.shadow_color})` : undefined }}>
      {layout.words.map((word, i) => {
        const highlighted = settings.highlight_mode === 'line' || i === activeWord;
        return <tspan key={i} x={word.x} data-caption-highlight={highlighted} fill={`#${highlighted ? settings.highlight_color : settings.normal_color}`}>{word.text}</tspan>;
      })}
    </text>
  </svg>;
}

function useEffectFrame(chapter: ChapterPreview | undefined, seconds: number, size: 180 | 360 | 720) {
  const latest = useRef(seconds), seek = useRef(0);
  if (Math.abs(seconds - latest.current) > .25) seek.current++;
  latest.current = seconds;
  const [rendered, setRendered] = useState<{ url: string; panel: number; sampleTime: number; elapsed: number; identity: string }>();
  const [error, setError] = useState('');
  const enabled = chapter?.imageVideo?.mode === 'images';
  const identity = `${chapter?.projectId}:${chapter?.revision}:${size}`;
  useEffect(() => {
    let alive = true, request: EffectFrameRequest | undefined;
    let lastSample = -1, lastSeek = -1;
    const pause = () => new Promise<void>(resolve => setTimeout(resolve, 12));
    setRendered(undefined); setError('');
    if (!chapter || !enabled || !window.manhwa) return;
    const pid = chapter.projectId, revision = chapter.revision, fps = chapter.fps;
    async function run() {
      while (alive) {
        const sample = Math.floor(latest.current * fps + 1e-7), epoch = seek.current;
        if (sample === lastSample && epoch === lastSeek) { await pause(); continue; }
        lastSample = sample; lastSeek = epoch;
        request = { requestId: crypto.randomUUID(), seconds: latest.current, size, action: 'render' };
        let result = await window.manhwa!.getEffectFrame(pid, revision, request);
        while (alive && result.state === 'pending' && epoch === seek.current) {
          await pause();
          if (!alive) break;
          result = await window.manhwa!.getEffectFrame(pid, revision, { ...request, action: 'status' });
        }
        if (!alive) break;
        if (epoch !== seek.current) continue;
        if (!isEffectFrame(result) || result.projectId !== pid || result.revision !== revision || result.requestId !== request.requestId)
          throw new Error('The effect preview changed.');
        if (result.state === 'error') throw new Error(result.message);
        if (result.state === 'ready' && result.mediaUrl) {
          const image = new Image(); image.src = result.mediaUrl; await image.decode();
          if (alive && epoch === seek.current) setRendered({ url: result.mediaUrl, panel: result.panel, sampleTime: result.sampleTime, elapsed: result.elapsed, identity });
        }
      }
    }
    void run().catch(reason => { if (alive) setError(String(reason).replace(/^Error: /, '')); });
    return () => {
      alive = false;
      if (request) void window.manhwa!.getEffectFrame(pid, revision, { ...request, action: 'cancel' }).catch(() => undefined);
    };
  }, [chapter?.projectId, chapter?.revision, enabled, size]);
  return { frame: rendered?.identity === identity ? rendered : undefined, error };
}

export function ChapterFrame({ panel, chapter, seconds }: { panel?: PanelInfo; chapter?: ChapterPreview; seconds: number }) {
  const [failed, setFailed] = useState(false);
  const [quality, setQuality] = useState<180 | 360 | 720>(180);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  useEffect(() => { setFailed(false); }, [panel?.mediaUrl]);
  const timing = chapter?.timings[panel?.index ?? -1];
  const frame = motionFrame(panel?.effect ?? 'none', panel?.zoomAnchor ?? 'center', reduced ? timing?.[1] ?? 0 : seconds, timing?.[1] ?? 0, timing?.[2] ?? 3, chapter?.fps ?? 30);
  const caption = chapter && previewCaptionAtTime(chapter.captions, seconds, chapter.settings.timing_offset);
  const imageMode = chapter?.imageVideo?.mode === 'images';
  const effect = useEffectFrame(chapter, seconds, quality);
  const ratio = chapter?.resolution ? chapter.resolution[0] / chapter.resolution[1] : 9 / 16;
  return <div style={{ aspectRatio: ratio, width: `min(calc(100% - 24px), max(1px, calc((100cqh - var(--preview-controls-height, 125px)) * ${ratio})))` }} className="portrait-canvas" data-preview-panel={imageMode ? effect.frame?.panel : panel?.index} data-preview-progress={frame.progress} data-preview-clock={seconds} data-effect-time={effect.frame?.sampleTime} data-effect-render-ms={effect.frame ? effect.frame.elapsed * 1000 : undefined} data-chapter-preview={chapter ? 'ready' : 'loading'}>
    {imageMode ? <>
      {effect.frame ? <img data-panel-preview src={effect.frame.url} alt={`Panel ${effect.frame.panel + 1}`} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'fill' }} />
        : <EmptyState title={effect.error ? 'Effect preview unavailable' : 'Rendering preview'}>{effect.error || 'Preparing recovered effects…'}</EmptyState>}
      <label style={{ position: 'absolute', right: 4, top: 4, zIndex: 3, fontSize: 11 }}>Preview <select aria-label="Effect preview resolution" value={quality} onChange={e => setQuality(Number(e.target.value) as 180 | 360 | 720)}><option value={180}>180</option><option value={360}>360</option><option value={720}>720</option></select></label>
      {effect.error && effect.frame && <span role="alert" style={{ position: 'absolute', bottom: 4 }}>{effect.error}</span>}
    </> : !failed && panel?.mediaUrl ? <div className="preview-scene" style={{ width: `${frame.zoom * 100}%`, height: `${frame.zoom * 100}%`, left: `${frame.x * 100}%`, top: `${frame.y * 100}%` }}>
      <img data-panel-preview src={panel.mediaUrl} alt={`Panel ${panel.index + 1}: ${panel.label}`} onError={() => setFailed(true)} />
    </div> : <EmptyState title={panel ? 'Image unavailable' : 'Loading panel'}>{panel ? 'Restore this panel image or import a supported image, then reload.' : 'Preparing this panel for viewing.'}</EmptyState>}
    {caption && <LiveCaption caption={caption} settings={chapter!.settings} seconds={seconds} />}
  </div>;
}
