import json
import math
import struct
import sys
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from PIL import Image
from app.service.story import rebuild

folder = Path(sys.argv[1]).resolve()
assert folder.name.startswith('audio-check-fixtures-') and folder.parent.name == 'build'
for i, color in enumerate(('red', 'blue')):
    Image.new('RGB', (180, 320), color).save(folder / f'{i}.png')
with wave.open(str(folder / 'voice.wav'), 'wb') as stream:
    stream.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
    stream.writeframes(b''.join(struct.pack('<h', level) * 16000 for level in (1000, 2000, 3000, 4000)))
with wave.open(str(folder / 'music.wav'), 'wb') as stream:
    stream.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
    stream.writeframes(b''.join(struct.pack('<h', round(4000 * math.sin(2 * math.pi * 220 * n / 16000))) for n in range(8000)))
data = {'name': 'Audio workflow check', 'panels': [{'id': 'first', 'path': '0.png'}, {'id': 'second', 'path': '1.png'}],
        'audio_path': 'voice.wav', 'voice_speed': 1, 'voice_pitch': 0, 'background_music_enabled': False,
        'source_words': [{'text': word, 'start': i, 'end': i + 1, 'confidence': .9} for i, word in enumerate(('one', 'two', 'three', 'four'))],
        'script_text': 'one two\nthree four', 'future': {'keep': True}}
rebuild(data)
(folder / 'project.json').write_text(json.dumps(data), encoding='utf-8')
data['name'] = 'Long audio workflow'
data['source_words'] = [{'text': f'word{i:03}', 'start': i * 4 / 210, 'end': (i + 1) * 4 / 210} for i in range(210)]
data['source_segments'] = []
data['script_text'] = ' '.join(w['text'] for w in data['source_words'][:105]) + '\n' + ' '.join(w['text'] for w in data['source_words'][105:])
rebuild(data)
(folder / 'long.json').write_text(json.dumps(data), encoding='utf-8')
(folder / 'bad.wav').write_bytes(b'corrupted music')
