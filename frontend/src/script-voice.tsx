import { useAutoApply } from './auto-apply';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { isStoryPage, isStoryRequest, isStoryResult, isTranscriptionJob, type ProjectSummary, type StoryPage, type StoryRequest, type StoryResult, type TranscriptionJob } from '../../desktop/contracts';
import { Button, Notice } from './ui';

const clock = (value: number) => `${Math.floor(value / 60)}:${(value % 60).toFixed(1).padStart(4, '0')}`;

export function ScriptVoice({ project, active, disabled, busy, action, draftChanged, play, playbackReady, jump, importAudioRef }: {
  importAudioRef?: Ref<() => void>;
  project: ProjectSummary; active: boolean; disabled: boolean; busy: boolean; action: (request: StoryRequest) => Promise<StoryResult>;
  draftChanged: (dirty: boolean) => void; play: (start: number, end: number) => Promise<void>; playbackReady: boolean; jump: (index: number) => void;
}) {
  const [page, setPage] = useState<StoryPage>();
  const [offset, setOffset] = useState(0);
  const [reviewOffset, setReviewOffset] = useState(0);
  const [value, setValue] = useState('');
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [job, setJob] = useState<TranscriptionJob>();
  const [notice, setNotice] = useState('');
  const previousRevision = useRef(project.revision);
  const editor = useRef<HTMLTextAreaElement>(null);
  const running = job?.state === 'preparing' || job?.state === 'transcribing';
  const currentPage = page?.revision === project.revision;
  const importingAudio = useRef(false);
  const [autoTranscribe, setAutoTranscribe] = useState<{ projectId: string; revision: number }>();

  useImperativeHandle(importAudioRef, () => () => {
    if (disabled || busy || dirty || running || importingAudio.current || autoTranscribe) return;
    importingAudio.current = true;
    void perform({ action: 'import-audio' }, true).finally(() => { importingAudio.current = false; });
  });

  // Import changes the revision. Start with the refreshed action so the job
  // belongs to the imported recording, and never start after picker cancellation.
  useEffect(() => {
    if (!autoTranscribe || disabled || busy) return;
    setAutoTranscribe(undefined);
    if (autoTranscribe.projectId === project.projectId && autoTranscribe.revision === project.revision) void perform({ action: 'start' });
  }, [autoTranscribe, project.projectId, project.revision, disabled, busy]);

  function markDraft(next: boolean) {
    if (next === dirtyRef.current) return;
    dirtyRef.current = next; setDirty(next); draftChanged(next);
    void window.manhwa?.storyAction(project.projectId, project.revision, { action: 'draft', dirty: next }).catch(reason => setError(String(reason)));
  }

  useEffect(() => {
    if (!dirty) return;
    const pending: StoryRequest | undefined = page ? { action: 'replace', offset: page.offset, length: page.length, text: value } : undefined;
    void window.manhwa?.storyAction(project.projectId, project.revision, { action: 'draft', dirty: true, pending: isStoryRequest(pending) && pending.action === 'replace' ? pending : null }).catch(reason => setError(String(reason)));
  }, [dirty, value, page?.offset, page?.length]);

  useEffect(() => {
    if (previousRevision.current !== project.revision) {
      if (job && ['preparing', 'transcribing', 'ready'].includes(job.state)) setNotice('The project changed. The older transcription was cancelled; start again for this version.');
      setJob(undefined); setReviewOffset(0); previousRevision.current = project.revision;
    }
  }, [project.revision]);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    setLoading(true); setError('');
    action({ action: 'read', offset, mismatchOffset: reviewOffset }).then(result => {
      if (!alive) return;
      if (!isStoryPage(result)) { if (result.kind === 'error') throw new Error(result.message); throw new Error('Script data could not be loaded.'); }
      if (result.projectId !== project.projectId || result.revision !== project.revision) throw new Error('The script changed. Refresh and retry.');
      setPage(result);
      if (!dirtyRef.current) setValue(result.text);
    }).catch(reason => { if (alive) { setError(String(reason).replace(/^Error: /, '')); setPage(undefined); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [project.projectId, project.revision, offset, reviewOffset, refresh, active]);

  useEffect(() => {
    if (!running || !job) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const result = await action({ action: 'status', jobId: job.jobId });
      if (!alive) return;
      if (isTranscriptionJob(result) && result.projectId === project.projectId && result.revision === project.revision && result.jobId === job.jobId) {
        setJob(result);
        if (result.state === 'preparing' || result.state === 'transcribing') timer = setTimeout(poll, 750);
      } else { setJob(undefined); setError(result.kind === 'error' ? result.message : 'Transcription changed. Start it again.'); }
    };
    timer = setTimeout(poll, 750);
    return () => { alive = false; clearTimeout(timer); };
  }, [job?.jobId, running, project.projectId, project.revision]);

  async function perform(request: StoryRequest, transcribeImportedAudio = false) {
    setError('');
    let result: StoryResult;
    try { result = await action(request); } catch (reason) { setError(String(reason)); return; }
    if (!isStoryResult(result)) { setError('The desktop returned invalid script data. Retry the action.'); return; }
    if (result.kind === 'error') { setError(result.message); return; }
    if (isTranscriptionJob(result)) { setJob(result); setNotice(''); }
    else if (result.kind === 'opened') {
      if (transcribeImportedAudio && result.project.projectId === project.projectId && result.project.revision !== project.revision) {
        setAutoTranscribe({ projectId: result.project.projectId, revision: result.project.revision });
      }
      if (request.action === 'replace') { dirtyRef.current = false; setDirty(false); draftChanged(false); }
      if (request.action === 'apply') { setJob(undefined); setNotice('Transcription applied. Review differences below before exporting.'); }
      if (request.action === 'import-script' || request.action === 'import-audio' || request.action === 'import-transcript') setOffset(0);
      setReviewOffset(0); setRefresh(v => v + 1);
    }
  }

  useAutoApply(value, project.revision, dirty && !!page && page.revision === project.revision && Array.from(value).length <= 4000 && !disabled && !busy && !running && !loading,
    () => perform({ action: 'replace', offset: page!.offset, length: page!.length, text: value }));
  const applyingJob = useRef('');
  useEffect(() => {
    if (job?.state !== 'ready' || disabled || busy || dirty || applyingJob.current === job.jobId) return;
    applyingJob.current = job.jobId;
    void perform({ action: 'apply', jobId: job.jobId }).catch(reason => setError(String(reason)));
  }, [job?.state, job?.jobId, disabled, busy, dirty]);

  const pageDisabled = disabled || loading || !currentPage;
  return <div className="script-voice" data-script-workspace>
    {error && <Notice title="Script action could not finish" tone="error" action={<Button variant="secondary" onClick={() => { setOffset(0); setReviewOffset(0); setRefresh(v => v + 1); }}>Refresh script</Button>}><p data-script-error>{error}</p><p>Keep your draft, check the source file or local runtime, and retry.</p></Notice>}
    {notice && <p role="status">{notice}</p>}
    <div className="script-columns">
      <section className="story-card" aria-labelledby="script-heading">
        <div className="story-heading"><h3 id="script-heading">Script</h3><Button variant="secondary" data-import-script disabled={disabled || dirty || running} onClick={() => perform({ action: 'import-script' })}>Import .txt</Button></div>
        <p className="hint">One paragraph per line. Changes automatically sync captions and panel timing.</p>
        <div className="story-counts" role="status" data-script-counts>{page ? `${page.paragraphCount} paragraphs · ${project.panelCount} panels · ${page.wordCount} recognized words` : 'Loading script…'}</div>
        {page && page.paragraphCount !== project.panelCount && <p className="story-warning">Paragraph and panel counts differ. Add or remove paragraphs or panels to match; panels without a passage receive no aligned timing.</p>}
        <label className="script-label" htmlFor="script-editor">{page && page.total > 4000 ? `Script characters ${page.offset + 1}–${page.offset + page.length} of ${page.total}` : 'Narration script'}</label>
        <textarea id="script-editor" data-script-editor ref={editor} rows={10} value={value} disabled={pageDisabled} spellCheck
          aria-describedby="script-draft-state" onChange={event => { setValue(event.target.value); markDraft(event.target.value !== page?.text); }} />
        <p id="script-draft-state" data-script-draft role="status">{dirty ? 'Syncing script?' : 'Script synced. Changes can be undone.'} {Array.from(value).length}/4,000 characters in this page.</p>
        {page && page.total > 4000 && <div className="story-actions" aria-label="Script pages"><Button variant="quiet" disabled={pageDisabled || dirty || offset === 0} onClick={() => setOffset(Math.max(0, offset - 4000))}>Previous script page</Button>
          <Button variant="quiet" disabled={pageDisabled || dirty || offset + page.length >= page.total} onClick={() => setOffset(offset + page.length)}>Next script page</Button></div>}
      </section>
      <section className="story-card" aria-labelledby="voice-heading">
        <div className="story-heading"><h3 id="voice-heading">Local transcription</h3><Button variant="secondary" data-import-narration disabled={disabled || dirty || running} onClick={() => perform({ action: 'import-audio' })}>Import narration</Button></div>
        <p data-narration-name>{page?.narration || 'Choose narration audio to begin.'}</p>
        <Button variant="secondary" data-import-transcript disabled={disabled || dirty || running} onClick={() => perform({ action: 'import-transcript' })}>Import ElevenLabs JSON</Button>
        <p className="hint">Use JSON containing segments and word timestamps. Import replaces recognition, clears existing audio cuts, and realigns the script and panels. Undo restores the previous transcript.</p>
        <p className="hint">Replacing narration clears its old transcript, cuts, captions, and panel timing. Undo restores them.</p>
        <p>Phonon 2 runs locally. Its first run may download a model and needs internet access. Recognition time varies, so progress shows the current step.</p>
        {page && !page.transcriptionAvailable && <p className="story-warning" data-runtime-unavailable>Fermion CLI is unavailable. Install the project runtime and restart the app. You can still edit scripts and review existing transcripts.</p>}
        {page?.narration && !page.audioAvailable && <p className="story-warning">Narration is missing. Restore its audio file or import another recording.</p>}
        <div className="story-actions"><Button data-start-transcription disabled={pageDisabled || dirty || running || job?.state === 'ready' || !page?.audioAvailable || !page.transcriptionAvailable} onClick={() => perform({ action: 'start' })}>{job?.state === 'error' || job?.state === 'cancelled' ? 'Retry transcription' : 'Transcribe narration'}</Button>
          {(running || job?.state === 'ready') && <Button variant="secondary" data-cancel-transcription disabled={disabled} onClick={() => job && perform({ action: 'cancel', jobId: job.jobId })}>{running ? 'Cancel transcription' : 'Discard result'}</Button>}</div>
        {job && <div className="transcription-progress" data-transcription-state={job.state} role={job.state === 'error' ? 'alert' : 'status'}>{running && <progress aria-label="Local transcription is running" />}<p>{job.message}</p>
          {job.state === 'ready' && <p>Syncing transcription?</p>}</div>}
      </section>
    </div>
    <section className="story-card" aria-labelledby="review-heading"><div className="story-heading"><h3 id="review-heading">Review script against recognized speech</h3><span data-mismatch-count>{page?.mismatchTotal ?? 0} differences</span></div>
      <p className="hint">Compare the original recognition with the applied script. Case and punctuation are ignored. Playback follows saved cuts and speed.</p>
      {!page?.wordCount ? <p>Transcribe narration to compare words and align panel passages.</p> : !page.paragraphCount ? <p>Import or write a script to compare it with recognized speech.</p> : !page.mismatchTotal ? <p data-review-match>The script matches recognized speech.</p> : <>
        <div className="mismatch-list">{page.mismatches.map(item => <article className="mismatch" key={item.index} data-mismatch-index={item.index}>
          <div className="story-heading"><strong>{item.index + 1}. {item.kind}</strong><span>{clock(item.start)}–{clock(item.end)}{item.panelIndex >= 0 ? ` · Panel ${item.panelIndex + 1}` : ''}</span></div>
          <div className="mismatch-columns"><div><h4>Applied script</h4><p>{item.script || 'No script words here.'}</p></div><div><h4>Recognized speech</h4><p>{item.recognized || 'No recognized words here.'}</p></div></div>
          {item.excerpt && <p className="hint">Showing an excerpt. Open the script page to review the full passage.</p>}
          <div className="story-actions"><Button variant="secondary" data-play-passage disabled={!playbackReady || pageDisabled || item.end <= item.start} onClick={() => { void play(Math.max(0, item.start - .2), item.end + .2); }}>Play passage</Button>
            {item.panelIndex >= 0 && <Button variant="quiet" data-jump-panel disabled={pageDisabled} onClick={() => jump(item.panelIndex)}>Go to panel</Button>}
            <Button variant="quiet" disabled={disabled || dirty} onClick={() => { setOffset(Math.floor(item.scriptOffset / 4000) * 4000); setTimeout(() => editor.current?.focus(), 0); }}>Open script page</Button></div>
          {item.end <= item.start && <p className="story-warning">This passage has no spoken timing. Check the recording and transcribe again before export.</p>}
        </article>)}</div>
        <div className="story-actions" aria-label="Review pages"><Button variant="quiet" disabled={loading || dirty || !reviewOffset} onClick={() => setReviewOffset(Math.max(0, reviewOffset - 5))}>Previous differences</Button>
          <Button variant="quiet" disabled={loading || dirty || reviewOffset + page.mismatches.length >= page.mismatchTotal} onClick={() => setReviewOffset(reviewOffset + page.mismatches.length)}>Next differences</Button></div>
      </>}
    </section>
  </div>;
}
