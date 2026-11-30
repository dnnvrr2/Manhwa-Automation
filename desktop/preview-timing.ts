import type { PanelTiming, PreviewCaption } from './contracts';

export function previewPanelAtTime(timings: readonly PanelTiming[], seconds: number): number | null {
  if (!Number.isFinite(seconds) || seconds < 0 || !timings.length) return null;
  if (seconds >= timings[timings.length - 1][2]) return timings[timings.length - 1][0];
  let low = 0, high = timings.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1, timing = timings[middle];
    if (seconds + 1e-6 < timing[1]) high = middle - 1;
    else if (seconds + 1e-6 >= timing[2]) low = middle + 1;
    else return timing[0];
  }
  return null;
}

export function motionFrame(effect: string, anchor: string, seconds: number, start: number, end: number, fps: number) {
  const frames = Math.max(1, Math.round((end - start) * fps));
  const frame = Math.max(0, Math.min(frames - 1, Math.floor((seconds - start) * fps + 1e-6)));
  const progress = frame / Math.max(1, frames - 1);
  const eased = progress * progress * (3 - 2 * progress);
  const zoom = effect === 'zoom_in' ? 1 + .08 * progress : effect === 'none' ? 1 : 1.15;
  const extra = zoom - 1;
  let x = -extra / 2, y = -extra / 2;
  if (anchor === 'left') x = 0;
  if (anchor === 'right') x = -extra;
  if (anchor === 'top') y = 0;
  if (anchor === 'bottom') y = -extra;
  if (effect === 'slide_left') x = -extra * (1 - eased);
  if (effect === 'slide_right') x = -extra * eased;
  if (effect === 'slide_up') y = -extra * (1 - eased);
  if (effect === 'slide_down') y = -extra * eased;
  return { progress, zoom, x, y };
}

export function previewCaptionAtTime(captions: readonly PreviewCaption[], seconds: number, offset: number) {
  return captions.find(c => Math.max(0, c.end + offset) > Math.max(0, c.start + offset)
    && seconds >= Math.max(0, c.start + offset) && seconds <= Math.max(0, c.end + offset));
}
