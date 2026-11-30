const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { execFileSync } = require('node:child_process');
const { createDownloader, approvedSource } = require('./worker.cjs');

test('MP3 conversion only accepts the private staged source file', () => {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'manhwa-source-bound-'));
  try {
    fs.writeFileSync(path.join(folder,'source.media'),'owned');
    assert.equal(approvedSource({directory:folder,info:{sourcePath:path.join(folder,'source.media')}}),path.join(folder,'source.media'));
    for(const source of [path.join(folder,'other.mp3'),'https://example.com/private','../private'])assert.throws(()=>approvedSource({directory:folder,info:{sourcePath:source}}));
  } finally {fs.rmSync(folder,{recursive:true,force:true});}
});

test('real upstream downloader encodes an owned audio stream to playable MP3', async () => {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'manhwa-mp3-module-'));
  const ffmpeg=process.env.MANHWA_FFMPEG || 'ffmpeg';
  try {
    const samples=16000, wav=Buffer.alloc(44+samples*2);
    wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
    wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
    wav.write('data',36);wav.writeUInt32LE(samples*2,40);
    for(let i=0;i<samples;i++)wav.writeInt16LE(Math.round(4000*Math.sin(2*Math.PI*440*i/16000)),44+i*2);
    const request={ffmpeg,directory:folder,info:{videoDetails:{title:'Owned - test card',thumbnail:null},formats:[{audioBitrate:128}]}};
    const downloader=createDownloader(request,()=>{
      const stream=new PassThrough();
      setImmediate(()=>{stream.emit('response',{headers:{'content-length':String(wav.length)}});stream.end(wav);});return stream;
    });
    const result=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Encoder timeout')),15000);
      downloader.on('finished',(_error,result)=>{clearTimeout(timer);resolve(result);});
      downloader.on('error',error=>{clearTimeout(timer);reject(error);});
      downloader.download('abcdefghijk','source.mp3');
    });
    assert.equal(path.resolve(result.file),path.join(folder,'source.mp3'));
    const probe=JSON.parse(execFileSync(process.env.MANHWA_FFPROBE||'ffprobe',['-v','error','-show_streams','-of','json',result.file],{windowsHide:true}));
    assert.equal(probe.streams[0].codec_name,'mp3');
    execFileSync(ffmpeg,['-v','error','-i',result.file,'-f','null','-'],{windowsHide:true});
  } finally {fs.rmSync(folder,{recursive:true,force:true});}
});
