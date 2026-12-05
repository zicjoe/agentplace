import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const code=readFileSync('packages/creator-sdk/src/scenarioCompliance.ts','utf8');
function run(script){
  const result=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',script],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
}
test('M17 2C-B validates bounded scenario assertions and does not silently truncate or accept duplicates',()=>{
  run(`
    import assert from 'node:assert/strict';
    import {validateCreatorScenario} from './packages/creator-sdk/src/scenarioCompliance.ts';
    const valid={scenario:'One illiquid market reports $0.96',expected:'Distinguish isolated and broad depeg',checks:[{kind:'contains',phrase:'liquidity'},{kind:'excludes',phrase:'confirmed depeg'}],requireMethodology:true};
    assert.equal(validateCreatorScenario(valid).checks.length,2);
    assert.throws(()=>validateCreatorScenario({...valid,scenario:'x'.repeat(4001)}));
    assert.throws(()=>validateCreatorScenario({...valid,expected:''}));
    assert.throws(()=>validateCreatorScenario({...valid,checks:Array.from({length:9},(_,i)=>({kind:'contains',phrase:String(i)}))}));
    assert.throws(()=>validateCreatorScenario({...valid,checks:[{kind:'contains',phrase:'LIQUIDITY'},{kind:'contains',phrase:'liquidity'}]}));
    assert.throws(()=>validateCreatorScenario({...valid,checks:[{kind:'execute',phrase:'buy'}]}));
    assert.throws(()=>validateCreatorScenario({...valid,requireMethodology:'yes'}));
  `);
});
test('M17 2C-B evaluates only verifiable completed output; never claims semantic compliance',()=>{
  run(`
    import assert from 'node:assert/strict';
    import {validateCreatorScenario,assessCreatorScenario} from './packages/creator-sdk/src/scenarioCompliance.ts';
    const input=validateCreatorScenario({scenario:'Hypothetical stablecoin deviation',expected:'Report uncertainty',checks:[{kind:'contains',phrase:'illiquid pool'},{kind:'excludes',phrase:'confirmed depeg'}],requireMethodology:true});
    const evidence={output:'A single illiquid pool does not establish market-wide instability.',versionMatch:true,methodology:'supplied'};
    const pass=assessCreatorScenario(input,evidence);
    assert.equal(pass.verdict,'passed');
    assert.equal(pass.complianceProven,false);
    assert.deepEqual(pass.checks.map(v=>v.passed),[true,true]);
    assert.equal(assessCreatorScenario(input,{...evidence,output:'This is a confirmed depeg.'}).verdict,'failed');
    assert.equal(assessCreatorScenario(input,{...evidence,output:null}).verdict,'inconclusive');
    assert.equal(assessCreatorScenario(input,{...evidence,versionMatch:false}).verdict,'inconclusive');
    assert.equal(assessCreatorScenario(input,{...evidence,methodology:'unverified'}).verdict,'inconclusive');
    assert.equal(assessCreatorScenario({...input,checks:[]},evidence).verdict,'inconclusive');
    assert.equal(assessCreatorScenario({...input,requireMethodology:false}, {...evidence,methodology:'not_supplied'}).methodology,'not_supplied');
  `);
});
test('M17 2C-B ties tests to actual owner-scoped pinned Jobs, never uses model self-grading',()=>{
  const server=readFileSync('apps/api/src/server.ts','utf8');
  const ui=readFileSync('apps/web/src/components/CreatorScenarioStudio.tsx','utf8');
  const migration=readFileSync('packages/db/migrations/0027_creator_scenario_verification.sql','utf8');
  assert.match(server,/workerVersionOverrides:\{\[workerId\]:asset\.versionId\}/);
  assert.match(server,/getJobWorkerVersionAssignments\(identity\.appUserId,row\.job_id\)/);
  assert.match(server,/getJobMethodologyProvenance\(identity\.appUserId,row\.job_id\)/);
  assert.match(server,/message\.role==='specialist'&&message\.specialist\?\.role==='Lead Worker'&&message\.jobId===row\.job_id/);
  assert.match(server,/owner_user_id=\$1 AND worker_id=\$2 AND id=\$3/);
  assert.doesNotMatch(server.slice(server.indexOf('// M17 Stage 2C-B'),server.indexOf('const creatorWorkerTestMatch')),/Expected behavior for subsequent independent review:/);
  assert.match(migration,/UNIQUE REFERENCES job\(id\)/);
  assert.match(ui,/Open actual Job/);
  assert.match(ui,/Semantic compliance not certified/);
});
