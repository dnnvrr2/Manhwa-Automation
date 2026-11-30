const { spawn, execFileSync } = require('node:child_process');
const { mkdirSync, mkdtempSync, readFileSync } = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
mkdirSync(path.join(root, 'build'), {recursive:true});
const folder = mkdtempSync(path.join(root, 'build/quality-check-'));
execFileSync(path.join(root, '.venv/Scripts/python.exe'), ['-c', `from PIL import Image, ImageDraw, ImageFilter
from pathlib import Path
import json, sys
p=Path(sys.argv[1]); im=Image.new('RGB',(1080,1920),'white'); d=ImageDraw.Draw(im)
for y in range(0,1920,100):
 for x in range(0,1080,100): d.rectangle((x,y,x+50,y+50),fill='black')
im.save(p/'sharp.png'); im.resize((240,426)).save(p/'small.png'); im.filter(ImageFilter.GaussianBlur(12)).save(p/'blur.png')
Image.new('RGB',(1080,1920),'white').save(p/'flat.png')
(p/'project.json').write_text(json.dumps({'name':'Quality selection check','resolution':[1080,1920],'panels':[{'path':n,'start_time':i*2,'end_time':i*2+2} for i,n in enumerate(['sharp.png','small.png','blur.png','flat.png'])]}))`, folder], {windowsHide:true});
const filename = path.join(folder, 'project.json');
const originals = ['project.json','sharp.png','small.png','blur.png','flat.png'].map(name => [name,readFileSync(path.join(folder,name))]);
const env = {...process.env, MANHWA_CHECK_PROJECTS:JSON.stringify([filename]), MANHWA_CHECK_OUTPUT:folder};
delete env.ELECTRON_RUN_AS_NODE; delete env.MANHWA_DEV_URL;
const option = process.argv.find(arg => arg.startsWith('--executable='));
const child = spawn(option ? option.slice('--executable='.length) : require('electron'), [...(option?[]:['.']), '--startup-check', '--quality-check'], {cwd:root,env,windowsHide:true,stdio:'inherit'});
const timer = setTimeout(() => {child.kill();process.exitCode=1;},60000);
child.on('error', error=>{clearTimeout(timer);console.error(error);process.exitCode=1;});
child.on('exit',code=>{clearTimeout(timer);for(const [name,bytes] of originals) {if(!readFileSync(path.join(folder,name)).equals(bytes)) {console.error('Scan changed '+name);process.exitCode=1;return;}}process.exitCode=code??1;});
