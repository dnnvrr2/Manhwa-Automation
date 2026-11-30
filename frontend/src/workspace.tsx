import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const update = () => setMatches(media.matches);
    update(); media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}

const preferenceKey = 'manhwa.workspace.v2';
const defaults = { library: 200, inspector: 340 };
function readSizes() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey) || 'null');
    if (saved && [saved.library, saved.inspector].every(value => typeof value === 'number' && Number.isFinite(value)))
      return { library: Math.max(180, Math.min(300, saved.library)), inspector: Math.max(260, Math.min(440, saved.inspector)) };
  } catch { /* A blocked or damaged preference never prevents opening a project. */ }
  return defaults;
}

export function Workspace({ library, preview, captions, inspector, wide, compact, view, resetKey }: {
  library: ReactNode; preview: ReactNode; captions: ReactNode; inspector: ReactNode; wide: boolean; compact: boolean; view: 'panels' | 'preview'; resetKey: string;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState(readSizes);
  const [width, setWidth] = useState(1100);
  const dragging = useRef<{ side: 'library' | 'inspector'; x: number; size: number } | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(entries => { if (entries[0].contentRect.width) setWidth(entries[0].contentRect.width); });
    observer.observe(grid.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    try { localStorage.setItem(preferenceKey, JSON.stringify(sizes)); } catch { /* Session resizing still works. */ }
  }, [sizes]);
  // Preserve the preferred sizes; clamp only their rendered values when space is limited.
  const portrait = Math.min(260, Math.max(180, (width + 48) * .16));
  const centerMinimum = portrait + 240 + 40;
  const left = Math.min(sizes.library, Math.max(180, width - sizes.inspector - centerMinimum));
  const right = Math.min(sizes.inspector, Math.max(260, width - left - centerMinimum));
  const resize = (side: 'library' | 'inspector', value: number) => setSizes(previous => ({ ...previous,
    [side]: Math.max(side === 'library' ? 180 : 260, Math.min(side === 'library' ? Math.min(300, width - right - centerMinimum) : Math.min(440, width - left - centerMinimum), value)) }));
  function renderSeparator(side: 'library' | 'inspector') {
    const actual = side === 'library' ? left : right;
    const min = side === 'library' ? 180 : 260;
    const max = Math.max(min, Math.min(side === 'library' ? 300 : 440, width - (side === 'library' ? right : left) - centerMinimum));
    const moveKey = (event: KeyboardEvent) => {
      const step = event.shiftKey ? 40 : 16;
      const delta = side === 'library' ? step : -step;
      const values: Record<string, number> = { ArrowLeft: actual - delta, ArrowRight: actual + delta, Home: min, End: max };
      if (event.key in values) { event.preventDefault(); resize(side, values[event.key]); }
    };
    const down = (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.focus(); event.currentTarget.setPointerCapture(event.pointerId);
      dragging.current = { side, x: event.clientX, size: actual };
    };
    return <div className="pane-separator" role="separator" tabIndex={0} aria-orientation="vertical"
      aria-label={`Resize ${side === 'library' ? 'panel library' : 'inspector'}`} aria-controls={side === 'library' ? 'library-pane' : 'inspector-pane'}
      aria-valuemin={min} aria-valuemax={Math.round(max)} aria-valuenow={Math.round(actual)} aria-valuetext={`${Math.round(actual)} pixels wide`}
      onKeyDown={moveKey} onDoubleClick={() => setSizes(defaults)} onPointerDown={down}
      onPointerMove={event => { const start = dragging.current; if (start?.side === side) resize(side, start.size + (event.clientX - start.x) * (side === 'library' ? 1 : -1)); }}
      onPointerUp={event => { dragging.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
      onLostPointerCapture={() => { dragging.current = null; }} />;
  }
  return <div ref={grid} className={`editor-grid ${wide ? 'wide' : 'narrow'} ${compact ? 'compact' : ''} ${captions ? '' : 'without-captions'}`}
    data-workspace data-workspace-view={view} style={{ '--library-width': `${left}px`, '--inspector-width': `${right}px`, '--preview-width': `${portrait}px` } as CSSProperties}>
    <div id="library-pane" className="library-pane" hidden={compact && view !== 'panels'}>{library}</div>
    {wide && renderSeparator('library')}
    <div className="preview-pane" hidden={compact && view !== 'preview'}>{preview}</div>
    {captions && <div className="captions-pane">{captions}</div>}
    {wide && renderSeparator('inspector')}
    {wide && <div id="inspector-pane" className="inspector-pane">{inspector}</div>}
    <button className="sr-only reset-layout" type="button" onClick={() => setSizes(defaults)} data-reset-layout={resetKey}>Reset pane sizes</button>
  </div>;
}
