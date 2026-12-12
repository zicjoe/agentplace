import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

const migration=readFileSync('packages/db/migrations/0032_first_party_research_compatibility.sql','utf8');
const rows=[...migration.matchAll(/\('(w-[^']+)','(wv-[^']+)','([^']+)','(primary|supporting)'\)/g)].map(([,worker_id,worker_version_id,canonical_capability_id,suitability])=>({worker_id,worker_version_id,canonical_capability_id,suitability}));
const router=readFileSync('packages/router/src/index.ts','utf8');
const worker=readFileSync('apps/worker/src/index.ts','utf8');
const core=['research.web.search','research.web.read','research.source.extract'];
function run(code){
  const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',`import assert from 'node:assert/strict';
    import {assessExplicitWorker} from './packages/router/src/explicitWorkerEligibility.ts';
    import {selectAutomaticSpecialists} from './packages/router/src/selectiveCollaboration.ts';
    const rows=${JSON.stringify(rows)}; const core=${JSON.stringify(core)};
    ${code}`],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
}
test('repair applies only to exact trusted first-party versions and authority-free read registry entries',()=>{
  assert.equal(rows.length,43);
  const canonical=Array.from({length:32},(_,i)=>i+1).filter(i=>[4,7,8,14,25].includes(i));
  const fileNames={4:'0004_intelligence_capabilities.sql',7:'0007_core_intelligence_fabric.sql',8:'0008_zero_cost_intelligence_hardening.sql',14:'0014_transfer_capability_alignment.sql',25:'0025_token_identity_evidence_capability.sql'};
  const seed=canonical.map(i=>readFileSync('packages/db/migrations/'+fileNames[i],'utf8')).join('\n');
  for(const r of rows){assert.ok(seed.includes(`('${r.canonical_capability_id}'`),r.canonical_capability_id);assert.doesNotMatch(r.canonical_capability_id,/\.execute$|^asset\.transfer$|^perps\./);}
  assert.match(migration,/v\.worker_definition_id=i\.worker_id AND v\.retired_at IS NULL/);
  assert.match(migration,/d\.origin='agentplace-original' AND d\.trust_status='agentplace'/);
  assert.match(migration,/c\.effect='read' AND c\.authority_requirement='none'/);
  assert.doesNotMatch(migration,/\b(?:UPDATE|DELETE FROM|ALTER TABLE)\s+(?:user_worker|worker_version|job_worker|canonical_capability|capability_implementation|mandate)\b/i);
});
test('new release declarations equal the registered routes; old versions retain equivalent repair mappings',()=>{
  for(const id of ['defi','stablecoin','perps']){
    const old=rows.filter(r=>r.worker_version_id===`wv-${id}-1`).map(r=>r.canonical_capability_id).sort();
    const latest=rows.filter(r=>r.worker_version_id===`wv-${id}-2`).map(r=>r.canonical_capability_id).sort();
    assert.deepEqual(old,latest);
    const versionLine=migration.split('\n').find(line=>line.startsWith(`SELECT 'wv-${id}-2',v.worker_definition_id`));
    const contractLine=migration.split('\n').find(line=>line.startsWith(`SELECT 'wv-${id}-2','Research`));
    for(const line of [versionLine,contractLine]){
      const match=line.match(/'(\["[^']*"\])'::jsonb$/);
      assert.deepEqual(JSON.parse(match[1]).sort(),latest);
    }
  }
  assert.equal(migration.match(/'1\.0\.1'/g).length,3);
  assert.deepEqual(rows.filter(r=>r.worker_id==='w-perps'&&r.worker_version_id==='wv-perps-1').map(r=>r.canonical_capability_id),core);
});
test('actual existing DeFi installation is compatible with the explicit lending investigation after repair',()=>run(`const requested=[...core,'protocol.yield.read','protocol.metrics.read','protocol.tvl.read'];
  const matched=rows.filter(r=>r.worker_version_id==='wv-defi-1'&&requested.includes(r.canonical_capability_id)).map(r=>r.canonical_capability_id);
  const input={installedVersionId:'wv-defi-1',catalogVersionId:'wv-defi-1',eligible:true,matchedCapabilityIds:matched,routableReadCapabilityIds:requested,inTeam:true};
  assert.equal(assessExplicitWorker({...input,matchedCapabilityIds:[]}).reason,'no_compatible_capability');
  const result=assessExplicitWorker(input);assert.equal(result.status,'accepted');assert.ok(result.routableMatchedCapabilityIds.includes('protocol.yield.read'));
  assert.equal(result.installedVersionId,'wv-defi-1');
  const selection=selectAutomaticSpecialists({leadWorkerId:'w-researcher',supportingWorkerIds:['w-defi'],workers:[{id:'w-researcher',name:'Crypto Researcher',origin:'agentplace-original'},{id:'w-defi',name:'DeFi Manager',origin:'agentplace-original'}],compatibility:rows,requestedReadCapabilities:requested,enabled:false});
  assert.deepEqual(selection.supportingWorkerIds,['w-defi']);assert.equal(selection.decisions[0].reason,'protected_team');`));
