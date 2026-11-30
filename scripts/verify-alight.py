"""Native-project benchmark/parity artifacts using explicitly selected generated cards.

Usage: python scripts/verify-alight.py <project405-replacement-preview/project.xml>
This is fixture construction, NOT Alight XML import. No XML transforms/layers are flattened.
"""
import hashlib
import json
from pathlib import Path
import statistics
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from PIL import Image, ImageChops, ImageStat

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app.alight import EffectWorker
from app.image_video import image_video_settings
from app.models import Project, Panel
from app.renderer import render

source=Path(sys.argv[1]).resolve()
if source.parent.name != 'project405-replacement-preview':
    raise ValueError('Explicitly select the generated replacement project for this check.')
tree=ET.parse(source)
assets=[(source.parent / item.attrib['filename']).resolve() for item in tree.findall('media')]
if not assets or any(source.parent not in p.parents or not p.name.startswith('replacement-') for p in assets):
    raise ValueError('This check accepts only the generated replacement cards.')
hashes={str(p):hashlib.sha256(p.read_bytes()).hexdigest() for p in [source,*assets]}
root=Path(__file__).resolve().parents[1]/'build/alight-check';root.mkdir(exist_ok=True,parents=True)
settings=image_video_settings({'mode':'images','duration':.5})
model=Project(name='Recovered Alight effects - generated cards',resolution=(1080,1080),fps=30,
    background_music_enabled=False,panels=[Panel(str(p),str(p)) for p in assets[:3]],render_settings={'image_video':settings})
(root/'native-effects.json').write_text(json.dumps(model.to_dict(),indent=2),encoding='utf-8')
performance={}
with EffectWorker() as worker:
    for size in (180,360,720,1080):
        cold=time.perf_counter();worker.frame(assets[0],size,size,0,settings);cold=time.perf_counter()-cold
        samples=[]
        for seconds in (.25,.5,.75):
            start=time.perf_counter();raw=worker.frame(assets[0],size,size,seconds,settings);samples.append((time.perf_counter()-start)*1000)
        Image.frombytes('RGB',(size,size),raw).save(root/f'source-{size}-075.png')
        performance[str(size)]={'firstMs':cold*1000,'warmMs':samples,'medianMs':statistics.median(samples)}
    full=Image.open(root/'source-1080-075.png')
    scaling={}
    for size in (180,360,720):
        with Image.open(root/f'source-{size}-075.png') as preview:
            scaling[str(size)]=sum(ImageStat.Stat(ImageChops.difference(full.resize((size,size),Image.Resampling.LANCZOS),preview)).mean)/3
    model.panels=model.panels[:1];model.fps=4
    start=time.perf_counter();render(model,str(root/'full-resolution.mp4'));export_seconds=time.perf_counter()-start
    probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(root/'full-resolution.mp4')]))
    decoded=subprocess.check_output(['ffmpeg','-v','error','-i',str(root/'full-resolution.mp4'),'-f','rawvideo','-pix_fmt','rgb24','-'])
    encoded=[]
    for index in range(2):
        expected=Image.frombytes('RGB',(1080,1080),worker.frame(assets[0],1080,1080,index/4,settings))
        actual=Image.frombytes('RGB',(1080,1080),decoded[index*1080*1080*3:(index+1)*1080*1080*3])
        encoded.append(sum(ImageStat.Stat(ImageChops.difference(actual,expected)).mean)/3)
unchanged=all(hashlib.sha256(Path(p).read_bytes()).hexdigest()==digest for p,digest in hashes.items())
assert unchanged
result={'worker':performance,'scalingMAE255':scaling,'encodedMAE255':encoded,'fullResolutionExportSeconds':export_seconds,
    'streams':probe['streams'],'originalsUnchanged':unchanged,'inputHashes':hashes,
    'scope':'Native projects using explicitly selected replacement cards. No general Alight XML import or Android turbulence parity claim.'}
(root/'measurements.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in result.items() if k not in ('inputHashes','streams')},indent=2))
