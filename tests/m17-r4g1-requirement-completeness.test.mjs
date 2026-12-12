import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

function run(code){
  const r=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',`import assert from 'node:assert/strict';
    import {buildResearchRequirementContract as contract,normalizePlannerRequirements,formatResearchRequirement,researchCoverageInstructions} from './apps/worker/src/researchCoverage.ts';
    import {buildResearchExecutionPlan as build,researchPlanDiagnostics,requirementAssociation,assessCapabilityFirst} from './packages/intelligence/src/researchPlan.ts';
    import {verifyResearchCoverage as verify,renderVerifiedResearch as render} from './packages/intelligence/src/coverageVerification.ts';
    const request=\`I want Crypto Researcher to lead and DeFi Manager to contribute lending expertise.
Compare USDC lending on Aave and Compound across Arbitrum and Base.
For each of the four markets, investigate base supply APY separately from additional reward incentives, available withdrawal liquidity, utilization, withdrawal conditions and material risks.
Distinguish native USDC from bridged USDC.e wherever relevant.
Both Workers must contribute their respective expertise. Reuse shared evidence and avoid unnecessary duplication.
Clearly identify each Worker's contribution, cite verifiable evidence and disclose any information that cannot be verified.
Do not substitute either Worker. Do not execute any transactions.\`;
    // Exact recorded R4-G Test B requirement decomposition, without production IDs.
    const planner=['Verify whether each of the four requested protocol/network markets exists and identify the precise supplied asset; distinguish native USDC from bridged USDC.e wherever relevant. Do not assume a market exists or conflate the assets.',
    'For Aave on Arbitrum, investigate base USDC supply APY.','For Aave on Arbitrum, investigate additional reward incentives separately from base APY.','For Aave on Arbitrum, investigate available withdrawal liquidity.','For Aave on Arbitrum, investigate utilization.','For Aave on Arbitrum, investigate withdrawal conditions.','For Aave on Arbitrum, assess material lending, asset, protocol, and network risks.',
    'For Compound on Arbitrum, investigate base USDC supply APY.','For Compound on Arbitrum, investigate additional reward incentives separately from base APY.','For Compound on Arbitrum, investigate available withdrawal liquidity.','For Compound on Arbitrum, investigate utilization.','For Compound on Arbitrum, investigate withdrawal conditions.'];
    const subjects=['Aave','Compound'].flatMap(query=>['arbitrum','base'].map(network=>({kind:'protocol',query,network})));
    const route=cap=>({capabilityId:cap,candidates:[{capabilityId:cap,provider:'defillama',implementationId:'defillama-protocol-'+cap.split('.')[1]+'-v1'}]});
    const plan=build(subjects,[route('protocol.yield.read'),route('protocol.metrics.read'),route('protocol.tvl.read')]);
    const now=Date.parse('2026-12-12T10:46:18.002Z'),at='2026-12-12T10:46:07.548Z',fp='a'.repeat(64);
    const row=(s,i)=>({id:'E'+i,taskId:'t',jobId:'j',capabilityId:s.capabilityId,implementationId:s.candidates[0].implementationId,provider:'defillama',subjectKind:s.subject.kind,subjectQuery:s.subject.query,network:s.subject.network,status:s.capabilityId==='protocol.yield.read'?'partial':'unavailable',summary:'Provider observation',limitations:[],observedAt:at,fetchedAt:at,sourceUrl:'https://defillama.com/yields',data:{snapshotFingerprint:fp}});
    const rows=plan.steps.map(row);
    const tvlRequest='What is the current TVL of Aave V3 on Arbitrum?';
    // Exact recorded R4-G Test A requirements; typed row mirrors the logged scope.
    const tvlReq=['Identify the latest available TVL for Aave V3 on Arbitrum, rather than Aave-wide or cross-chain TVL.','Provide the observation time and source for the reported value.','State clearly if an Aave V3–specific Arbitrum figure cannot be verified.'].map((text,i)=>({id:'R'+(i+1),text}));
    const tvlPlan=build([{kind:'protocol',query:'Aave V3',network:'arbitrum'}],[route('protocol.tvl.read')]);
    const tvlRows=tvlPlan.steps.map((s,i)=>({...row(s,i),status:'verified',sourceUrl:'https://defillama.com/protocol/aave-v3',data:{scopedProtocolTvl:{name:'Aave V3',slug:'aave-v3',network:'arbitrum',match:'exact',tvlUsd:346036508.51796436},protocolResolution:{reason:'exact_match',exactCount:1,network:'arbitrum'},requestParameters:{endpoint:'https://api.llama.fi/protocols',subject:'Aave V3',network:'arbitrum'},snapshotFingerprint:fp}}));
    const auditArgs={taskId:'t',jobId:'j',request:tvlRequest,requirements:tvlReq,plan:researchPlanDiagnostics(tvlPlan,tvlReq,tvlRows,[]),evidence:tvlRows,includedIds:tvlRows.map(e=>e.id),calculations:[],supportingWorkerIds:[],specialistSteps:[],allowExactTvl:false,replayedSynthesis:false,now,leadSourceCount:1,leadModelSourceCount:1,leadWebSearchCalls:1,leadWebSearchCountBasis:'provider_reported'};
    ${code}`],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr||r.stdout);
}
test('exact Test B regression represents seven market templates across all four markets and preserves global conditions',()=>run(`
  const c=contract(request,planner,subjects);
  assert.equal(c.diagnostics.scopedTemplateCount,7);assert.equal(c.diagnostics.scopedObligationCount,28);assert.equal(c.diagnostics.compactedPlannerRequirements,11);assert.equal(c.diagnostics.omittedPlannerRequirementCount,0);assert.equal(c.diagnostics.requirementCount,10);
  assert.equal(c.diagnostics.completenessStatus,'explicit_matrix_represented');assert.ok(c.requirements.some(r=>r.text.includes('actual contributions')));assert.ok(c.requirements.some(r=>r.text.includes('read-only')));
  for(const r of c.requirements.filter(r=>r.appliesTo)){assert.deepEqual(r.appliesTo,subjects);assert.match(formatResearchRequirement(r),/Compound on base/);}
  const yieldReq=c.requirements.find(r=>r.text.startsWith('Investigate base USDC supply APY'));
  assert.deepEqual(requirementAssociation(yieldReq,plan.steps).candidateStepIds,['S1','S2','S3','S4']);
  assert.ok(researchCoverageInstructions(c.requirements,[]).includes("every listed protocol/network independently"));
`));
test('missing Manager scope is exposed, not silently added to Router routes; per-scope checks remain unresolved',()=>run(`
  const limited=subjects.slice(0,3),c=contract(request,planner,limited),p=build(limited,[route('protocol.yield.read')]),e=p.steps.map(row);
  assert.equal(c.diagnostics.completenessStatus,'known_gaps');assert.deepEqual(c.diagnostics.missingSubjectScopes,[subjects[3]]);assert.equal(p.subjects.length,3);assert.match(c.note,/No new provider routes/);
  const a=verify({...auditArgs,request,requirements:c.requirements,plan:researchPlanDiagnostics(p,c.requirements,e,[]),evidence:e,includedIds:e.map(x=>x.id)});
  const r=a.requirements[1];assert.equal(r.scopeAssessments.length,4);assert.equal(r.scopeAssessments[3].reason,'no_applicable_structured_step');assert.equal(r.scopeAssessments[3].state,'unverified');assert.equal(a.scopedObligationCounts.verified,0);assert.equal(Object.values(a.scopedObligationCounts).reduce((x,y)=>x+y,0),28);
  assert.ok(render('Analysis',c.requirements,a).includes('Compound on base: unverified'));
`));
test('partial pools remain partial per scope; liquidity and utilization stay unverified',()=>run(`
  const c=contract(request,planner,subjects),a=verify({...auditArgs,request,requirements:c.requirements,plan:researchPlanDiagnostics(plan,c.requirements,rows,[]),evidence:rows,includedIds:rows.map(x=>x.id)});
  assert.equal(a.scopedObligationCounts.partial,12);assert.equal(a.scopedObligationCounts.unverified,12);assert.equal(a.scopedObligationCounts.unavailable,4);assert.equal(a.scopedObligationCounts.verified,0);
  assert.equal(a.requirements[3].scopeAssessments.every(s=>s.reason==='market_liquidity_not_established'),true);assert.equal(a.requirements[1].supportingEvidenceIds.length,0);
`));
test('only explicitly repeated dimensions compact; preserve additional qualifiers, avoid expansion for negative or ambiguous requests',()=>run(`
  const qualifier='For Aave on Arbitrum, investigate utilization and a separately requested pause condition.';
  const c=contract(request,[...planner,qualifier],subjects);assert.ok(c.requirements.some(r=>r.text===qualifier));
  for(const text of [request.replace('four markets','three markets'),request.replace('investigate base supply APY','do not investigate base supply APY'),request.replace('across Arbitrum and Base','on Arbitrum and Base'),request.replace('Compare USDC lending','Do not compare USDC lending')]){
    const x=contract(text,planner,subjects);assert.equal(x.diagnostics.scopedTemplateCount,0);assert.equal(x.diagnostics.completenessStatus,'not_independently_established');
  }
`));
test('both representation limits expose overflow rather than silently truncating at twelve',()=>run(`
  const input=Array.from({length:60},(_,i)=>'Distinct requested analysis '+i);const normalized=normalizePlannerRequirements(input);assert.equal(normalized.diagnostics.omittedCount,12);assert.equal(normalized.values.length,48);
  const c=contract('Investigate the original user objective.',normalized.values,[],normalized.diagnostics);assert.equal(c.requirements.length,24);assert.equal(c.diagnostics.omittedPlannerRequirementCount,36);assert.equal(c.diagnostics.completenessStatus,'known_gaps');assert.match(c.note,/36 distinct planner requirement/);
  const smaller=contract('Investigate everything.',input.slice(0,15));assert.equal(smaller.requirements.length,15);assert.equal(smaller.diagnostics.omittedPlannerRequirementCount,0);assert.equal(smaller.diagnostics.completenessStatus,'not_independently_established');
`));
test('exact Test A disclosure wording is eligible for optional search, unrelated requirements and bound contexts remain blocked',()=>run(`
  const a={request:tvlRequest,requirements:tvlReq,plan:tvlPlan,evidence:tvlRows,includedIds:tvlRows.map(e=>e.id),allowNarrowSynthesis:true,now};
  assert.equal(assessCapabilityFirst(a).mode,'optional_web_exact_tvl');assert.deepEqual(assessCapabilityFirst(a).optionalSearchBlockers,[]);
  assert.equal(assessCapabilityFirst({...a,allowNarrowSynthesis:false}).mode,'targeted_web_required');
  assert.equal(assessCapabilityFirst({...a,requirements:[...tvlReq,{id:'R4',text:'Assess market risks and withdrawal liquidity.'}]}).mode,'targeted_web_required');
  assert.equal(assessCapabilityFirst({...a,request:tvlRequest+' Also compare another market.'}).mode,'targeted_web_required');
`));
test('valid typed fact survives required web policy and preserves analysis, not unknown upstream freshness',()=>run(`
  const a=verify(auditArgs);assert.equal(a.facts[0].valueUsd,346036508.51796436);assert.equal(a.facts[0].providerObservationTime,null);assert.equal(a.factVerification.status,'verified_provider_snapshot');assert.equal(a.factVerification.reportPolicyAllowsDeterministicRendering,false);assert.equal(a.reportMode,'model_analysis_with_audit');assert.equal(a.counts.verified,0);
  const out=render('Additional web analysis.',tvlReq,a);assert.match(out,/Additional web analysis/);assert.match(out,/346,036,508.52/);assert.ok(out.includes("measurement/update time is not supplied"));
  const b=verify({...auditArgs,allowExactTvl:true,leadWebSearchCalls:0,leadModelSourceCount:0});assert.equal(b.reportMode,'deterministic_exact_tvl');assert.doesNotMatch(render('Wrong model amount',tvlReq,b),/Wrong model amount/);assert.equal(b.facts.length,1);
`));
test('independent fact verification does not weaken evidence integrity or recovery guards',()=>run(`
  for(const o of [{replayedSynthesis:true},{includedIds:[]},{now:now+120001},{evidence:tvlRows.map(e=>({...e,taskId:'other'}))},{evidence:tvlRows.map(e=>({...e,data:{...e.data,snapshotFingerprint:'invalid'}}))}])assert.equal(verify({...auditArgs,...o}).facts.length,0);
`));
test('runtime propagates bounded requirements and the independent fact/source path into existing diagnostics',()=>{
  const worker=readFileSync('apps/worker/src/index.ts','utf8');assert.doesNotMatch(worker,/researchRequirements[^\n]*slice\(0,\s*12\)/);assert.match(worker,/requirementInputDiagnostics:normalizedRequirements.diagnostics/);assert.match(worker,/requirementCompleteness:requirementContract.diagnostics/);assert.match(worker,/requirementContract.note,planningGaps/);assert.match(worker,/establishedSnapshot=initialCoverage.facts\[0\]/);assert.match(worker,/Requirement planning limitation/);
  const sql=readFileSync('scripts/agentplace-production-diagnostics.sql','utf8');assert.match(sql,/'requirementCompleteness'/);assert.match(sql,/'requirementInputDiagnostics'/);
});
