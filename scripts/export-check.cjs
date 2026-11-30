const {mkdirSync,mkdtempSync,readFileSync}=require('node:fs');
const {spawn,execFileSync}=require('node:child_process');
const path=require('node:path');const root=path.resolve(__dirname,'..');mkdirSync(path.join(root,'build'),{recursive:true});
const folder=mkdtempSync(path.join(root,'build/export-check-fixtures-'));
execFileSync(path.join(root,'.venv/Scripts/python.exe'),['scripts/export-fixtures.py',folder],{cwd:root,windowsHide:true});
const packaged=process.argv.includes('--packaged');
const env={...process.env,MANHWA_CHECK_PROJECTS:JSON.stringify([path.join(folder,'project.json'),path.join(folder,'saved.json'),path.join(folder,'missing.json'),path.join(folder,'cancel.json')]),
 MANHWA_CHECK_EXPORT_CHOICES:JSON.stringify([null,path.join(folder,'final.mp4'),path.join(folder,'cancel.mp4')]),MANHWA_CHECK_EXPORT_FIXTURE:folder,
 MANHWA_CHECK_DECISIONS:JSON.stringify({save:[path.join(folder,'saved.json')],unsaved:['cancel','discard','save'],recovery:[]}),MANHWA_CHECK_OUTPUT:path.join(root,'build/packaged-export-check'),MANHWA_RENDER_CACHE:path.join(folder,'render-cache')};
delete env.ELECTRON_RUN_AS_NODE;delete env.MANHWA_DEV_URL;
if(packaged){env.PATH=path.join(process.env.SystemRoot,'System32');env.MANHWA_PYTHON='C:\\missing-python\\python.exe';}
const child=spawn(packaged?path.join(root,'dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe'):require('electron'),[...(packaged?[]:['.']),'--startup-check','--export-check'],{cwd:root,env,windowsHide:true,stdio:'inherit'});
const timer=setTimeout(()=>{child.kill();process.exitCode=1;},180000);
child.on('error',error=>{clearTimeout(timer);console.error(error);process.exitCode=1;});
child.on('exit',code=>{clearTimeout(timer);if(code===0){const report=JSON.parse(readFileSync(path.join(packaged?env.MANHWA_CHECK_OUTPUT:path.join(root,'build'),'frontend-export-check.json'),'utf8'));if(!report.ok||report.details.engineVersion!==require('../package.json').version||report.details.packaged!==packaged){console.error('Wrong M9 runtime');process.exitCode=1;return;}}process.exitCode=code??1;});
