import { randomUUID } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const MUSIC_EXTENSIONS = new Set(['.ogg', '.m4a', '.wav', '.mp3', '.flac']);
export class MediaRegistry {
  private projectId = '';
  private tokens = new Map<string, string>();
  private paths = new Map<string, string>();
  private audioTokens = new Set<string>();
  private videoTokens = new Set<string>();
  private musicTokens = new Set<string>();
  private musicPaths = new Map<string, string>();
  private frameTokens: string[] = [];

  clear(projectId = ''): void {
    this.projectId = projectId;
    this.tokens.clear(); this.paths.clear();
    this.audioTokens.clear();
    this.videoTokens.clear();
    this.musicTokens.clear();
    this.musicPaths.clear();
    this.frameTokens = [];
  }
  async grantFrame(projectId: string, filename: string): Promise<string | null> {
    if (projectId !== this.projectId || !path.isAbsolute(filename) || path.extname(filename) !== '.png') return null;
    try {
      const canonical = await realpath(filename), info = await stat(canonical);
      if (projectId !== this.projectId || !info.isFile() || info.size > 8 * 1024 ** 2) return null;
      const existing = this.frameTokens.find(token => this.tokens.get(token) === canonical);
      if (existing) return `manhwa-media://project/${existing}/preview`;
      const token = randomUUID(); this.tokens.set(token, canonical); this.frameTokens.push(token);
      while (this.frameTokens.length > 4) this.tokens.delete(this.frameTokens.shift()!);
      return `manhwa-media://project/${token}/preview`;
    } catch { return null; }
  }
  async grantMusic(filename: string): Promise<string | null> {
    if (!path.isAbsolute(filename)) return null;
    try {
      const canonical = await realpath(filename); const info = await stat(canonical);
      if (!MUSIC_EXTENSIONS.has(path.extname(canonical).toLowerCase()) || !info.isFile() || info.size > 2 * 1024 ** 3) return null;
      let token=this.musicPaths.get(canonical);
      if(!token){token=randomUUID();this.musicPaths.set(canonical,token);this.tokens.set(token,canonical);this.musicTokens.add(token);}
      return `manhwa-media://music/${token}/audio`;
    } catch { return null; }
  }
  revokeVideo(): void { for (const token of this.videoTokens) this.tokens.delete(token); this.videoTokens.clear(); }
  revokeVideoUrl(url: string): void { const match = /^manhwa-media:\/\/project\/([a-f0-9-]{36})\/video$/.exec(url); if (match && this.videoTokens.delete(match[1])) this.tokens.delete(match[1]); }
  async grantVideo(projectId: string, filename: string): Promise<string | null> {
    if (projectId !== this.projectId || !path.isAbsolute(filename)) return null;
    try {
      const canonical = await realpath(filename);
      const info = await stat(canonical);
      if (path.extname(canonical).toLowerCase() !== '.mp4' || !info.isFile() || info.size >= 2 * 1024 ** 3 || projectId !== this.projectId) return null;
      const token = randomUUID(); this.tokens.set(token, canonical); this.videoTokens.add(token);
      return `manhwa-media://project/${token}/video`;
    } catch { return null; }
  }
  revokeAudio(): void {
    for (const token of this.audioTokens) this.tokens.delete(token);
    this.audioTokens.clear();
  }
  revokeAudioUrl(url: string): void {
    const match = /^manhwa-media:\/\/project\/([a-f0-9-]{36})\/audio$/.exec(url);
    if (match && this.audioTokens.delete(match[1])) this.tokens.delete(match[1]);
  }

  async grant(projectId: string, filename: string): Promise<{ preview: string; thumbnail: string } | null> {
    if (projectId !== this.projectId || !filename || !path.isAbsolute(filename)) return null;
    try {
      const canonical = await realpath(filename);
      if (!IMAGE_EXTENSIONS.has(path.extname(canonical).toLowerCase()) || !(await stat(canonical)).isFile()) return null;
      if (projectId !== this.projectId) return null;
      let token = this.paths.get(canonical);
      if (!token) {
        token = randomUUID(); this.paths.set(canonical, token); this.tokens.set(token, canonical);
      }
      return { preview: `manhwa-media://project/${token}/preview`, thumbnail: `manhwa-media://project/${token}/thumbnail` };
    } catch { return null; }
  }

  async grantAudio(projectId: string, filename: string): Promise<string | null> {
    if (projectId !== this.projectId || !path.isAbsolute(filename)) return null;
    try {
      const canonical = await realpath(filename);
      if (path.extname(canonical).toLowerCase() !== '.wav' || !(await stat(canonical)).isFile() || projectId !== this.projectId) return null;
      const token = randomUUID();
      this.tokens.set(token, canonical); this.audioTokens.add(token);
      return `manhwa-media://project/${token}/audio`;
    } catch { return null; }
  }

  async resolve(url: string): Promise<{ filename: string; token: string; thumbnail: boolean; audio: boolean; video: boolean } | null> {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'manhwa-media:' || !['project', 'music'].includes(parsed.hostname) || parsed.port
          || parsed.username || parsed.password || parsed.search || parsed.hash) return null;
      const match = /^\/([a-f0-9-]{36})\/(preview|thumbnail|audio|video)$/.exec(parsed.pathname);
      if (!match) return null;
      if (parsed.hostname === 'music') {
        if (match[2] !== 'audio' || !this.musicTokens.has(match[1])) return null;
      } else {
        if (this.musicTokens.has(match[1]) || (match[2] === 'audio') !== this.audioTokens.has(match[1])) return null;
        if ((match[2] === 'video') !== this.videoTokens.has(match[1])) return null;
      }
      const filename = this.tokens.get(match[1]);
      if (!filename || await realpath(filename) !== filename || !(await stat(filename)).isFile()) return null;
      if (this.tokens.get(match[1]) !== filename) return null;
      return { filename, token: match[1], thumbnail: match[2] === 'thumbnail', audio: match[2] === 'audio', video: match[2] === 'video' };
    } catch { return null; }
  }
}
