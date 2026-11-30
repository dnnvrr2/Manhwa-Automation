// MP3 queue/encoder from ytb2mp3/youtube-mp3-downloader. YouTube format
// fetching is supplied by bundled YoutubeExplode, not ytdl-core 4.10.
'use strict';
const { PassThrough } = require('node:stream');
const path = require('node:path');
const fs = require('node:fs');
const readline = require('node:readline');
const MAX_BYTES = 200 * 1024 ** 2;

function sourceStream(info) {
  const stream = new PassThrough();
  setImmediate(() => {
    try {
      stream.emit('response', { headers: { 'content-length': String(fs.statSync(info.sourcePath).size) } });
      const input = fs.createReadStream(info.sourcePath); input.on('error', error => stream.destroy(error));
      stream.on('close', () => input.destroy()); input.pipe(stream);
    } catch(error) { stream.destroy(error); }
  });
  return stream;
}
function approvedSource(request) {
  if (!path.isAbsolute(request.directory) || typeof request.info?.sourcePath !== 'string' || path.resolve(request.info.sourcePath) !== path.join(request.directory, 'source.media')) throw new Error('INVALID_REQUEST');
  const source=fs.realpathSync(request.info.sourcePath);
  if(path.dirname(source)!==fs.realpathSync(request.directory) || fs.statSync(source).size>MAX_BYTES)throw new Error('INVALID_REQUEST');
  return source;
}
function createDownloader(request, transport = sourceStream) {
  // FFmpeg 9 uses variable whitespace in -formats output. The upstream
  // fluent-ffmpeg 2.1.2 parser assumes exactly one space and drops MP3.
  const ffmpeg = require('fluent-ffmpeg');
  ffmpeg.prototype.availableFormats = ffmpeg.prototype.getAvailableFormats = function (callback) {
    require('node:child_process').execFile(request.ffmpeg, ['-hide_banner','-formats'], {windowsHide:true}, (error,stdout) => {
      if(error)return callback(error);
      const formats={};
      for(const line of stdout.split(/\r?\n/)) {
        const match=/^\s*([D ])([E ])\s+(\S+)\s+(.*)$/.exec(line);
        if(match)for(const name of match[3].split(','))formats[name]={description:match[4],canDemux:match[1]==='D',canMux:match[2]==='E'};
      }
      callback(null,formats);
    });
  };
  const ytdl = require('ytdl-core');
  // Keep the upstream event API, queue, MP3 encoder and metadata handling.
  // Its obsolete extractor is replaced only within this isolated worker.
  ytdl.getInfo = async () => request.info;
  ytdl.downloadFromInfo = transport;
  const Downloader = require('youtube-mp3-downloader');
  return new Downloader({ ffmpegPath: request.ffmpeg, outputPath: request.directory,
    youtubeVideoQuality: 'highestaudio', queueParallelism: 1, progressTimeout: 250, allowWebm: true,
    outputOptions: ['-vn', '-t', '1200', '-fs', String(MAX_BYTES)] });
}
async function run(request) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(request.videoId) || !path.isAbsolute(request.directory) || !path.isAbsolute(request.ffmpeg)) throw new Error('INVALID_REQUEST');
  approvedSource(request);
  const downloader = createDownloader(request);
  const emit = data => process.stdout.write(JSON.stringify(data) + '\n');
  const timer = setTimeout(() => { emit({ stage: 'error', code: 'JOB_TIMEOUT' }); process.exit(1); }, 180000);
  let completed = false;
  downloader.on('progress', event => emit({ stage: 'downloading', downloadedBytes: Math.max(0, Math.floor(event.progress.transferred || 0)),
    totalBytes: Number.isFinite(event.progress.length) && event.progress.length > 0 ? Math.floor(event.progress.length) : null }));
  downloader.on('error', () => { if (completed) return; completed = true; clearTimeout(timer); emit({stage:'error',code:'SOURCE_UNAVAILABLE'}); process.exitCode = 1; });
  downloader.on('finished', (_error, result) => {
    if (completed) return; completed = true; clearTimeout(timer);
    if (path.resolve(result.file) !== path.join(request.directory, 'source.mp3') || !fs.statSync(result.file).size) { process.exitCode=1; return; }
    emit({ stage: 'encoded' });
  });
  downloader.download(request.videoId, 'source.mp3');
}
module.exports = { createDownloader, approvedSource };
if (require.main === module) {
  const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  input.once('line', line => { input.close();
    if (Buffer.byteLength(line)>32768) { process.exitCode=1;return; }
    Promise.resolve().then(()=>run(JSON.parse(line))).catch(()=>{ process.stdout.write('{"stage":"error","code":"SOURCE_UNAVAILABLE"}\n');process.exitCode=1; });
  });
}
