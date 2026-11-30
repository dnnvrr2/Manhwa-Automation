import { nativeImage } from 'electron';
import { open } from 'node:fs/promises';
import { Readable } from 'node:stream';
import path from 'node:path';
import { MediaRegistry } from './media-registry';
import { byteRange } from './byte-range';

function imageType(bytes: Buffer, filename: string): string | null {
  const extension = path.extname(filename).toLowerCase();
  if (extension === '.png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (['.jpg', '.jpeg'].includes(extension) && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (extension === '.webp' && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export class MediaHandler {
  private thumbnails = new Map<string, Promise<Buffer | null>>();
  constructor(private registry: MediaRegistry) {}
  clear(): void { this.thumbnails.clear(); }

  async serve(request: Request): Promise<Response> {
    const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*' };
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', { status: 405, headers });
    const approved = await this.registry.resolve(request.url);
    if (!approved) return new Response('This image is not approved for the current project.', { status: 403, headers });
    try {
      const file = await open(approved.filename, 'r');
      let streaming = false;
      try {
        const info = await file.stat();
        if (!info.isFile() || info.size > (approved.audio || approved.video ? 2 * 1024 ** 3 : 64 * 1024 ** 2)) return new Response('Media exceeds the preview size limit.', { status: 413, headers });
        const signature = Buffer.alloc(12);
        await file.read(signature, 0, signature.length, 0);
        const ext = path.extname(approved.filename).toLowerCase();
        const audioMime: Record<string,string> = { '.ogg':'audio/ogg', '.m4a':'audio/mp4', '.wav':'audio/wav', '.mp3':'audio/mpeg', '.flac':'audio/flac' };
        const validAudio = ext === '.wav' ? signature.toString('ascii',0,4)==='RIFF'&&signature.toString('ascii',8,12)==='WAVE'
          : ext === '.ogg' ? signature.toString('ascii',0,4)==='OggS'
          : ext === '.flac' ? signature.toString('ascii',0,4)==='fLaC'
          : ext === '.m4a' ? signature.toString('ascii',4,8)==='ftyp'
          : ext === '.mp3' ? signature.toString('ascii',0,3)==='ID3'||(signature[0]===255&&(signature[1]&224)===224) : false;
        const mime = approved.video ? (signature.toString('ascii', 4, 8) === 'ftyp' ? 'video/mp4' : null) : approved.audio ? (validAudio ? audioMime[ext] ?? null : null) : imageType(signature, approved.filename);
        if (!mime) return new Response('Unsupported image content.', { status: 415, headers });
        const range = byteRange(approved.audio || approved.video ? request.headers.get('Range') : null, info.size);
        if (!range) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${info.size}` } });
        const responseHeaders = { ...headers, 'Content-Type': mime, 'Content-Length': String(range.end - range.start + 1),
          ...(approved.audio || approved.video ? { 'Accept-Ranges': 'bytes' } : {}),
          ...(range.partial ? { 'Content-Range': `bytes ${range.start}-${range.end}/${info.size}` } : {}) };
        if (request.method === 'HEAD') return new Response(null, { status: range.partial ? 206 : 200, headers: responseHeaders });
        if (approved.thumbnail) {
          let thumbnail = this.thumbnails.get(approved.token);
          if (!thumbnail) {
            thumbnail = nativeImage.createThumbnailFromPath(approved.filename, { width: 112, height: 128 })
              .then(image => image.isEmpty() ? null : image.toPNG()).catch(() => null);
            this.thumbnails.set(approved.token, thumbnail);
            if (this.thumbnails.size > 128) this.thumbnails.delete(this.thumbnails.keys().next().value!);
          }
          const bytes = await thumbnail;
          if (!await this.registry.resolve(request.url)) return new Response('Project changed.', { status: 403, headers });
          if (bytes) return new Response(new Uint8Array(bytes), { headers: { ...headers, 'Content-Type': 'image/png' } });
        }
        // Stream from the already-open handle; no renderer-supplied filesystem path is used.
        const body = Readable.toWeb(file.createReadStream({ start: range.start, end: range.end, autoClose: false })) as ReadableStream<Uint8Array>;
        // Ownership moves to the stream. Close the handle when the stream finishes or is cancelled.
        const reader = body.getReader();
        const stream = new ReadableStream<Uint8Array>({
          async pull(controller) {
            try {
              const chunk = await reader.read();
              if (chunk.done) { controller.close(); await file.close(); }
              else controller.enqueue(chunk.value);
            } catch (error) { controller.error(error); await file.close(); }
          },
          async cancel(reason) { await reader.cancel(reason); await file.close(); },
        });
        const response = new Response(stream, { status: range.partial ? 206 : 200, headers: responseHeaders });
        streaming = true;
        return response;
      } finally {
        if (!streaming) await file.close();
      }
    } catch { return new Response('Image is missing or unreadable. Reload the project after restoring it.', { status: 404, headers }); }
  }
}
