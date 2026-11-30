import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { ServiceClient } from '../service-client';
import { DesktopProjects } from '../projects';
import { MediaRegistry } from '../media-registry';
import { isExportRequest, isExportPage, isRenderJob, type ExportResult } from '../contracts';
const root=path.resolve(__dirname,'../../..');
async function fixture() {
  const folder=await mkdtemp(path.join(os.tmpdir(),'manhwa-export-desktop-'));
  execFileSync(path.join(root,'.venv/Scripts/python.exe'),['scripts/export-fixtures.py',folder],{cwd:root,windowsHide:true});
  const client=new ServiceClient(root);assert.equal((await client.start()).state,'ready');const media=new MediaRegistry();
  const events:string[]=[];let choice:string|null=path.join(folder,'output.mp4');
  const projects=new DesktopProjects(client,media,async()=>path.join(folder,'project.json'),()=>{}, { save:async()=>null,unsaved:async()=> 'discard', recovery:async()=> 'saved',changed:()=>{},
    exportVideo:async()=>choice, renderComplete:()=>events.push('ready'),openOutput:async(_,folder)=>{events.push(folder?'folder':'play');} });
  await projects.open(); const id=projects.summary!.projectId;
  return {folder,client,media,projects,id,events,setChoice:(v:string|null)=>{choice=v;},async close(){client.stop();assert.equal(path.dirname(folder),path.resolve(os.tmpdir()));assert.ok(path.basename(folder).startsWith('manhwa-export-desktop-'));await rm(folder,{recursive:true,force:true,maxRetries:5,retryDelay:100});}};
}
test('export bridge accepts only bounded settings and job capabilities without arbitrary paths',()=>{
  assert.equal(isExportRequest({action:'export',path:'C:/private.mp4'}),false);
  assert.equal(isExportRequest({action:'open-folder',path:'C:/private'}),false);
  assert.equal(isExportRequest({action:'status',jobId:'j'}),true);
  assert.equal(isExportRequest({action:'preview',command:'ffmpeg'}),false);
  assert.equal(isRenderJob({kind:'render-job',projectId:'p',revision:0,jobId:'j',mode:'export',state:'ready',stage:'complete',completed:1,total:1,elapsed:2,message:'Ready',outputName:'movie.mp4',duration:1,mediaUrl:'file:///private.mp4'}),false);
});
test('caption drafts guard save/history/render and reset works when disconnected',async()=>{
  const f=await fixture();try {
    const page=await f.projects.exportAction(f.id,0,{action:'read'});assert.ok(isExportPage(page));
    await f.projects.exportAction(f.id,0,{action:'draft',dirty:true}); assert.equal((await f.projects.save(f.id,0,false)).kind,'error');assert.equal((await f.projects.exportAction(f.id,0,{action:'preview'})).kind,'error');
    const changed=await f.projects.exportAction(f.id,0,{action:'settings',settings:{...page.settings,font_size:80},resolution:page.resolution,fps:24});assert.equal(changed.kind,'opened');assert.equal(f.projects.hasEditorDraft,false);
    await f.projects.exportAction(f.id,1,{action:'draft',dirty:true});f.client.stop();await f.projects.exportAction(f.id,1,{action:'draft',dirty:false});assert.equal(f.projects.hasEditorDraft,false);
  } finally {await f.close();}
});
test('completed video is approved by job, notifies once, opens only its output, and revokes on edits',async()=>{
  const f=await fixture();try {
    const before=await readFile(path.join(f.folder,'voice.wav'));f.setChoice(null);assert.equal((await f.projects.exportAction(f.id,0,{action:'export'})).kind,'cancelled');
    f.setChoice(path.join(f.folder,'output.mp4'));let job:ExportResult=await f.projects.exportAction(f.id,0,{action:'export'});assert.ok(isRenderJob(job));
    assert.equal((await f.projects.history(f.id,0,'undo')).kind,'error');
    const end=Date.now()+60000;while(isRenderJob(job)&&job.state==='rendering'&&Date.now()<end){await new Promise(r=>setTimeout(r,100));job=await f.projects.exportAction(f.id,0,{action:'status',jobId:job.jobId});}
    assert.ok(isRenderJob(job));assert.equal(job.state,'ready',job.message);assert.deepEqual(f.events,['ready']);assert.ok(job.mediaUrl);assert.ok(await f.media.resolve(job.mediaUrl!));
    assert.equal(await f.media.resolve(job.mediaUrl!.replace('/video','/audio')),null);
    await f.projects.exportAction(f.id,0,{action:'status',jobId:job.jobId});await f.projects.exportAction(f.id,0,{action:'play-output',jobId:job.jobId});await f.projects.exportAction(f.id,0,{action:'open-folder',jobId:job.jobId});
    assert.deepEqual(f.events,['ready','play','folder']);assert.equal((await f.projects.exportAction(f.id,0,{action:'play-output',jobId:'arbitrary'})).kind,'error');
    await f.projects.edit(f.id,0,'Changed');assert.equal(await f.media.resolve(job.mediaUrl!),null);assert.deepEqual(await readFile(path.join(f.folder,'voice.wav')),before);
  } finally {await f.close();}
});

test('fill behind uses the completed 4:5 export and saves a separate 9:16 job', async()=>{
  const f=await fixture();try {
    const file=path.join(f.folder,'project.json');const data=JSON.parse(await readFile(file,'utf8'));data.resolution=[288,360];await writeFile(file,JSON.stringify(data));
    await f.projects.open(true);const id=f.projects.summary!.projectId,revision=f.projects.summary!.revision;
    let job=await f.projects.exportAction(id,revision,{action:'export'});assert.ok(isRenderJob(job));
    const finish=async(initial:ExportResult)=>{let result=initial;const end=Date.now()+60000;while(isRenderJob(result)&&result.state==='rendering'&&Date.now()<end){await new Promise(r=>setTimeout(r,100));result=await f.projects.exportAction(id,revision,{action:'status',jobId:result.jobId});}assert.ok(isRenderJob(result));assert.equal(result.state,'ready',result.message);return result;};
    job=await finish(job);const original=await readFile(path.join(f.folder,'output.mp4'));const url=job.mediaUrl!;
    f.setChoice(null);assert.equal((await f.projects.exportAction(id,revision,{action:'fill-behind',jobId:job.jobId})).kind,'cancelled');assert.ok(await f.media.resolve(url));
    f.setChoice(path.join(f.folder,'vertical.mp4'));
    const converted=await finish(await f.projects.exportAction(id,revision,{action:'fill-behind',jobId:job.jobId}));
    assert.deepEqual(converted.resolution,[288,512]);assert.equal(await f.media.resolve(url),null);assert.ok(await f.media.resolve(converted.mediaUrl!));
    assert.deepEqual(await readFile(path.join(f.folder,'output.mp4')),original);assert.deepEqual(f.projects.summary!.resolution,[288,360]);assert.deepEqual(f.events,['ready','ready']);
  }finally{await f.close();}
});

