import type { PanelTiming } from './contracts';

// Saved times already use processed-audio time. Gaps retain the current selection.
export function panelAtTime(timings: readonly PanelTiming[], seconds: number): number | null {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  // Audio timestamps can round a saved 2.4000000000000004 boundary to 2.4.
  const clock = seconds + 0.000001;
  return timings.find(([, start, end]) => end > start && clock >= start && clock < end)?.[0] ?? null;
}
