import { useEffect, useRef, useState } from 'react';
import type { CropRect, PanelInfo, PanelEdit, ProjectSummary } from '../../desktop/contracts';
import { isCropRect } from '../../desktop/contracts';
import { Button, Dialog } from './ui';

const bound = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export function CropEditor({ panel, project, busy, apply, close }: {
  panel: PanelInfo; project: ProjectSummary; busy: boolean; apply: (edit: PanelEdit) => Promise<boolean>; close: () => void;
}) {
  const [source, setSource] = useState<string>();
  const [error, setError] = useState('');
  const [size, setSize] = useState<[number, number]>([1, 1]);
  const [loaded, setLoaded] = useState(false);
  const [rect, setRect] = useState<CropRect>(panel.cropRect ?? [0, 0, 1, 1]);
  const [locked, setLocked] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: 'draw' | 'move' | 'resize'; x: number; y: number; rect: CropRect } | undefined>(undefined);
  useEffect(() => {
    let active = true;
    window.manhwa?.getPanelSource(project.projectId, project.revision, panel.index).then(url => {
      if (!active) return;
      if (!url || !/^manhwa-media:\/\/project\/[a-f0-9-]{36}\/preview$/.test(url)) throw new Error('Restore the original source image, then reload to crop it.');
      setSource(url);
    }).catch(reason => { if (active) setError(String(reason)); });
    return () => { active = false; };
  }, [project.projectId, project.revision, panel.index]);
  const ratio = (9 / 16) * size[1] / size[0];
  function fit(value: CropRect, lock = locked): CropRect {
    let [x, y, w, h] = value;
    w = bound(w, 1 / size[0], 1); h = bound(h, 1 / size[1], 1);
    if (lock) {
      if (w / h > ratio) w = h * ratio; else h = w / ratio;
    }
    return [bound(x, 0, 1 - w), bound(y, 0, 1 - h), w, h];
  }
  function point(event: { clientX: number; clientY: number }) {
    const box = canvas.current!.getBoundingClientRect();
    return [bound((event.clientX - box.left) / box.width, 0, 1), bound((event.clientY - box.top) / box.height, 0, 1)];
  }
  function field(index: number, value: number) {
    if (!Number.isFinite(value)) return;
    const next = [...rect] as CropRect; next[index] = value / 100;
    if (locked && index === 2) next[3] = next[2] / ratio;
    if (locked && index === 3) next[2] = next[3] * ratio;
    setRect(fit(next));
  }
  return <Dialog title={`Crop panel ${panel.index + 1}`} busy={busy} close={close}>
    <p>Draw a crop, drag it to move, or drag its corner to resize. Arrow keys move the focused crop. Percent fields give precise control. Your original stays intact.</p>
    {error && <p role="alert" data-crop-error>{error}</p>}
    {!loaded && !error && <p role="status">Loading original image…</p>}
    <div className="crop-canvas-wrap"><div className="crop-canvas" ref={canvas} data-crop-canvas
      onPointerDown={event => {
        if (!loaded || busy || event.button !== 0) return;
        event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
        const [x, y] = point(event);
        const target = event.target as HTMLElement;
        const mode = target.hasAttribute('data-crop-handle') ? 'resize' : target.closest('[data-crop-box]') ? 'move' : 'draw';
        drag.current = { mode, x, y, rect }; canvas.current?.querySelector<HTMLElement>('[data-crop-box]')?.focus();
      }} onPointerMove={event => {
        const d = drag.current; if (!d || busy) return;
        const [x, y] = point(event);
        if (d.mode === 'move') setRect(fit([d.rect[0] + x - d.x, d.rect[1] + y - d.y, d.rect[2], d.rect[3]]));
        else {
          const left = d.mode === 'draw' ? Math.min(d.x, x) : d.rect[0];
          const top = d.mode === 'draw' ? Math.min(d.y, y) : d.rect[1];
          setRect(fit([left, top, Math.abs(x - (d.mode === 'draw' ? d.x : left)), Math.abs(y - (d.mode === 'draw' ? d.y : top))]));
        }
      }} onPointerUp={() => { drag.current = undefined; }} onPointerCancel={() => { drag.current = undefined; }}>
      {source && <img src={source} alt={`Original panel ${panel.index + 1}`} draggable={false} data-crop-original
        onLoad={event => { setSize([event.currentTarget.naturalWidth, event.currentTarget.naturalHeight]); setLoaded(true); }}
        onError={() => setError('The original image cannot be decoded. Restore a valid PNG, JPEG, or WebP image and reload.')} />}
      {loaded && <div className="crop-box" data-crop-box tabIndex={0} role="group" aria-label="Crop rectangle; arrow keys move it"
        style={{ left: `${rect[0] * 100}%`, top: `${rect[1] * 100}%`, width: `${rect[2] * 100}%`, height: `${rect[3] * 100}%` }}
        onKeyDown={event => {
          if (busy || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
          event.preventDefault(); const step = event.shiftKey ? .05 : .01;
          setRect(fit([rect[0] + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0),
            rect[1] + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0), rect[2], rect[3]]));
        }}><span className="crop-handle" data-crop-handle aria-hidden="true" /></div>}
    </div></div>
    <label className="check-field"><input type="checkbox" data-crop-lock checked={locked} disabled={busy || !loaded}
      onChange={event => { const lock = event.target.checked; setLocked(lock); setRect(fit(rect, lock)); }} />Lock to 9:16</label>
    <div className="crop-fields">{['Left', 'Top', 'Width', 'Height'].map((label, index) => <label key={label}>{label} (%)
      <input type="number" min={index < 2 ? 0 : .001} max={100} step={.1} data-crop-field={index}
        value={Number((rect[index] * 100).toFixed(3))} disabled={busy || !loaded} onChange={event => field(index, event.currentTarget.valueAsNumber)} /></label>)}</div>
    <p className="hint">Selected area: {Math.max(1, Math.round(rect[2] * size[0]))} × {Math.max(1, Math.round(rect[3] * size[1]))} pixels. Separate PNG crops stay beside the project in .manhwa-crops; keep that folder when moving projects.</p>
    <div className="dialog-actions"><Button variant="secondary" disabled={busy || !loaded} onClick={() => { setLocked(false); setRect([0, 0, 1, 1]); }}>Full image</Button>
      <Button variant="secondary" disabled={busy} onClick={close}>Cancel</Button>
      <Button data-apply-crop disabled={busy || !loaded || !isCropRect(rect)} onClick={async () => {
        setError(''); if (await apply({ command: 'panel.crop', changes: { index: panel.index, rect } })) close(); else setError('Crop could not be saved. Review the project error and retry.');
      }}>{busy ? 'Saving crop…' : 'Apply crop'}</Button></div>
  </Dialog>;
}
