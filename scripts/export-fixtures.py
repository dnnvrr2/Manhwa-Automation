from pathlib import Path
import json
import sys
import wave
import struct
from dataclasses import asdict
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.models import CaptionSettings
from app.core import captions_for_project
from app.models import Project, Word

root=Path(sys.argv[1]);root.mkdir(parents=True,exist_ok=True)
for color in ('red','blue'): Image.new('RGB',(160,284),color).save(root/f'{color}.png')
with wave.open(str(root/'voice.wav'),'wb') as audio:
    audio.setparams((1,2,16000,0,'NONE','not compressed'))
    audio.writeframes(b''.join(struct.pack('<h',1000*(1+i//16000)) for i in range(64000)))
words=[{'text':w,'start':i,'end':i+1} for i,w in enumerate(('one','two','three','four'))]
style=CaptionSettings(font='Arial')
model=Project(words=[Word(**w) for w in words],caption_settings=style)
data={'name':'Export workflow','resolution':[480,854],'fps':24,'voice_speed':1,'voice_pitch':0,'script_text':'one two\nthree four',
      'panels':[{'path':c+'.png','original_file':c+'.png','start_time':i*2,'end_time':(i+1)*2,'effect':'zoom_in','zoom_anchor':'center'} for i,c in enumerate(('red','blue'))],
      'audio_path':'voice.wav','source_words':words,'words':words,'caption_settings':asdict(style),'caption_color_format':'rgb',
      'captions':[asdict(c) for c in captions_for_project(model)],'background_music_enabled':False,'future':{'keep':True}}
(root/'project.json').write_text(json.dumps(data),encoding='utf-8')
data['name']='Missing crop';data['panels'][0]['crop_path']='missing.png'
(root/'missing.json').write_text(json.dumps(data),encoding='utf-8')
data['name']='Cancel render';data['panels']=[{'path':'red.png','original_file':'red.png','start_time':i,'end_time':i+1} for i in range(20)]
data['script_text']='\n'.join(['one']*20)
data['resolution']=[1080,1920];data['fps']=30
(root/'cancel.json').write_text(json.dumps(data),encoding='utf-8')
