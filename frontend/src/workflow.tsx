import { useRef, type KeyboardEvent } from 'react';
import type { ProjectSummary } from '../../desktop/contracts';
import { Button, countLabel, EmptyState } from './ui';

export type Stage = 'import' | 'voice' | 'edit' | 'export';
export const stages: { id: Stage; label: string }[] = [
  { id: 'import', label: 'Import' }, { id: 'voice', label: 'Script & voice' }, { id: 'edit', label: 'Edit' }, { id: 'export', label: 'Export' },
];
export function WorkflowNav({ stage, change, imagesOnly = false }: { stage: Stage; change: (stage: Stage) => void; imagesOnly?: boolean }) {
  const available = stages.filter(item => item.id !== 'export' && (!imagesOnly || item.id !== 'voice'));
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  function navigate(event: KeyboardEvent, index: number) {
    const choices: Record<string, number> = { ArrowRight: (index + 1) % available.length, ArrowLeft: (index + available.length - 1) % available.length, Home: 0, End: available.length - 1 };
    if (!(event.key in choices)) return;
    event.preventDefault(); const next = choices[event.key]; change(available[next].id); buttons.current[next]?.focus();
  }
  return <nav aria-label="Project workflow"><div className="workflow-nav" role="tablist" aria-label="Project workflow">
    {available.map(({ id, label }, index) => <Button variant="quiet" key={id}
      id={`stage-${id}`} role="tab" aria-selected={stage === id} aria-controls={`view-${id}`} tabIndex={stage === id ? 0 : -1}
      data-workflow={id} onClick={() => change(id)} onKeyDown={event => {
        buttons.current = Array.from(event.currentTarget.parentElement!.querySelectorAll('button'));
        navigate(event, index);
      }}>{label}</Button>)}
  </div></nav>;
}

export function Readiness({ project, navigate, issue }: { project: ProjectSummary; navigate: (stage: Stage) => void; issue: () => void }) {
  const imagesOnly = project.imageVideo?.mode === 'images';
  const r = project.readiness;
  const panelState = project.panelCount === 0 ? 'attention' : project.warningCount ? 'attention' : 'ready';
  const voiceState = r.hasNarration && !project.audioMissing ? 'ready' : 'attention';
  const scriptState = r.paragraphCount > 0 && r.paragraphCount === project.panelCount ? 'ready' : 'attention';
  const items = [
    { title: 'Panels', state: panelState, text: project.panelCount === 0 ? 'Add images' : project.warningCount ? `${project.warningCount} to check` : `${countLabel(project.panelCount, 'image')} ready`, action: project.warningCount ? issue : () => navigate('import') },
    { title: 'Narration', state: voiceState, text: project.audioMissing ? 'Source missing' : r.hasNarration ? 'Source available' : 'Add voice', action: () => navigate('voice') },
    { title: 'Script counts', state: scriptState, text: !r.paragraphCount ? 'Add paragraphs' : `${countLabel(r.paragraphCount, 'paragraph')} / ${countLabel(project.panelCount, 'panel')}`, action: () => navigate('voice') },
    { title: 'Export', state: 'pending', text: 'Review preparation', action: () => navigate('export') },
  ];
  return <div className="readiness" aria-label="Project checklist">{items.filter(item => !imagesOnly || !['Narration', 'Script counts'].includes(item.title)).map(item => <Button key={item.title} variant="quiet" onClick={item.action}
    data-readiness={item.title} data-readiness-state={item.state} aria-label={`${item.title}: ${item.text}. Review`}>
    <span className={`readiness-symbol ${item.state}`} aria-hidden="true">{item.state === 'ready' ? '✓' : item.state === 'pending' ? '○' : '!'}</span>
    <span><strong>{item.title}</strong><span>{item.text}</span></span>
  </Button>)}</div>;
}

export function StageGuide({ stage, project, edit, open, importPanels, disabled }: { stage: 'import' | 'export'; project: ProjectSummary; edit: () => void; open: () => void; importPanels: () => void; disabled: boolean }) {
  const imagesOnly = project.imageVideo?.mode === 'images';
  const r = project.readiness;
  if (stage === 'import') return <section className="stage-guide" aria-labelledby="source-heading">
    <div><p className="eyebrow">Start with your sources</p><h2 id="source-heading">{imagesOnly ? 'Images only' : 'Images and narration'}</h2>
      <p>{imagesOnly ? 'Import images and arrange them in order. Set the wave effect, timing, and aspect ratio in Export.' : 'Import panel images, arrange them in story order, then review the narration and script.'}</p></div>
    <div className="guide-cards"><article><h3>Panel images</h3><p className="guide-metric">{countLabel(project.panelCount, 'panel')}</p>
      <p>{project.warningCount ? `${project.warningCount} source or crop references need checking.` : project.panelCount ? 'Saved images are available for review.' : 'Add images to begin your story.'}</p>
      <p className="hint">PNG, JPEG, WebP · Up to 100 images per import · Original files stay intact</p><div className="panel-tool-actions"><Button data-import-panels-stage disabled={disabled} onClick={importPanels}>Import images</Button><Button variant="secondary" onClick={edit}>Review panels</Button></div></article>
      {!imagesOnly && <article><h3>Voice recording</h3><p className="guide-metric">{project.audioMissing ? 'File missing' : r.hasNarration ? 'Source available' : 'No narration yet'}</p>
        <p>Open Script & voice to import narration and transcribe it locally. Saved cuts, speed, and pitch apply to playback here.</p><p className="hint">WAV, MP3, M4A, FLAC, OGG · Up to 2 GiB</p></article>}</div>
    <Button variant="secondary" onClick={open} disabled={disabled}>Open another project</Button>
  </section>;
  return null;
}
