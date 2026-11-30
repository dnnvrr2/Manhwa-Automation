import { useEffect, useRef, useState } from 'react';
import { PROJECT_ACCOUNTS, type HomeProject, type ProjectAccount, type ProjectCreation } from '../../desktop/contracts';
import { Button } from './ui';
import { Icon } from './icons';
import { HomeFillBehind } from './home-fill-behind';
import { ProjectNameInput } from './project-name-input';

function Montage() {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      if (reduced.matches || document.hidden) video.current?.pause();
      else void video.current?.play().catch(() => setPlaying(false));
    };
    sync(); reduced.addEventListener('change', sync); document.addEventListener('visibilitychange', sync);
    return () => { reduced.removeEventListener('change', sync); document.removeEventListener('visibilitychange', sync); };
  }, []);
  return <figure className="home-showcase">
    <div className="showcase-topline"><span>Your stories, in motion</span><span>01 / STUDIO</span></div>
    <div className="montage-frame">
      <video ref={video} src="./media/home-montage.mp4" poster="./media/home-montage.jpg" muted loop playsInline preload="metadata"
        aria-label="Montage of your exported manhwa videos" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setUnavailable(true)} />
      {!unavailable && <button type="button" className="montage-toggle" title={playing ? 'Pause montage' : 'Play montage'} aria-label={playing ? 'Pause montage' : 'Play montage'} onClick={() => { if (playing) video.current?.pause(); else void video.current?.play().catch(() => setUnavailable(true)); }}><Icon name={playing ? 'pause' : 'play'} /></button>}
    </div>
    <figcaption>{unavailable ? 'Montage unavailable' : 'Made from your exports'}<span>Panels → Stories</span></figcaption>
  </figure>;
}

export function Home({ connected, busy, create, open, resume, hasProject, busyChanged, refreshKey, createTrigger }: {
  connected: boolean; busy: boolean; create: (options: ProjectCreation) => Promise<boolean>; open: (filename?: string) => void;
  resume: () => void; hasProject: boolean; busyChanged: (busy: boolean) => void; refreshKey: number; createTrigger: number;
}) {
  const [account, setAccount] = useState<ProjectAccount>(() => {
    try { const saved = localStorage.getItem('manhwa-home-account'); return PROJECT_ACCOUNTS.includes(saved as ProjectAccount) ? saved as ProjectAccount : PROJECT_ACCOUNTS[0]; }
    catch { return PROJECT_ACCOUNTS[0]; }
  });
  const [name, setName] = useState('');
  const [projects, setProjects] = useState<HomeProject[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState('');
  useEffect(() => { if (createTrigger) setCreating(true); }, [createTrigger]);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    void window.manhwa?.listHomeProjects().then(items => { if (alive) { setProjects(items); setError(''); } }).catch(reason => { if (alive) setError(String(reason)); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [refreshKey]);
  const choose = (next: ProjectAccount) => {
    if (next !== account) setName('');
    setAccount(next); setCreating(false); setFilter('');
    try { localStorage.setItem('manhwa-home-account', next); } catch { /* Selection is kept for this session. */ }
  };
  const visible = projects.filter(item => item.account === account && item.name.toLowerCase().includes(filter.toLowerCase()));
  const legacy = projects.filter(item => item.account === null && item.name.toLowerCase().includes(filter.toLowerCase()));
  const row = (item: HomeProject) => <button type="button" className="home-project-row" key={item.filePath} disabled={!connected || busy} onClick={() => open(item.filePath)}>
    <span className="project-row-icon"><Icon name="play" /></span><span className="project-row-name">{item.name}</span><time dateTime={new Date(item.modified).toISOString()}>{new Date(item.modified).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time><Icon name="right" />
  </button>;
  return <main id="home-content" tabIndex={-1} className="home-page" aria-labelledby="welcome-title">
    <div className="home-layout">
      <section className="home-workspace">
        <div className="home-intro"><p className="eyebrow">Your workspace</p><h1 id="welcome-title">A new story starts here.</h1>
          <p>Choose your folder. Bring your panels to life.</p></div>
        <div className="account-folders" role="group" aria-label="Username folders">{PROJECT_ACCOUNTS.map((item, index) => <button type="button" className="account-folder" data-account={item} aria-pressed={account === item} key={item} onClick={() => choose(item)} style={{ '--folder-index': index } as React.CSSProperties}>
          <span className="folder-art"><Icon name="folder" /><span>{String(projects.filter(project => project.account === item).length).padStart(2, '0')}</span></span><strong>{item}</strong>
        </button>)}</div>
        <section className="home-projects" aria-label={`${account} projects`}>
          <div className="home-project-heading"><div><h2>{account}<span>{visible.length}</span></h2><span className="home-path">projects / {account}</span></div>
            <div className="home-project-actions">{hasProject && <Button variant="secondary" aria-label="Return to editor" title="Return to editor" onClick={resume}><Icon name="left" /></Button>}
              <Button variant="secondary" onClick={() => open()} disabled={!connected || busy}>Open project</Button>
              <Button data-home-create aria-label="New project" title={`New project in ${account}`} aria-expanded={creating} onClick={() => setCreating(value => !value)} disabled={!connected || busy}>New project</Button></div></div>
          {creating && <form className="home-create-form" onSubmit={event => { event.preventDefault(); void create({ account, name }).then(success => { if (success) { setName(''); setCreating(false); } }); }}>
            <label htmlFor="home-project-name">Project name</label><ProjectNameInput key={account} account={account} value={name} disabled={!connected || busy} onChange={setName} />
            <span>Saved in projects / {account}</span></form>}
          <input className="home-search" type="search" aria-label="Search projects" placeholder="Find a project…" value={filter} onChange={event => setFilter(event.target.value)} />
          {error && <p role="alert">{error}</p>}
          <div className="home-project-list">{loading ? <p role="status" className="home-empty">Loading projects…</p> : visible.length ? visible.map(row) : <div className="home-empty"><Icon name="folder" /><p>{filter ? 'No matching projects.' : 'Your next story belongs here.'}</p>{!filter && <button type="button" disabled={!connected || busy} className="home-empty-create" onClick={() => setCreating(true)}>Create a project <Icon name="plus" /></button>}</div>}
            {!!legacy.length && <details className="home-legacy"><summary>Other saved projects <span>{legacy.length}</span></summary>{legacy.map(row)}</details>}</div>
        </section>
        <details className="home-tools"><summary><Icon name="settings" /><span>Video tools</span><Icon name="right" /></summary><HomeFillBehind connected={connected} disabled={busy} busyChanged={busyChanged} /></details>
      </section>
      <Montage />
    </div>
  </main>;
}
