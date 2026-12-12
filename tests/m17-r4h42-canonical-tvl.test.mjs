import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const prelude=`import assert from 'node:assert/strict';import {canonicalFixture,request,context} from './benchmarks/canonical-tvl-fixture.mjs';import {canonicalTvlPlan,canonicalTvlIntent,matchesCanonicalTvlRequirements} from './packages/intelligence/src/canonicalTvlIntent.ts';const f=canonicalFixture();`;
function run(code){const r=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',prelude+code],{encoding:'utf8'});assert.equal(r.status,0,r.stderr||r.stdout);}
test('all four historical Manager proposals converge to one canonical plan',()=>run(`
for(const id of ['r4g-a','r4g1-a','r4h4-a','r4h41-a']){const g=canonicalFixture(id);assert.deepEqual(g.decision,f.decision);assert.equal(g.capability.tvlRequirementContract.assessment,'canonical_intent_exact_rows');assert.equal(g.capability.mode,'optional_web_exact_tvl');assert.equal(g.run().diagnostics.mode,'deterministic_exact_tvl');assert.equal(g.input.plan.steps.length,1);assert.equal(g.input.evidence.length,1);assert.equal(g.run().result.audit.facts.length,1);}
assert.ok(f.originalProposal.requiredCapabilities.includes('protocol.metrics.read'));assert.ok(!f.decision.requiredCapabilities.includes('protocol.metrics.read'));assert.equal(f.run().result.audit.facts[0].valueUsd,348029204.34195095);assert.match(f.run().result.answer,/348,029,204.34/);assert.equal(f.run().result.audit.leadWebSearchCountBasis,'not_invoked');
`));
test('canonical request grammar does not strip additional user goals',()=>run(`
for(const q of [request+' Explain the definition.',request+' Use two Workers.',request+' Verify independently.','What is the TVL of Aave V3 on Arbitrum and Base?','What is the current TVL of Aave and Compound V3 on Arbitrum?','What is the current TVL of Aave on Arbitrum?','What is the current TVL of Aave V3 on Arbitrum in EUR?','What is the current TVL of Aave V3 on Arbitrum and execute a swap?','What is the current TVL of Aave V3 on Arbitrum Sepolia?'])assert.equal(canonicalTvlPlan(q,context).plan,null,q);
assert.equal(canonicalTvlIntent('What is the latest total value locked for Compound V3 on Base?').scope.network,'base');
`));
test('canonical planning protects all bound contexts and requires live capability catalog',()=>run(`
for(const overrides of [{fresh:false},{firstAttempt:false},{autoProvider:false},{researcherAvailable:false},{availableCapabilityIds:context.availableCapabilityIds.filter(x=>x!=='protocol.tvl.read')},...['job','worker','explicit_model','wallet','selected_workers','prior_report','non_user_input','non_manager_scope','resolved_context','task_message_not_current'].map(x=>({boundReasons:[x]}))]){const r=canonicalTvlPlan(request,{...context,...overrides});assert.equal(r.plan,null);assert.ok(r.blockers.length);}
`));
test('canonical obligations cannot be forged or extended by requirement text',()=>run(`
assert.ok(matchesCanonicalTvlRequirements(request,f.input.requirements));for(const requirements of [f.input.requirements.slice(0,2),[...f.input.requirements,{id:'R4',text:'Explain risks.'}],f.input.requirements.map((r,i)=>i===0?{...r,text:r.text+' Convert to EUR.'}:r),f.input.requirements.map((r,i)=>i===0?{...r,appliesTo:[{query:'Compound',network:'base'}]}:r)]){assert.equal(matchesCanonicalTvlRequirements(request,requirements),null);assert.equal(f.run({requirements}).result,null);}
`));
test('canonical plan does not ignore unexpected duplicate, conflicting or foreign observations',()=>run(`
const e=f.input.evidence[0];for(const changes of [{evidence:[e,{...e,id:'E2'}]},{evidence:[e,{...e,id:'E2',data:{...e.data,scopedProtocolTvl:{...e.data.scopedProtocolTvl,tvlUsd:0}}}]},{evidence:[{...e,taskId:'foreign'}]},{evidence:[{...e,status:'unavailable'}]},{now:f.input.now+121000},{contextEligible:false},{replayedSynthesis:true},{supportingWorkerIds:['w-defi']}])assert.equal(f.run(changes).result,null);
`));
test('canonical plan is persisted before routing and commit requires new snapshot markers',()=>{
const s=readFileSync('apps/worker/src/index.ts','utf8'),c=readFileSync('apps/worker/src/deterministicResearchCommit.ts','utf8');assert.ok(s.indexOf('Object.assign(value,canonical.plan)')<s.indexOf('function toRouteProposal'));assert.ok(s.includes('managerProposal:{responseMode:run.value.responseMode'));assert.ok(s.includes('value.requirementInputDiagnostics=normalizePlannerRequirements(value.researchRequirements).diagnostics'));assert.ok(s.includes('contextEligible:Object.values(fastPathContextChecks).every(Boolean)'));assert.ok(s.includes('contextChecks:fastPathContextChecks'));assert.ok(c.includes("manager_plan_snapshot->'canonicalTvlPlanning'->>'mode'='canonical'"));assert.ok(c.includes("manager_plan_snapshot->>'deterministicFastPathPolicy'='m17-r4h.4.2-v1'"));
});
