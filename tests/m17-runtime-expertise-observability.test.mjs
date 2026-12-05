import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const read=(path)=>readFileSync(path,'utf8');
function invoke(source){
  const result=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',source],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
}
test('2C-A methodology proof is based on a completed research model call, not a saved draft',()=>{
  invoke(`
    import assert from 'node:assert/strict';
    import {assessJobWorkerMethodology} from './packages/workers/src/expertiseRuntime.ts';
    const pinned={workerId:'pegwatch',workerName:'PegWatch',workerVersionId:'wv-two',role:'lead',instructions:{expertise:[
      {id:'r1',kind:'rule',text:'Require liquid market evidence.',revision:1},
      {id:'e1',kind:'exception',text:'An illiquid pool is not a market-wide depeg.',revision:2}
    ]}};
    const valid={id:'mr-real',workerId:'pegwatch',taskKind:'research-web',contextManifest:{creatorExpertise:{workerVersionId:'wv-two',status:'included',entryCount:2,includedEntries:[{id:'r1',kind:'rule',revision:1},{id:'e1',kind:'exception',revision:2}]}}};
    const proved=assessJobWorkerMethodology(pinned,[valid],true);
    assert.equal(proved.state,'supplied');
    assert.equal(proved.verifiedModelRunId,'mr-real');
    assert.equal(proved.entryCount,2);
    assert.ok(!JSON.stringify(proved).includes('illiquid pool'));
    assert.equal(assessJobWorkerMethodology(pinned,[],true).state,'unverified');
    assert.equal(assessJobWorkerMethodology(pinned,[],false).state,'pending');
    assert.equal(assessJobWorkerMethodology(pinned,[{...valid,taskKind:'research-coverage-correction'}],true).state,'unverified');
    assert.equal(assessJobWorkerMethodology(pinned,[{...valid,workerId:'other-worker'}],true).state,'unverified');
    assert.equal(assessJobWorkerMethodology(pinned,[{...valid,contextManifest:{}}],true).state,'unverified');
    assert.equal(assessJobWorkerMethodology(pinned,[{...valid,contextManifest:{creatorExpertise:{...valid.contextManifest.creatorExpertise,includedEntries:[{id:'r1',kind:'rule',revision:1},{id:'e1',kind:'exception',revision:1}]}}}],true).state,'unverified');
    assert.equal(assessJobWorkerMethodology(pinned,[{...valid,contextManifest:{creatorExpertise:{...valid.contextManifest.creatorExpertise,workerVersionId:'wv-three'}}}],true).state,'unverified');
    const legacy={...pinned,workerVersionId:'wv-old',instructions:{method:[]}};
    assert.equal(assessJobWorkerMethodology(legacy,[{...valid,contextManifest:{creatorExpertise:{workerVersionId:'wv-old',status:'empty',entryCount:0,includedEntries:[]}}}],true).reason,'no_expertise_in_pinned_version');
    const broken={...pinned,instructions:{expertise:[{id:'bad',kind:'execute',text:'Trade',revision:1}]}};
    const invalid={...valid,contextManifest:{creatorExpertise:{workerVersionId:'wv-two',status:'invalid',entryCount:1,includedEntries:[]}}};
    assert.equal(assessJobWorkerMethodology(broken,[invalid],true).state,'not_supplied');
    const supporting={...pinned,role:'supporting'};
    assert.equal(assessJobWorkerMethodology(supporting,[valid],true).state,'unverified');
    assert.equal(assessJobWorkerMethodology(supporting,[{...valid,taskKind:'specialist-web-research'}],true).state,'supplied');
  `);
});
test('2C-A methodology proof endpoint enforces Job ownership and pins, exposes redacted audit summary',()=>{
  const workers=read('packages/workers/src/index.ts');
  const api=read('apps/api/src/server.ts');
  const frontend=read('apps/web/src/components/JobWorkspace.tsx');
  const workApi=read('apps/web/src/platform/workApi.ts');
  assert.match(workers,/getJobMethodologyProvenance\(ownerUserId:string,jobId:string\)/);
  assert.match(workers,/jw\.owner_user_id=j\.owner_user_id/);
  assert.match(workers,/j\.owner_user_id=\$1 AND j\.id=\$2/);
  assert.match(workers,/FROM model_run\s+WHERE owner_user_id=\$1 AND job_id=\$2 AND status='completed'/);
  assert.match(api,/getJobMethodologyProvenance\(identity\.appUserId,jobId\)/);
  assert.match(api,/if \(!job\) return writeJson\(res, 404/);
  assert.match(workApi,/fetchJobMethodologyProvenance/);
  assert.match(frontend,/Worker methodology/);
  assert.match(frontend,/Supplied to model/);
  assert.match(frontend,/Not verifiable/);
  assert.match(frontend,/Pinned version:/);
  assert.doesNotMatch(workers,/SELECT [^\n]*creatorMethodologyText/);
});
test('2C-A runtime logs creator-methodology state only after its completed model-run manifest',()=>{
  const source=read('apps/worker/src/index.ts');
  const specialist=source.indexOf("await recordCompletedRun(task,report,'specialist-web-research'");
  const lead=source.indexOf("await recordCompletedRun(task,research,'research-web'");
  assert.ok(specialist>0&&lead>specialist);
  assert.ok(source.indexOf("title:pinnedExpertise?.status==='included'",specialist)>specialist);
  assert.ok(source.indexOf("title:leadExpertise?.status==='included'",lead)>lead);
  assert.ok(source.indexOf('Creator methodology not supplied to research',lead)>lead);
});
