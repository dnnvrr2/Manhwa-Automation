import type { AudioPage } from './contracts';

export type TimelineMusic = Pick<AudioPage, 'music' | 'musicEnabled' | 'musicVolume' | 'musicSourceStart' | 'musicSourceEnd' | 'musicSourceDuration' | 'musicStart' | 'musicEnd' | 'musicLoop' | 'musicFadeIn' | 'musicFadeOut'>;

export function musicClipWindow(track: TimelineMusic, chapterDuration: number) {
  const sourceEnd = Math.min(track.musicSourceDuration, track.musicSourceEnd || track.musicSourceDuration);
  const excerpt = Math.max(0, sourceEnd - track.musicSourceStart);
  const end = Math.min(chapterDuration || Infinity, track.musicEnd || chapterDuration || track.musicStart + excerpt,
    track.musicLoop ? Infinity : track.musicStart + excerpt);
  return { start: track.musicStart, end: Math.max(track.musicStart, end), excerpt };
}

export function musicAtTime(track: TimelineMusic, chapterDuration: number, seconds: number) {
  const clip = musicClipWindow(track, chapterDuration);
  if (!track.musicEnabled || !clip.excerpt || seconds < clip.start || seconds >= clip.end) return null;
  const elapsed = seconds - clip.start;
  // Fade timing follows music_track_filter, whose interval can exceed the chapter.
  const fadeEnd = track.musicEnd || chapterDuration || clip.end;
  const gain = Math.max(0, Math.min(1, track.musicFadeIn ? elapsed / track.musicFadeIn : 1,
    track.musicFadeOut ? (fadeEnd - seconds) / track.musicFadeOut : 1));
  return { sourceTime: track.musicSourceStart + (track.musicLoop ? elapsed % clip.excerpt : elapsed), volume: track.musicVolume * gain };
}
