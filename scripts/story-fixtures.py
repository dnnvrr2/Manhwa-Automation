"""Create a deterministic CLI recognizer fixture for desktop workflow checks."""
import json
import sys
import wave
from pathlib import Path
from pip._vendor.distlib.scripts import ScriptMaker

folder = Path(sys.argv[1]).resolve()
assert folder.name.startswith('story-check-fixtures-') and folder.parent.name == 'build'
folder.mkdir(exist_ok=True)
from PIL import Image
for index, color in enumerate(('red', 'blue')):
    Image.new('RGB', (180, 320), color).save(folder / f'{index}.png')
with wave.open(str(folder / 'voice.wav'), 'wb') as stream:
    stream.setparams((1, 2, 16000, 0, 'NONE', 'not compressed')); stream.writeframes(b'\0\0' * 64000)
words = [{'text': 'Hero', 'start': .2, 'end': 1}, {'text': 'walked', 'start': 1.2, 'end': 2}]
(folder / 'project.json').write_text(json.dumps({'name': 'Script workflow check', 'panels': [
    {'path': '0.png', 'start_time': .2, 'end_time': 1}, {'path': '1.png', 'start_time': 1.2, 'end_time': 2}],
    'audio_path': 'voice.wav', 'script_text': 'Hero\nran', 'source_words': words, 'words': words, 'future': {'keep': True}}), encoding='utf-8')
(folder / 'script.txt').write_text('Hero\nwalked', encoding='utf-16')
(folder / 'bad.txt').write_bytes(b'bad\0text')
(folder / 'recognizer.py').write_text('''import json, os, sys, time
from pathlib import Path
assert sys.argv[1:3] == ['transcribe', 'phonon-2'] and sys.argv[-1] == '--json'
Path(__file__).with_name('recognizer-pid.txt').write_text(str(os.getpid()))
time.sleep(2)
print(json.dumps({'words': [{'text': 'Hero', 'start': .3, 'end': 1.1}, {'text': 'walked', 'start': 1.3, 'end': 2.1}]}))
''', encoding='utf-8')
maker = ScriptMaker(None, str(folder))
maker.executable = sys.executable
maker._write_script(['fixture-fermion'], ('#!' + sys.executable + '\n').encode(),
                    ('import runpy\nrunpy.run_path(' + repr(str(folder / 'recognizer.py')) + ', run_name="__main__")\n').encode(), [], 'py')
