const { mkdirSync, writeFileSync } = require('node:fs');
const path = require('node:path');

function fixtures(root) {
  const folder = path.join(root, 'build', 'playback-check-fixtures');
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'panel.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
  const rate = 16000, frames = rate * 8;
  const wav = Buffer.alloc(44 + frames * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) wav.writeInt16LE(Math.round(8000 * Math.sin(2 * Math.PI * 440 * i / rate)), 44 + i * 2);
  writeFileSync(path.join(folder, 'voice.wav'), wav);
  const panels = Array.from({ length: 5 }, (_, i) => ({ id: `audio-${i}`, path: 'panel.png', start_time: i * .8, end_time: (i + 1) * .8 }));
  panels[4].end_time = 4.8;
  const words = panels.flatMap((p, i) => [{ text: ['Opening','First','The','Next','Final'][i], start: p.start_time, end: p.start_time + .35 },
    { text: ['scene','turn','reveal','move','moment'][i], start: p.start_time + .4, end: p.start_time + .7 }]);
  const captions = panels.map((p, i) => ({ text: words.slice(i * 2, i * 2 + 2).map(w => w.text).join(' '), start: p.start_time, end: p.start_time + .7, words: words.slice(i * 2, i * 2 + 2) }));
  const project = { name: 'Narration playback check', panels, words, captions, caption_color_format: 'rgb', caption_settings: { font: 'Arial', all_caps: false }, script_text: 'Opening scene\nFirst turn\nThe reveal\nNext move\nFinal moment',
    audio_path: 'voice.wav', voice_speed: 1.5, voice_pitch: 12, audio_cuts: [[2, 4]] };
  const write = (name, data) => { const file = path.join(folder, name + '.json'); writeFileSync(file, JSON.stringify(data)); return file; };
  const ready = write('processed', project);
  return [ready, write('missing', { ...project, audio_path: 'missing.wav' }), write('silent', { name: 'No narration check', panels }), ready];
}
module.exports = { fixtures };
