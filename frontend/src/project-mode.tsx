import { useState } from 'react';
import type { ImageVideoSettings } from '../../desktop/contracts';
import { Button, Dialog } from './ui';

export function ProjectModeDialog({ name, busy, error, choose, close }: {
  name: string; busy: boolean; error: string; choose: (mode: ImageVideoSettings['mode'], resolution: [number, number]) => void; close: () => void;
}) {
  const [mode, setMode] = useState<ImageVideoSettings['mode']>('narrated');
  const [ratio, setRatio] = useState('1080x1920');
  return <Dialog title="Choose project mode" busy={busy} close={close}>
    <form data-project-mode-dialog onSubmit={event => { event.preventDefault(); choose(mode, ratio.split('x').map(Number) as [number, number]); }}>
      <p>How would you like to create <strong>{name}</strong>?</p>
      <div className="project-mode-options" role="group" aria-label="Project mode">
        <button type="button" data-project-mode="narrated" disabled={busy} aria-pressed={mode === 'narrated'} onClick={() => setMode('narrated')}>
          <strong>Narrated story</strong><span>Panels, narration, script, motion, and captions.</span>
        </button>
        <button type="button" data-project-mode="images" disabled={busy} aria-pressed={mode === 'images'} onClick={() => setMode('images')}>
          <strong>Images only</strong><span>Full-frame images with a turbulent overlay. Set the timing, wave effect, and aspect ratio.</span>
        </button>
      </div>
      {mode === 'images' && <label className="project-mode-ratio">Aspect ratio<select data-project-mode-ratio value={ratio} disabled={busy} onChange={e => setRatio(e.target.value)}>
        <option value="1080x1920">9:16 - Portrait</option><option value="1080x1350">4:5 - Portrait</option><option value="1080x1080">1:1 - Square</option>
      </select></label>}
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions"><Button type="submit" data-project-mode-continue disabled={busy}>{busy ? 'Preparing project...' : 'Continue'}</Button></div>
    </form>
  </Dialog>;
}
