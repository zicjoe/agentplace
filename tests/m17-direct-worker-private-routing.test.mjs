import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const source = (path) => readFileSync(path,'utf8');

function run(input) {
  const result = spawnSync(process.execPath, ['--experimental-strip-types','--input-type=module','-e',input],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr || result.stdout);
}

test('M17 private Worker binding uses only the owner-installed exact version and rejects unavailable Workers', () => {
  run(`
    import assert from 'node:assert/strict';
    import {directWorkerBinding,isDirectWorkerLead} from './apps/worker/src/directWorkerBinding.ts';
    const own={id:'worker-pegwatch',versionId:'wv-private-pegwatch-2',status:'standby',trustStatus:'tested'};
    const binding=directWorkerBinding('worker-pegwatch',own);
    assert.deepEqual(binding,{workerId:'worker-pegwatch',workerVersionId:'wv-private-pegwatch-2'});
    assert.equal(isDirectWorkerLead(binding,'worker-pegwatch'),true);
    assert.equal(isDirectWorkerLead(binding,'w-researcher'),false);
    assert.equal(directWorkerBinding('wrong-worker',own),null);
    assert.equal(directWorkerBinding('worker-pegwatch',null),null);
    assert.equal(directWorkerBinding('worker-pegwatch',{...own,status:'paused'}),null);
    assert.equal(directWorkerBinding('worker-pegwatch',{...own,status:'removed'}),null);
    assert.equal(directWorkerBinding('worker-pegwatch',{...own,status:'blocked'}),null);
    assert.equal(directWorkerBinding('worker-pegwatch',{...own,status:'limited'}),null);
    assert.equal(directWorkerBinding('worker-pegwatch',{...own,trustStatus:'quarantined'}),null);
    assert.equal(directWorkerBinding('worker-pegwatch',{...own,versionId:''}),null);
  `);
});

test('M17 Worker conversation forces owner-installed private release into Router and never substitutes Crypto Researcher',()=>{
  const worker=source('apps/worker/src/index.ts');
  assert.match(worker,/getUserWorker\(task\.ownerUserId, context\.workerId\)/);
  assert.match(worker,/directWorkerBinding\(context\.workerId, directInstalled\)/);
  assert.match(worker,/directBinding\.workerVersionId/);
  assert.match(worker,/forcedLeadWorkerId = context\.scope === 'worker'/);
  assert.match(worker,/const forcedSupportingWorkerIds = context\.scope === 'worker' \? \[\]/);
  assert.match(worker,/\{ forcedWorkerVersionIds \}/);
  assert.match(worker,/if \(directBinding && !isDirectWorkerLead\(directBinding, route\.leadWorkerId\)\)/);
  assert.match(worker,/No substitute Worker was used and no research Job was started/);
});

test('M17 Worker Job pins exact installed release through Job version override and reports actual lead identity',()=>{
  const worker=source('apps/worker/src/index.ts');
  const jobs=source('packages/jobs/src/index.ts');
  assert.match(worker,/workerVersionOverrides: \{ \[directBinding\.workerId\]: directBinding\.workerVersionId \}/);
  assert.match(worker,/getJobPinnedWorkerExpertise\(task\.ownerUserId,jobId,route\.leadWorkerId,leadAssignment\.workerVersionId\)/);
  assert.match(worker,/const exactLead = leadAssignment \? \(await getWorkerCatalogVersions\(\[leadAssignment\.workerVersionId\]\)\)\[0\] : undefined/);
  assert.match(jobs,/draft\.workerVersionOverrides/);
});
