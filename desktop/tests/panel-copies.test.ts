import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, readFile, rm, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { isPanelCopyRequest, isPanelCopyResult, isEnginePanelCopyJob } from '../contracts';
import { ServiceClient } from '../service-client';
import { DesktopProjects } from '../projects';
import { MediaRegistry } from '../media-registry';

test('numbered-copy bridge rejects renderer paths and inconsistent jobs', () => {
  assert.equal(isPanelCopyRequest({action:'start',directory:'C:\\private'}),false);
  assert.equal(isPanelCopyRequest({action:'open-folder',jobId:'known',path:'C:\\private'}),false);
  assert.equal(isPanelCopyRequest({action:'start'}),true);
  assert.equal(isEnginePanelCopyJob({kind:'panel-copy-job',projectId:'p',revision:0,jobId:'j',state:'ready',completed:1,total:2,message:'',folderPath:'C:\\folder'}),false);
  assert.equal(isPanelCopyResult({kind:'panel-copy-job',projectId:'p',revision:0,jobId:'j',state:'ready',completed:1,total:1,message:'',folderName:'copy',folderPath:'secret'}),false);
});

test('native copy choices, drafts, approved folders, revisions and source bytes',async()=>{
  const folder=await mkdtemp(path.join(os.tmpdir(),'manhwa-copy-desktop-'));
  const image=path.join(folder,'a.png');const filename=path.join(folder,'project.json');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZioAAAAASUVORK5CYII=','base64');
  await writeFile(image,png);await writeFile(filename,JSON.stringify({name:'Copies',panels:[{path:image}]}));
  const output=path.join(folder,'output');await mkdir(output);
  const client=new ServiceClient(path.resolve(__dirname,'../../..'));
  let chosen:string|null=null;const opened:string[]=[];
  try{
    assert.equal((await client.start()).state,'ready');
    const projects=new DesktopProjects(client,new MediaRegistry(),async()=>filename,()=>{},{
      copyFolder:async()=>chosen,openCopyFolder:async directory=>{opened.push(directory);},save:async()=>null,unsaved:async()=>'discard',recovery:async()=>'saved',changed:()=>{},
    });
    await projects.open();const id=projects.summary!.projectId;
    assert.equal((await projects.panelCopies(id,0,{action:'start'})).kind,'cancelled');
    assert.deepEqual(await readdir(output),[]);
    await projects.storyAction(id,0,{action:'draft',dirty:true});chosen=output;
    assert.equal((await projects.panelCopies(id,0,{action:'start'})).kind,'error');
    await projects.storyAction(id,0,{action:'draft',dirty:false});
    let result=await projects.panelCopies(id,0,{action:'start'});
    assert.equal(result.kind,'panel-copy-job',JSON.stringify(result));if(result.kind!=='panel-copy-job')throw new Error('No job');
    const until=Date.now()+5000;
    while(result.kind==='panel-copy-job'&&result.state==='copying'){
      if(Date.now()>until)throw new Error('Copy timed out');await new Promise(r=>setTimeout(r,25));
      result=await projects.panelCopies(id,0,{action:'status',jobId:result.jobId});
    }
    assert.ok(result.kind==='panel-copy-job'&&result.state==='ready',JSON.stringify(result));
    assert.equal('folderPath' in result,false);
    await projects.panelCopies(id,0,{action:'open-folder',jobId:result.jobId});
    assert.equal(opened.length,1);assert.equal(path.dirname(opened[0]),output);
    assert.deepEqual(await readFile(path.join(opened[0],'001.png')),png);
    assert.deepEqual(await readFile(image),png);assert.equal(projects.summary!.revision,0);
    const engine = await client.panelCopies(id,0,'status',{jobId:result.jobId});
    const originalCopies = client.panelCopies.bind(client);
    let release!: (value: typeof engine) => void;
    client.panelCopies = async () => new Promise<typeof engine>(resolve => { release = resolve; });
    const late = projects.panelCopies(id,0,{action:'status',jobId:result.jobId});
    await projects.edit(id,0,'Changed'); release(engine);
    assert.equal((await late).kind,'error','A late result must not restore an obsolete folder grant');
    client.panelCopies = originalCopies;
    assert.equal((await projects.panelCopies(id,1,{action:'open-folder',jobId:result.jobId})).kind,'error');assert.equal(opened.length,1);
    assert.equal((await projects.panelCopies(id,1,{action:'start'})).kind,'panel-copy-job','An obsolete response must not block the next copy');
  }finally{client.stop();assert.equal(path.dirname(folder),path.resolve(os.tmpdir()));assert.ok(path.basename(folder).startsWith('manhwa-copy-desktop-'));await rm(folder,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});
