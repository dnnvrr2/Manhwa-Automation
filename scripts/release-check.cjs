const {mkdirSync,mkdtempSync,readFileSync,writeFileSync}=require('node:fs');
const {spawn,execFileSync}=require('node:child_process');const path=require('node:path');
const root=path.resolve(__dirname,'..');mkdirSync(path.join(root,'build'),{recursive:true});
const fixture=mkdtempSync(path.join(root,'build/release-check-fixtures-'));
execFileSync(path.join(root,'.venv/Scripts/python.exe'),['scripts/export-fixtures.py',fixture],{cwd:root,windowsHide:true});
writeFileSync(path.join(fixture,'script.txt'),'one two\nthree four');
writeFileSync(path.join(fixture,'transcript.json'),JSON.stringify({segments:[{text:'one two',start_time:0,end_time:2,words:[{text:'one',start_time:0,end_time:1},{text:'two',start_time:1,end_time:2}]},{text:'three four',start_time:2,end_time:4,words:[{text:'three',start_time:2,end_time:3},{text:'four',start_time:3,end_time:4}]}]}));
const packaged=process.argv.includes('--packaged');
const env={...process.env,MANHWA_CHECK_PROJECTS:JSON.stringify([path.join(fixture,'New chapter.json')]),MANHWA_CHECK_IMPORTS:JSON.stringify([[path.join(fixture,'red.png'),path.join(fixture,'blue.png')],[path.join(fixture,'red.png'),path.join(fixture,'blue.png')]]),
MANHWA_CHECK_STORY_CHOICES:JSON.stringify(['script.txt','voice.wav','transcript.json'].map(n=>path.join(fixture,n))),MANHWA_CHECK_EXPORT_CHOICES:JSON.stringify([path.join(fixture,'final.mp4')]),
MANHWA_CHECK_COPY_CHOICES:JSON.stringify([null,fixture]),MANHWA_CHECK_DECISIONS:JSON.stringify({save:[null,path.join(fixture,'New chapter.json'),path.join(fixture,'New chapter.json'),path.join(fixture,'Image project.json')],unsaved:[],recovery:[]}),MANHWA_CHECK_RELEASE_FIXTURE:fixture,MANHWA_RENDER_CACHE:path.join(fixture,'render-cache'),MANHWA_CHECK_OUTPUT:path.join(root,'build/packaged-release-check')};
delete env.ELECTRON_RUN_AS_NODE;delete env.MANHWA_DEV_URL;
if(packaged){env.PATH=path.join(process.env.SystemRoot,'System32');env.MANHWA_PYTHON='C:\\missing-python\\python.exe';}
const exe=process.env.MANHWA_RELEASE_EXECUTABLE||path.join(root,'dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe');
const child=spawn(packaged?exe:require('electron'),[...(packaged?[]:['.']),'--startup-check','--release-check'],{cwd:root,env,windowsHide:true,stdio:'inherit'});
const timer=setTimeout(()=>{child.kill();process.exitCode=1;},150000);
child.on('error',e=>{clearTimeout(timer);console.error(e);process.exitCode=1;});child.on('exit',code=>{clearTimeout(timer);process.exitCode=code??1;
if(code===0){const report=JSON.parse(readFileSync(path.join(packaged?env.MANHWA_CHECK_OUTPUT:path.join(root,'build'),'frontend-release-check.json'),'utf8'));if(!report.ok||report.details.engineVersion!==require('../package.json').version||report.details.packaged!==packaged)process.exitCode=1;}});
