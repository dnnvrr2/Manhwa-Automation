import { useEffect, useId, useRef, useState } from 'react';
import type { LibraryTitleSuggestion, ProjectAccount } from '../../desktop/contracts';
import { Icon } from './icons';

export function ProjectNameInput({ account, value, disabled, onChange }: {
  account: ProjectAccount; value: string; disabled: boolean; onChange: (name: string) => void;
}) {
  const [titles, setTitles] = useState<LibraryTitleSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'restart' | 'library' | null>(null);
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState(true);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  useEffect(() => {
    let alive = true, generation = 0;
    const refresh = async () => {
      const current = ++generation;
      try {
        if (!window.manhwa || typeof window.manhwa.listLibraryTitles !== 'function') throw new Error('Title suggestions need an app restart.');
        const result = await window.manhwa.listLibraryTitles(account);
        if (alive && current === generation) { setTitles(result); setError(null); setActive(-1); }
      } catch (reason) {
        if (alive && current === generation) setError(/No handler registered|need an app restart/i.test(String(reason)) ? 'restart' : 'library');
      }
      finally { if (alive && current === generation) setLoading(false); }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => { alive = false; window.removeEventListener('focus', refresh); };
  }, [account, retry]);
  const query = value.trim().toLocaleLowerCase();
  const suggestions = titles.filter(title => title.name.toLocaleLowerCase().includes(query)).slice(0, 8);
  const visible = expanded && !disabled;
  const select = (title: LibraryTitleSuggestion) => {
    onChange(title.name); setActive(-1); setExpanded(false); input.current?.focus();
  };
  useEffect(() => {
    if (active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, listId]);
  return <div className="project-name-suggest" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) { setExpanded(false); setActive(-1); } }}>
    <div className="project-name-entry"><input ref={input} autoFocus id="home-project-name" maxLength={120} placeholder="Untitled project" autoComplete="off"
      value={value} disabled={disabled} role="combobox" aria-autocomplete="list" aria-expanded={visible} aria-controls={visible ? listId : undefined}
      aria-activedescendant={visible && active >= 0 && suggestions[active] ? `${listId}-${active}` : undefined}
      onFocus={() => setExpanded(true)} onClick={() => setExpanded(true)}
      onChange={event => { onChange(event.target.value); setExpanded(true); setActive(-1); }}
      onKeyDown={event => {
        if (event.key === 'Escape' && expanded) { event.preventDefault(); event.stopPropagation(); setExpanded(false); setActive(-1); }
        else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && suggestions.length) {
          event.preventDefault(); setExpanded(true);
          setActive(index => event.key === 'ArrowDown' ? (index + 1) % suggestions.length : index <= 0 ? suggestions.length - 1 : index - 1);
        } else if (event.key === 'Enter' && visible && active >= 0 && suggestions[active]) { event.preventDefault(); select(suggestions[active]); }
      }} />
      <button data-create-in-folder type="submit" disabled={disabled} title="Create project" aria-label="Create project"><Icon name="right" /></button></div>
    {visible && <div className="project-name-suggestions" data-title-suggestions>
      <div className="suggestions-heading"><span>{query ? 'Matching titles' : 'Recently edited'}</span><span>Panel Cropper · {account}</span></div>
      {loading ? <p role="status">Loading titles…</p> : error === 'restart' ? <p role="status">Close all Manhwa Studio windows and reopen the app to load title suggestions.</p> : error === 'library' ? <p role="status">Library unavailable. <button type="button" className="quiet" onClick={() => { setLoading(true); setRetry(value => value + 1); }}>Retry</button></p> : !suggestions.length ? <p role="status">{query ? 'No matching titles. Use your own name.' : 'No library titles in this folder yet.'}</p> : null}
      <ul id={listId} role="listbox" aria-label="Library title suggestions" className="suggestions-list">
        {suggestions.map((title, index) => <li id={`${listId}-${index}`} role="option" aria-selected={index === active} data-title-suggestion={title.name} key={title.name} title={title.name}
          onMouseDown={event => event.preventDefault()} onClick={() => select(title)} onMouseMove={() => setActive(index)}>
          <Icon name="image" /><span>{title.name}</span><time dateTime={new Date(title.modified).toISOString()} title={`Edited ${new Date(title.modified).toLocaleString()}`}>{new Date(title.modified).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time><Icon name="right" />
        </li>)}
      </ul>
    </div>}
  </div>;
}
