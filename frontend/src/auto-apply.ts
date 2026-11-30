import { useEffect, useRef } from 'react';

// Coalesce typing into one undo step, and never resubmit a failed value in a loop.
export function useAutoApply(value: unknown, revision: number, ready: boolean, apply: () => Promise<unknown>) {
  const callback = useRef(apply);
  callback.current = apply;
  const attempted = useRef('');
  const key = `${revision}:${JSON.stringify(value)}`;
  useEffect(() => {
    if (!ready || attempted.current === key) return;
    const timer = window.setTimeout(() => {
      attempted.current = key;
      void callback.current().catch(() => { /* The owning editor displays errors and retains the draft. */ });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [key, ready]);
}
