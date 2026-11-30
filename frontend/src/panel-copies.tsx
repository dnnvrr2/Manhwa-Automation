import { useEffect, useRef, useState } from 'react';
import { isPanelCopyResult, type PanelCopyJob, type PanelCopyRequest, type PanelCopyResult } from '../../desktop/contracts';
import { Button } from './ui';

export function PanelCopies({ projectId, revision, total, disabled, action }: {
  projectId: string; revision: number; total: number; disabled: boolean; action: (request: PanelCopyRequest) => Promise<PanelCopyResult>;
}) {
  const [job, setJob] = useState<PanelCopyJob>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  useEffect(() => { generation.current++; setJob(undefined); setError(''); setBusy(false); }, [projectId, revision]);
  async function perform(request: PanelCopyRequest) {
    const current = generation.current;
    setBusy(true); setError('');
    try {
      const result = await action(request);
      if (generation.current !== current) return;
      if (!isPanelCopyResult(result)) throw new Error('The desktop returned invalid copy information.');
      if (result.kind === 'error') setError(result.message);
      else if (result.kind === 'panel-copy-job') setJob(result);
    } catch (reason) { if (generation.current === current) setError(String(reason)); }
    finally { if (generation.current === current) setBusy(false); }
  }
  useEffect(() => {
    if (job?.state !== 'copying') return;
    let active = true;
    const current = generation.current;
    const timer = setTimeout(() => {
      void action({ action: 'status', jobId: job.jobId }).then(result => {
        if (!active || generation.current !== current) return;
        if (isPanelCopyResult(result) && result.kind === 'panel-copy-job') setJob(result);
        else if (result.kind === 'error') { setError(result.message); setJob(undefined); }
      }).catch(reason => { if (active && generation.current === current) { setError(String(reason)); setJob(undefined); } });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [job, action]);
  return <section className="story-card" aria-labelledby="panel-copy-heading" data-panel-copies>
    <div className="story-heading"><h3 id="panel-copy-heading">Numbered panel copies</h3><Button variant="secondary" data-copy-panels disabled={disabled || busy || job?.state === 'copying' || total < 1 || total > 500} onClick={() => { void perform({ action: 'start' }); }}>Create numbered copies…</Button></div>
    <p className="hint">Copy all {total} current panel images, including applied crops, as 001, 002, … in panel order inside a new folder. Original files and project references stay intact. Up to 500 panels / 2 GiB. Editing or closing cancels an unfinished copy.</p>
    {error && <p role="alert" data-copy-error>{error} Originals remain intact; check the destination and sources, then retry.</p>}
    {job && <div data-copy-state={job.state} role={job.state === 'error' ? 'alert' : 'status'}><p>{job.message}</p>
      {job.state === 'copying' && <><progress max={job.total} value={job.completed} aria-label="Numbered panel copy progress" /><Button data-cancel-panel-copy variant="secondary" disabled={busy} onClick={() => { void perform({ action: 'cancel', jobId: job.jobId }); }}>Cancel copy</Button></>}
      {job.state === 'ready' && <div className="panel-tool-actions"><span>{job.total} numbered images · {job.folderName}</span><Button data-open-panel-copies variant="secondary" disabled={busy || disabled} onClick={() => { void perform({ action: 'open-folder', jobId: job.jobId }); }}>Open copies folder</Button></div>}
    </div>}
  </section>;
}
