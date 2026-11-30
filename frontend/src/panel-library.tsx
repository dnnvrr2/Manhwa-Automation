import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from './ui';
import { PanelTools } from './panel-tools';
import type { ReactNode } from 'react';
import type { PanelInfo } from '../../desktop/contracts';

const ROW_HEIGHT = 104;
const OVERSCAN = 3;

function Thumbnail({ panel }: { panel: PanelInfo }) {
  const [failed, setFailed] = useState(false);
  return <div className="thumbnail" aria-hidden="true">{panel.thumbnailUrl && !failed
    ? <img src={panel.thumbnailUrl} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
    : <span>{panel.mediaUrl && !failed ? '…' : 'No image'}</span>}</div>;
}

export function PanelLibrary({ total, selected, selection, busy, revision, panels, ensure, onSelect, onMove, selectAll, importImages, onRemove, actions, upscayl, edit, selectOne }: {
  total: number; selected: number; panels: Map<number, PanelInfo>;
  selection: number[]; busy: boolean; revision: number;
  ensure: (start: number, end: number) => void; onSelect: (index: number, modifiers?: { toggle?: boolean; range?: boolean }) => void;
  importImages: (files?: File[]) => void; onRemove: () => void;
  onMove: (indices: number[], to: number) => void; selectAll: () => void;
  actions?: ReactNode; upscayl?: ReactNode; edit: (edit: import('../../desktop/contracts').PanelEdit) => void; selectOne: () => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(400);
  const dragging = useRef<{ indices: number[]; revision: number } | null>(null);
  const [fileHover, setFileHover] = useState(false);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const end = Math.min(total, Math.ceil((scrollTop + height) / ROW_HEIGHT) + OVERSCAN);

  useEffect(() => {
    const element = viewport.current!;
    const observer = new ResizeObserver(entries => setHeight(entries[0].contentRect.height));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => { ensure(start, end); }, [start, end, panels, ensure]);
  useEffect(() => {
    const element = viewport.current!;
    if (selected * ROW_HEIGHT < element.scrollTop) element.scrollTop = selected * ROW_HEIGHT;
    else if ((selected + 1) * ROW_HEIGHT > element.scrollTop + element.clientHeight)
      element.scrollTop = (selected + 1) * ROW_HEIGHT - element.clientHeight;
  }, [selected]);

  function select(index: number, modifiers?: { toggle?: boolean; range?: boolean }) {
    const element = viewport.current!;
    onSelect(index, modifiers); element.focus({ preventScroll: true });
    if (index * ROW_HEIGHT < element.scrollTop) element.scrollTop = index * ROW_HEIGHT;
    else if ((index + 1) * ROW_HEIGHT > element.scrollTop + element.clientHeight)
      element.scrollTop = (index + 1) * ROW_HEIGHT - element.clientHeight;
  }
  function navigate(event: KeyboardEvent) {
    if (event.key === 'Delete' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
      event.preventDefault(); event.stopPropagation();
      if (!busy && selection.length && !event.repeat) onRemove();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') { event.preventDefault(); selectAll(); return; }
    if ((event.ctrlKey || event.metaKey) && event.key === ' ' && total) { event.preventDefault(); event.stopPropagation(); select(selected, { toggle: true }); return; }
    const count = Math.max(1, Math.floor(height / ROW_HEIGHT));
    const choices: Record<string, number> = { ArrowDown: selected + 1, ArrowUp: selected - 1,
      Home: 0, End: total - 1, PageDown: selected + count, PageUp: selected - count };
    if (event.key in choices && total > 0) { event.preventDefault(); select(Math.max(0, Math.min(total - 1, choices[event.key])), { range: event.shiftKey }); }
  }

  return <section className={`panel-library ${fileHover && !busy ? 'file-drop-active' : ''}`} aria-labelledby="panels-title"
    onDragOverCapture={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = busy ? 'none' : 'copy'; if (!busy) setFileHover(true); } }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFileHover(false); }}
    onDropCapture={event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault(); event.stopPropagation(); setFileHover(false);
      if (!busy && event.dataTransfer.files.length) importImages(Array.from(event.dataTransfer.files));
    }}>
    <div className="section-heading"><h2 id="panels-title">Panels</h2><div className="panel-heading-actions">{upscayl}<span className="count">{total}</span></div></div>
    <PanelTools total={total} selected={selection} busy={busy} edit={edit} selectAll={selectAll} selectOne={selectOne} copies={actions} />
    <Button variant="quiet" className="image-drop-hint" data-import-panels disabled={busy} onClick={() => importImages()}>Drop images here or browse</Button>
    <p className="library-hint" id="library-help">Ctrl-click: select | Shift: range | Delete: remove</p>
    <div ref={viewport} className="library-scroll" data-panel-library role="listbox" tabIndex={0}
      aria-labelledby="panels-title" aria-describedby="library-help"
      aria-multiselectable="true"
      aria-activedescendant={total > 0 && selected >= start && selected < end ? `panel-option-${selected}` : undefined}
      onKeyDown={navigate} onScroll={event => setScrollTop(event.currentTarget.scrollTop)}>
      {total === 0 ? <p className="empty-library">Drop PNG, JPEG, or WebP images here.</p> :
        <div className="virtual-rows" style={{ height: total * ROW_HEIGHT }}>
          {Array.from({ length: end - start }, (_, i) => i + start).map(index => {
            const panel = panels.get(index);
            return <div key={index} id={`panel-option-${index}`} data-panel-index={index}
              className={`panel-row ${selection.includes(index) ? 'selected' : ''} ${dropTarget === index ? 'drop-target' : ''}`} role="option"
              aria-selected={selection.includes(index)} aria-posinset={index + 1} aria-setsize={total}
              draggable={!busy} onDragStart={event => {
                const indices = selection.includes(index) ? selection : [index];
                if (!selection.includes(index)) onSelect(index);
                dragging.current = { indices, revision }; event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('application/x-manhwa-panels', 'selected panels');
              }} onDragOver={event => { if (!busy && dragging.current?.revision === revision) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDropTarget(index); } }}
              onDrop={event => { event.preventDefault(); const d = dragging.current; dragging.current = null; setDropTarget(null);
                if (!busy && d?.revision === revision) onMove(d.indices, index - d.indices.filter(i => i < index).length); }}
              onDragEnd={() => { dragging.current = null; setDropTarget(null); }}
              onClick={event => select(index, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey })} style={{ top: index * ROW_HEIGHT, height: ROW_HEIGHT }}>
              {panel ? <Thumbnail key={panel.thumbnailUrl} panel={panel} /> : <div className="thumbnail" aria-hidden="true">…</div>}
              <div className="panel-row-text"><span className="panel-number">Panel {String(index + 1).padStart(2, '0')}</span>
                <strong title={panel?.label}>{panel?.label ?? 'Loading panel…'}</strong>
                <span className={panel?.issue ? 'panel-warning' : 'panel-excerpt'}>
                  {panel?.issue ? !panel.mediaUrl ? 'Image unavailable' : 'Check source files' : panel?.narration || 'No script paragraph'}</span>
              </div>
            </div>;
          })}
        </div>}
    </div>
  </section>;
}
