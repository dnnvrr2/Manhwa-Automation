import { useEffect, useRef, useState } from 'react';
import { isPanelQualityJob, type PanelQualityJob, isUpscaylConfig, isUpscaylJob, type UpscaylConfig, type UpscaylJob, type UpscaylRequest } from '../../desktop/upscayl-contracts';
import { Button, Dialog } from './ui';

const labels: Record<string, string> = {
  'digital-art-4x': 'Digital Art', 'high-fidelity-4x': 'High Fidelity', 'remacri-4x': 'Remacri',
  'ultramix-balanced-4x': 'Ultramix Balanced', 'ultrasharp-4x': 'Ultrasharp',
  'upscayl-lite-4x': 'Upscayl Lite', 'upscayl-standard-4x': 'Upscayl Standard',
};

export function PanelUpscayl({ projectId, revision, selected, total, disabled, selectMatches }: {
  projectId: string; revision: number; selected: number[]; total: number; disabled: boolean; selectMatches: (indices: number[]) => void;
}) {
  const [config, setConfig] = useState<UpscaylConfig>();
  const [model, setModel] = useState('digital-art-4x');
  const [scale, setScale] = useState(4);
  const [job, setJob] = useState<UpscaylJob>();
  const [quality, setQuality] = useState<PanelQualityJob>();
  const selectedQualityJob = useRef('');
  const cancelledQualityJob = useRef('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const generation = useRef(0);
  const performRef = useRef<(request: UpscaylRequest) => Promise<void>>(async () => {});
  async function perform(request: UpscaylRequest) {
    if (request.action === 'cancel-quality') cancelledQualityJob.current = request.jobId;
    const current = generation.current;
    setBusy(true); setError('');
    try {
      if (!window.manhwa) throw new Error('Reconnect the desktop app.');
      const result = await window.manhwa.upscaleAction(projectId, revision, request);
      if (generation.current !== current) return;
      if (isUpscaylConfig(result)) {
        setConfig(result);
        setModel(result.models.includes(result.model) ? result.model : result.models.find(m => m.endsWith('-4x')) ?? '');
        setScale(result.scale);
      } else if (isPanelQualityJob(result)) {
        setQuality(result);
        if (result.state === 'ready' && selectedQualityJob.current !== result.jobId && cancelledQualityJob.current !== result.jobId) {
          selectedQualityJob.current = result.jobId;
          if (result.indices.length) selectMatches(result.indices);
        }
      } else if (isUpscaylJob(result)) setJob(result);
      else if (result.kind === 'error') { setError(result.message); if (request.action === 'status') setJob(undefined); if (request.action === 'quality-status') setQuality(undefined); }
    } catch (reason) { if (generation.current === current) { setError(String(reason)); if (request.action === 'status') setJob(undefined); if (request.action === 'quality-status') setQuality(undefined); } }
    finally { if (generation.current === current) setBusy(false); }
  }
  performRef.current = perform;
  useEffect(() => {
    generation.current++; setJob(undefined); setQuality(undefined); setError(''); setBusy(false);
    void performRef.current({ action: 'read' });
    return () => { generation.current++; };
  }, [projectId, revision]);
  useEffect(() => {
    if (job?.state !== 'running') return;
    const timer = setTimeout(() => { void performRef.current({ action: 'status', jobId: job.jobId }); }, 700);
    return () => clearTimeout(timer);
  }, [job]);
  useEffect(() => {
    if (quality?.state !== 'running') return;
    const timer = setTimeout(() => { void performRef.current({ action: 'quality-status', jobId: quality.jobId }); }, 350);
    return () => clearTimeout(timer);
  }, [quality]);
  const locked = disabled || busy || job?.state === 'running' || quality?.state === 'running';
  const usable = config?.available && config.models.includes(model) && model.endsWith('-4x');
  return <><Button variant="quiet" className="upscayl-open" data-open-upscayl aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}>Upscayl{job?.state === 'running' ? ` ${job.completed}/${job.total}` : '…'}</Button>
    {open && <Dialog title="Upscayl panels" close={() => setOpen(false)}><section className="panel-upscayl" data-panel-upscayl>
    <div className="upscayl-body">
      <p className="hint">Upscale selected panels or the whole chapter. Apply the results to use them in preview and export. Originals stay intact; Undo restores the previous images. Editing or closing discards unfinished work.</p>
      <section className="panel-quality-scan" aria-label="Find low-quality panels">
        <Button variant="secondary" data-scan-panel-quality disabled={locked || !total} onClick={() => { setJob(undefined); void perform({ action: 'scan-quality' }); }}>Find and select low-quality panels</Button>
        <p className="hint">Checks resolution against your video size and looks for strong blur in the current images and crops. Suggestions are estimates; review before upscaling.</p>
        {quality && <div data-panel-quality-state={quality.state} role={quality.state === 'error' ? 'alert' : 'status'}>
          <p>{quality.message}</p>
          {quality.state === 'running' && <><progress value={quality.completed} max={quality.total} aria-label="Image quality scan progress" /><Button variant="secondary" disabled={disabled} onClick={() => void perform({ action: 'cancel-quality', jobId: quality.jobId })}>Cancel scan</Button></>}
          {quality.state === 'ready' && quality.indices.length > 0 && <Button variant="quiet" data-review-quality-selection onClick={() => setOpen(false)}>Review {selected.length} selected panels</Button>}
        </div>}
      </section>
      <div className="upscayl-settings">
        <label>Model<select data-upscayl-model value={model} disabled={locked || !config?.models.length} onChange={event => setModel(event.target.value)}>
          {config?.models.filter(m => m.endsWith('-4x')).map(name => <option key={name} value={name}>{labels[name] ?? name}</option>)}
        </select></label>
        <label>Scale<select data-upscayl-scale value={scale} disabled={locked} onChange={event => setScale(Number(event.target.value))}>
          {[2,3,4].map(value => <option key={value} value={value}>{value}×</option>)}
        </select></label>
      </div>
      <div className="panel-tool-actions">
        <Button variant="secondary" data-upscayl-selected disabled={locked || !usable || !selected.length} onClick={() => void perform({ action: 'start', selection: selected, model, scale })}>Upscayl {selected.length === 1 ? 'selected panel' : `${selected.length} selected`}</Button>
        <Button variant="secondary" data-upscayl-all disabled={locked || !usable || !total} onClick={() => void perform({ action: 'start', selection: 'all', model, scale })}>Upscayl all ({total})</Button>
      </div>
      <details className="upscayl-path-settings"><summary>Settings</summary>
        <p className="hint">Choose the Upscayl engine and the folder containing model .bin and .param pairs. Model and scale are remembered after starting a job.</p>
        <label>Engine<input aria-label="Upscayl engine path" value={config?.executable ?? ''} readOnly /></label>
        <Button variant="quiet" disabled={locked} onClick={() => void perform({ action: 'choose-engine' })}>Locate Upscayl engine…</Button>
        <label>Models folder<input aria-label="Upscayl models folder" value={config?.modelsPath ?? ''} readOnly /></label>
        <Button variant="quiet" disabled={locked} onClick={() => void perform({ action: 'choose-models' })}>Choose models folder…</Button>
      </details>
      {config && !config.available && <p role="status">Locate your Upscayl engine and models in Settings to get started.</p>}
      {error && <p role="alert" data-upscayl-error>{error}</p>}
      {job && <div data-upscayl-state={job.state} role={job.state === 'error' ? 'alert' : 'status'}>
        <p>{job.message}</p>
        {job.state === 'running' && <><progress value={job.completed} max={job.total} aria-label="Upscayl progress" /><Button variant="secondary" data-upscayl-cancel disabled={disabled} onClick={() => void perform({ action: 'cancel', jobId: job.jobId })}>Cancel Upscayl</Button></>}
        {job.state === 'ready' && <Button data-upscayl-apply disabled={disabled || busy} onClick={() => void perform({ action: 'apply', jobId: job.jobId })}>Apply upscaled panels</Button>}
      </div>}
    </div>
  </section></Dialog>}</>;
}