test('explicit routing rejects missing, mismatched and ineligible pins, write-only or unavailable matches, and omitted members',()=>run(`const input={installedVersionId:'wv-defi-1',catalogVersionId:'wv-defi-1',eligible:true,matchedCapabilityIds:['protocol.yield.read'],routableReadCapabilityIds:['protocol.yield.read'],inTeam:true};
  const cases=[[{installedVersionId:undefined},'installed_version_unavailable'],[{catalogVersionId:'wv-defi-2'},'pinned_version_unavailable'],[{eligible:false},'worker_ineligible'],[{matchedCapabilityIds:[]},'no_compatible_capability'],[{matchedCapabilityIds:['swap.execute']},'no_routable_read_capability'],[{routableReadCapabilityIds:[]},'no_routable_read_capability'],[{inTeam:false},'not_in_routed_team']];
  for(const [change,reason] of cases){const result=assessExplicitWorker({...input,...change});assert.equal(result.status,'rejected');assert.equal(result.reason,reason);}`));
test('Router persists explicit eligibility and exact versions before Job creation; refusal still stops execution',()=>{
  assert.match(router,/activeVersionByWorker\.get\(row\.worker_id\)===row\.worker_version_id/);
  assert.match(router,/if\(candidate\.explicitSelection\.status==='rejected'\)status='blocked'/);
  assert.match(router,/candidate\.collaborationVersionId=candidate\.evaluatedVersionId/);
  assert.match(router,/c\.collaborationSelection\|\|c\.explicitSelection\|\|c\.workerId/);
  assert.ok(router.indexOf('assessExplicitWorker({')<router.indexOf('INSERT INTO route_decision'));
  assert.match(worker,/explicitWorkerIds:selectedWorkers/);
  assert.match(worker,/workerVersionOverrides: selectedVersionOverrides/);
  assert.match(worker,/c\.explicitSelection\?\.status==='rejected'/);
  assert.ok(worker.indexOf('const omitted=objectRequest.selectedWorkers.filter')<worker.lastIndexOf('await createResearchJob('));
});
test('Discover stays limited for repaired financial specialties and exporter includes owner-scoped rejected routes',()=>{
  const market=readFileSync('packages/marketplace/src/index.ts','utf8');
  for(const id of ['wv-defi-2','wv-stablecoin-2','wv-perps-2'])assert.ok(market.includes(id));
  assert.match(market,/if\(readiness\.readiness==='available'\)readiness\.readiness='limited'/);
  const exporter=readFileSync('scripts/agentplace-production-diagnostics.sql','utf8');
  for(const field of ['route_decision','first_party_worker_compatibility','compatibility_migration_applied','orchestration_steps','job_worker_versions','model_invocations'])assert.ok(exporter.includes(field));
  assert.match(exporter,/BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/);
  assert.match(exporter,/FROM route_decision d\s+WHERE d.owner_user_id = :'owner_id'::uuid/);
  assert.match(exporter,/WHERE d.owner_user_id = :'owner_id'::uuid AND d.task_id = t.task_id/);
  assert.doesNotMatch(exporter,/result_excerpt|manager_plan_snapshot|creatorKnowledge|creatorExpertise/);
});
