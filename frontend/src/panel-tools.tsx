import { useState } from 'react';
import type { ReactNode } from 'react';
import type { PanelEdit } from '../../desktop/contracts';
import { Button } from './ui';

export function PanelTools({ total, selected, busy, edit, selectAll, selectOne, copies }: {
  total: number; selected: number[]; busy: boolean; edit: (edit: PanelEdit) => void;
  selectAll: () => void; selectOne: () => void;
  copies?: ReactNode;
}) {
  const [position, setPosition] = useState('1');
  const count = selected.length;
  const first = selected[0] ?? 0;
  const last = selected[count - 1] ?? 0;
  const move = (to: number) => edit({ command: 'panel.organize', changes: { indices: selected, action: 'move', to } });
  return <details className="panel-organize panel-list-actions"><summary>Panel actions · {count} selected</summary><div className="panel-tool-actions">
      <span data-selected-count role="status">{count} selected</span>
      <Button variant="secondary" data-move-earlier disabled={busy || !count || first === 0} onClick={() => move(first - 1)}>Earlier</Button>
      <Button variant="secondary" data-move-later disabled={busy || !count || last === total - 1} onClick={() => move(Math.min(total - count, last - count + 2))}>Later</Button>
      <Button variant="secondary" data-duplicate-panels disabled={busy || !count} onClick={() => edit({ command: 'panel.organize', changes: { indices: selected, action: 'duplicate' } })}>Duplicate</Button>

      <Button variant="secondary" data-reverse-panels disabled={busy || total < 2} onClick={() => edit({ command: 'panel.order', changes: { action: 'reverse' } })}>Reverse all</Button>
      <Button variant="secondary" data-original-order disabled={busy || total < 2} onClick={() => edit({ command: 'panel.order', changes: { action: 'original' } })}>Original filename order</Button>
      <Button variant="quiet" disabled={busy || !total || total > 1000} onClick={selectAll}>Select all</Button>
      <Button variant="quiet" disabled={busy || count <= 1} onClick={selectOne}>Select current only</Button>
      <form onSubmit={event => { event.preventDefault(); const to = Number(position) - 1; if (Number.isInteger(to) && to >= 0 && to <= total - count) move(to); }}>
        <label>Move selection to position<input data-move-position type="number" min={1} max={Math.max(1, total - count + 1)} step={1} value={position} disabled={busy || !count} onChange={event => setPosition(event.target.value)} /></label>
        <Button variant="secondary" type="submit" disabled={busy || !count}>Move</Button></form></div>
      {copies}
    </details>;
}
