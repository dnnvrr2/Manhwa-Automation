import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MusicChoice } from '../music-choice';
import { listenVideoId } from '../music-listener';

test('only the newest selected recording applies once to its original project snapshot',()=>{
  const choice=new MusicChoice();
  const first=choice.select('project',2);choice.track(first,'old');
  const second=choice.select('project',2);choice.track(second,'new');
  choice.track(first,'late-old');
  assert.equal(choice.take('old','project',2,false),false);
  assert.equal(choice.take('late-old','project',2,false),false);
  assert.equal(choice.take('new','project',2,false),true);
  assert.equal(choice.take('new','project',2,false),false);
});
test('project switch, revision edits, drafts and cancellation suppress automatic import',()=>{
  const choice=new MusicChoice();
  for(const [project,revision,disabled] of [['other',1,false],['project',2,false],['project',1,true]] as const){
    const token=choice.select('project',1);choice.track(token,'job');
    assert.equal(choice.take('job',project,revision,disabled),false);
    assert.equal(choice.take('job','project',1,false),false);
  }
  choice.track(choice.select('project',1),'cancel');choice.cancel('cancel');assert.equal(choice.take('cancel','project',1,false),false);
  choice.track(choice.select('project',1),'manual');choice.clear();assert.equal(choice.take('manual','project',1,false),false);
});
test('listen accepts a single YouTube recording and rejects arbitrary sites or credentials',()=>{
  assert.equal(listenVideoId('aqz-KE-bpKQ'),'aqz-KE-bpKQ');
  assert.equal(listenVideoId('https://www.youtube.com/watch?v=aqz-KE-bpKQ'),'aqz-KE-bpKQ');
  assert.equal(listenVideoId('https://youtu.be/aqz-KE-bpKQ?t=20'),'aqz-KE-bpKQ');
  assert.equal(listenVideoId('https://youtube.com/shorts/aqz-KE-bpKQ'),'aqz-KE-bpKQ');
  for(const value of ['file:///private','https://youtube.com.evil/watch?v=aqz-KE-bpKQ','https://user@youtube.com/watch?v=aqz-KE-bpKQ','https://youtube.com/playlist?list=x','https://youtube.com:8443/watch?v=aqz-KE-bpKQ','bad',null])assert.throws(()=>listenVideoId(value));
});
