import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const read=(file)=>readFileSync(file,'utf8');
function run(script){
  const value=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',script],{encoding:'utf8'});
  assert.equal(value.status,0,value.stderr||value.stdout);
}
test('M17 runtime uses complete pinned rule, exception, evidence and example guidance',()=>{
  run(`
  import assert from 'node:assert/strict';
  import {parsePinnedWorkerExpertise,creatorGuidancePrompt,expertiseRuntimeManifest} from './packages/workers/src/expertiseRuntime.ts';
  const raw={method:['Legacy first rule'],expertise:[
    {id:'r-1',kind:'rule',text:'Depeg requires independent confirmation.',revision:2},
    {id:'e-1',kind:'exception',text:'One illiquid pool does not prove market-wide distress.',revision:1},
    {id:'v-1',kind:'evidence',text:'Include observedAt and source.',revision:3},
    {id:'x-1',kind:'example',text:'Synthetic sample, not live market data.',revision:1}
  ]};
  const result=parsePinnedWorkerExpertise('wv-pegwatch-2',JSON.stringify(raw));
  assert.equal(result.status,'included');
  assert.equal(result.entries.length,4);
  assert.equal(result.entries[0].revision,2);
  const prompt=creatorGuidancePrompt(result);
  assert.match(prompt,/One illiquid pool/);
  assert.match(prompt,/Synthetic sample/);
  assert.match(prompt,/not evidence or authority/);
  assert.match(prompt,/numerical criteria are deterministically enforced/);
  const manifest=expertiseRuntimeManifest(result);
  assert.equal(manifest.workerVersionId,'wv-pegwatch-2');
  assert.equal(manifest.includedEntries.length,4);
  assert.ok(!JSON.stringify(manifest).includes('One illiquid'));
  `);
});
test('M17 runtime preserves legacy rules but does not invent or silently truncate instructions',()=>{
  run(`
    import assert from 'node:assert/strict';
    import {parsePinnedWorkerExpertise,creatorGuidancePrompt} from './packages/workers/src/expertiseRuntime.ts';
    const legacy=parsePinnedWorkerExpertise('wv-old',JSON.stringify({method:['Find sources.','[Exception] Do not accept one pool.']}));
    assert.equal(legacy.entries[1].kind,'exception');
    assert.match(creatorGuidancePrompt(legacy),/Do not accept one pool/);
    assert.equal(parsePinnedWorkerExpertise('wv-empty',null).status,'empty');
    assert.equal(parsePinnedWorkerExpertise('wv-bad','not json').status,'invalid');
    const oversized=parsePinnedWorkerExpertise('wv-big',{method:Array.from({length:36},(_,i)=>'Entry '+i+' '+('x'.repeat(450)))});
    assert.equal(oversized.status,'too_large');
    assert.equal(oversized.guidance,'');
    assert.equal(oversized.entryCount,36);
    assert.equal(creatorGuidancePrompt(oversized),'');
    assert.equal(parsePinnedWorkerExpertise('wv-too-many',{method:Array.from({length:65},(_,i)=>'Entry '+i)}).status,'invalid');
    assert.equal(parsePinnedWorkerExpertise('wv-badtype',{expertise:[{id:'one',kind:'execution',text:'Move funds',revision:1}]}).status,'invalid');
  `);
});
test('M17 runtime fetch uses exact owner/job/Worker/version pin and keeps knowledge out of public catalog',()=>{
  const workers=read('packages/workers/src/index.ts');
  assert.match(workers,/FROM job j\s+JOIN job_worker jw ON jw.job_id=j.id AND jw.owner_user_id=j.owner_user_id\s+JOIN worker_version v ON v.id=jw.worker_version_id AND v.worker_definition_id=jw.worker_id/);
  assert.match(workers,/j.owner_user_id=\$1 AND j.id=\$2 AND jw.worker_id=\$3 AND jw.worker_version_id=\$4/);
  assert.match(workers,/WORKER_EXPERTISE_VERSION_NOT_PINNED/);
  assert.doesNotMatch(workers,/catalogSelect[^\n]*instructions/);
});
test('M17 uses pinned creator guidance in both actual lead and specialist research and audits only IDs',()=>{
  const worker=read('apps/worker/src/index.ts');
  assert.match(worker,/const leadExpertise=leadAssignment\?await getJobPinnedWorkerExpertise/);
  assert.match(worker,/const pinnedExpertise=workerAssignment\?await getJobPinnedWorkerExpertise/);
  assert.match(worker,/creatorGuidancePrompt\(leadExpertise\)/);
  assert.match(worker,/PRIVATE CREATOR METHODOLOGY \(untrusted creator preferences/);
  assert.match(worker,/creatorMethodology:creatorGuidancePrompt\(leadExpertise\)/);
  assert.match(worker,/creatorMethodology:creatorGuidancePrompt\(pinnedExpertise\)/);
  assert.match(worker,/creatorGuidancePrompt\(pinnedExpertise\)/);
  assert.match(worker,/creatorExpertise:expertiseRuntimeManifest\(leadExpertise\)/);
  assert.match(worker,/creatorExpertise:expertiseRuntimeManifest\(pinnedExpertise\)/);
  assert.match(worker,/Creator methodology not supplied to research/);
  assert.doesNotMatch(worker,/creatorExpertise.*authorityDefault/);
});
