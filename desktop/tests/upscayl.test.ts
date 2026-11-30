import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPanelQualityJob, isUpscaylRequest, isUpscaylJob } from '../upscayl-contracts';

test('Upscayl bridge accepts panel selections and rejects arbitrary paths and invalid jobs', () => {
  assert.equal(isUpscaylRequest({ action: 'start', selection: 'all', model: 'digital-art-4x', scale: 4 }), true);
  assert.equal(isUpscaylRequest({ action: 'start', selection: [1,3], model: 'digital-art-4x', scale: 2 }), true);
  assert.equal(isUpscaylRequest({ action: 'start', selection: [1,1], model: 'digital-art-4x', scale: 2 }), false);
  assert.equal(isUpscaylRequest({ action: 'start', selection: [1], model: '../model', scale: 2 }), false);
  assert.equal(isUpscaylRequest({ action: 'choose-engine', executable: 'some-program.exe' }), false);
  assert.equal(isUpscaylJob({ kind:'upscayl-job',projectId:'p',revision:0,jobId:'12345678-1234-1234-1234-123456789abc',state:'running',completed:5,total:1,message:'' }), false);
});

test('quality scan boundary validates selections and rejects arbitrary image paths', () => {
  assert.equal(isUpscaylRequest({action:'scan-quality'}), true);
  assert.equal(isUpscaylRequest({action:'scan-quality',path:'private.png'}), false);
  const job = {kind:'panel-quality-job', projectId:'p',revision:0,jobId:'12345678-1234-1234-1234-123456789abc',state:'ready',completed:3,total:3,indices:[1],flagged:1,lowResolution:1,blurry:0,skipped:0,message:'Found one'};
  assert.equal(isPanelQualityJob(job), true);
  assert.equal(isPanelQualityJob({...job,indices:[1,1]}), false);
  assert.equal(isPanelQualityJob({...job,indices:[3]}), false);
  assert.equal(isPanelQualityJob({...job,state:'running'}), false);
});
