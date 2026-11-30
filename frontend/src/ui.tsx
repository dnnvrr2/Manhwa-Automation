import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Icon, buttonIcons } from './icons';

export function Button({ variant = 'primary', className = '', type = 'button', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' }) {
  const label = typeof props.children === 'string' ? props.children : undefined;
  const icon = buttonIcons[props['aria-label'] ?? ''] ?? buttonIcons[label ?? ''];
  return <button type={type} className={`${variant === 'primary' ? '' : variant} ${className} ${icon ? 'icon-button' : ''}`.trim()}
    {...props} aria-label={props['aria-label'] ?? (icon ? label : undefined)} title={props.title ?? (icon ? label : undefined)}>
    {icon ? <Icon name={icon} /> : props.children}</button>;
}

export function Notice({ title, children, tone = 'info', action }: { title: string; children: ReactNode; tone?: 'info' | 'warning' | 'error'; action?: ReactNode }) {
  return <div className={`notice ${tone}-notice`} role={tone === 'error' ? 'alert' : 'status'}>
    <div><strong>{title}</strong><div className="notice-copy">{children}</div></div>{action}
  </div>;
}

export function EmptyState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-symbol" aria-hidden="true">◇</span><h3>{title}</h3><p>{children}</p>{action}</div>;
}

export function Dialog({ title, children, close, busy = false, drawer = false, open = true, className = '' }: { open?: boolean; className?: string; title: string; children: ReactNode; close: () => void; busy?: boolean; drawer?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const returnFocus = useRef<HTMLElement | null>(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  useEffect(() => {
    const element = dialog.current!;
    if (!open) { returnFocus.current = null; return; }
    if (!returnFocus.current) returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element.showModal();
    element.querySelector<HTMLElement>('[data-dialog-autofocus]')?.focus();
    return () => {
      element.close();
      const trigger = returnFocus.current;
      // Wait for the parent to finish its command and re-enable the trigger.
      const restore = () => {
        if (document.querySelector('dialog[open]')) return;
        const target = trigger?.isConnected ? trigger : document.querySelector<HTMLElement>('[data-open-inspector]') ?? document.getElementById('main-content');
        target?.focus({ preventScroll: true });
      };
      if (trigger?.hasAttribute('disabled')) requestAnimationFrame(restore);
      else restore();
    };
  }, [open]);
  return <dialog ref={dialog} className={`project-dialog ${drawer ? 'inspector-drawer' : ''} ${className}`} aria-labelledby={id}
    onCancel={event => { if (busy) event.preventDefault(); else close(); }}>
    <div className="dialog-heading"><h2 id={id}>{title}</h2>
      <Button variant="quiet" onClick={close} disabled={busy} aria-label={`Close ${title}`}>Close</Button></div>{children}
  </dialog>;
}

export function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && !!target.closest('input,textarea,select,[contenteditable="true"],[contenteditable=""]');
}

export const countLabel = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
