import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

const prelude=`
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildResearchRequirementContract as contract,compactResearchRequirementRows as compact,formatResearchRequirement as format,researchCoverageInstructions as instructions} from './apps/worker/src/researchCoverage.ts';
import {buildResearchExecutionPlan as build,requirementAssociation,explicitRequirementNetworks} from './packages/intelligence/src/researchPlan.ts';
const b=JSON.parse(readFileSync('benchmarks/recorded-baselines.json','utf8')).cases['r4g1-b'];
const request=readFileSync('benchmarks/run.mjs','utf8').split('const lendingRequest=\x60')[1].split('\x60;')[0];
const route={capabilityId:'protocol.yield.read',candidates:[{capabilityId:'protocol.yield.read',provider:'defillama',implementationId:'defillama-protocol-yield-v1'}]};
const plan=build(b.subjects,[route]);
const c=contract(request,b.plannerRequirements,b.subjects);
`;
function run(code){const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',prelude+code],{encoding:'utf8'});assert.equal(result.status,0,result.stderr||result.stdout);}

test('recorded R4-G.1 production planner rows consolidate without losing 28 scoped obligations or unique qualifiers',()=>run(`
const previous=contract(request,b.plannerRequirements,b.subjects,undefined,{optimize:false});
assert.equal(previous.requirements.length,19);assert.equal(c.requirements.length,11);assert.equal(c.diagnostics.compactedPlannerRequirements,8);assert.equal(c.diagnostics.omittedPlannerRequirementCount,0);assert.equal(c.diagnostics.scopedObligationCount,28);assert.deepEqual(c.diagnostics.missingSubjectScopes,[]);
const [identity,base,incentives,liquidity,utilization,withdrawal,risk,global,authority]=c.requirements;
assert.match(identity.text,/precise market before comparing figures/);assert.match(identity.text,/same asset and market/);assert.match(identity.text,/native USDC from bridged USDC.e/);
assert.match(base.text,/base figure separately, with its observation time and source/);assert.match(incentives.text,/separate incentive figure with its observation time and source/);
assert.match(liquidity.text,/do not substitute protocol TVL/i);assert.match(liquidity.text,/chain-wide TVL/);assert.match(utilization.text,/market-level definition and observation time/);
assert.match(withdrawal.text,/liquidity or protocol constraints/);assert.match(risk.text,/smart-contract and liquidity risks/);assert.match(risk.text,/distinguish verified conditions from uncertainty/);
assert.match(global.text,/actual contributions of both selected Workers/);assert.match(authority.text,/Do not execute transactions/);assert.match(authority.text,/explicit Worker selection/);
assert.ok(c.requirements.some(r=>r.text===b.plannerRequirements[7]));assert.ok(c.requirements.some(r=>r.text===b.plannerRequirements[8]));
for(const r of c.requirements.slice(0,7))assert.deepEqual(r.appliesTo,previous.requirements.find(x=>x.id===r.id).appliesTo);
assert.equal(c.contextOptimization.mergeDecisions.length,8);assert.deepEqual(c.contextOptimization.mergeDecisions.map(x=>x.plannerOrdinal),[1,2,3,4,5,6,7,10]);
`));

test('unrecognized qualifiers, different scopes, negations and missing dimensions cannot be silently merged',()=>run(`
const qualifiers=['For each verified market, investigate utilization and state the metric\\'s market-level definition and observation time, including its historical range.','For Aave/Base, investigate utilization and verify reserve caps.','Do not execute transactions except on Arbitrum.','Verify whether each requested Aave/Arbitrum and Compound/Base USDC supply market exists; identify the precise asset and market before comparing figures.'];
const x=contract(request,[...b.plannerRequirements,...qualifiers],b.subjects);for(const text of qualifiers)assert.ok(x.requirements.some(r=>r.text===text),text);
const missing=contract(request.replace(', utilization,',','),b.plannerRequirements,b.subjects);assert.ok(missing.requirements.some(r=>r.text===b.plannerRequirements[3]));assert.equal(missing.diagnostics.scopedObligationCount,24);
const negative=contract(request.replace('and material risks','except material risks'),b.plannerRequirements,b.subjects);assert.equal(negative.diagnostics.scopedTemplateCount,0);assert.equal(negative.contextOptimization.mergeDecisions.length,0);assert.equal(negative.requirements.length,b.plannerRequirements.length);
const limited=contract(request,b.plannerRequirements,b.subjects.filter(s=>!(s.query==='Compound'&&s.network==='base')));assert.equal(limited.diagnostics.completenessStatus,'known_gaps');assert.equal(limited.diagnostics.missingSubjectScopes.length,1);assert.equal(limited.diagnostics.scopedObligationCount,28);
`));

test('slash-form network matching retains Base while financial base APY does not narrow scope',()=>run(`
assert.deepEqual(requirementAssociation({id:'R10',text:b.plannerRequirements[0]},plan.steps).candidateStepIds,plan.steps.map(s=>s.id));
assert.deepEqual(requirementAssociation({id:'R',text:'Investigate Aave/Base supply APY.'},plan.steps).candidateStepIds,plan.steps.filter(s=>s.subject.query==='Aave'&&s.subject.network==='base').map(s=>s.id));
assert.deepEqual(requirementAssociation({id:'R',text:'For each verified market, report base supply APY.'},plan.steps).candidateStepIds,plan.steps.map(s=>s.id));
assert.deepEqual(requirementAssociation({id:'R',text:'For Aave on Arbitrum, report base USDC supply APY.'},plan.steps).candidateStepIds,plan.steps.filter(s=>s.subject.query==='Aave'&&s.subject.network==='arbitrum').map(s=>s.id));
assert.deepEqual(explicitRequirementNetworks('For Aave / Base, report base supply APY.',plan.steps),['base']);
`));

test('shared scope groups serialize all IDs and scope boundaries without duplicating lead requirement text',()=>run(`
const text=compact(c.requirements);assert.equal(text.split('SCOPE_GROUP_1 (each scope independently):').length,2);assert.match(text,/Aave on arbitrum; Aave on base; Compound on arbitrum; Compound on base/);
for(const r of c.requirements){assert.ok(text.includes(r.text));assert.match(text,new RegExp('^'+r.id+'(?: |:)','m'));}
const lead=instructions(c.requirements,[],{rowsInUserBundle:true});assert.match(lead,/RESEARCH REQUIREMENTS section of the user bundle/);assert.match(lead,/every requirement ID/);assert.ok(lead.includes("every listed protocol/network independently"));for(const r of c.requirements)assert.ok(!lead.includes(r.text));
const correction=instructions(c.requirements,['lending.market.read']);assert.ok(correction.includes(text));assert.match(correction,/lending.market.read/);
const a={kind:'protocol',query:'Aave',network:'arbitrum'},b2={kind:'protocol',query:'Compound',network:'base'};
const mixed=[{id:'R1',text:'Alpha',appliesTo:[a]},{id:'R2',text:'Beta',appliesTo:[a]},{id:'R3',text:'Gamma',appliesTo:[b2]},{id:'R4',text:'Delta'}];
const result=compact(mixed);assert.match(result,/SCOPE_GROUP_1.*Aave on arbitrum/);assert.match(result,/R3: Gamma \\[Each scope: Compound on base\\]/);assert.match(result,/R4: Delta/);assert.doesNotMatch(result,/R3 \\[SCOPE_GROUP/);
`));

test('existing durable Manager plans keep prior requirement IDs, new plans persist context policy for retries',()=>{
  run(`const old=contract(request,b.plannerRequirements,b.subjects,undefined,{optimize:false});assert.equal(old.requirements.length,19);assert.equal(old.contextOptimization.enabled,false);assert.equal(old.contextOptimization.mergeDecisions.length,0);assert.deepEqual(contract(request,b.plannerRequirements,b.subjects).requirements,c.requirements);`);
  const worker=readFileSync('apps/worker/src/index.ts','utf8');assert.match(worker,/value.requirementContextPolicy=REQUIREMENT_CONTEXT_POLICY/);assert.match(worker,/optimize:decision.requirementContextPolicy===REQUIREMENT_CONTEXT_POLICY/);assert.match(worker,/compactResearchRequirementRows\(args.requirements\)/);assert.match(worker,/\$\{leadCoverageInstructions\}/);assert.match(worker,/\$\{coverageInstructions\}/);assert.match(worker,/requirementContextOptimization:/);
});
