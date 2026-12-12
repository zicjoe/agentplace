import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

function run(code){
  const r=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',`import assert from 'node:assert/strict';
    import {buildResearchExecutionPlan as build,researchPlanDiagnostics,requirementAssociation,explicitRequirementNetworks} from './packages/intelligence/src/researchPlan.ts';
    import {verifyResearchCoverage as verify,renderVerifiedResearch as render} from './packages/intelligence/src/coverageVerification.ts';
    import {researchWithWeb} from './packages/models/src/index.ts';
    const now=Date.parse('2026-12-12T09:59:00Z'),at=new Date(now-10000).toISOString(),fp='a'.repeat(64);
    const capabilityId='protocol.tvl.read',subject={kind:'protocol',query:'Aave V3',network:'arbitrum'};
    const route=cap=>({capabilityId:cap,candidates:[{capabilityId:cap,provider:'defillama',implementationId:'defillama-protocol-'+cap.split('.')[1]+'-v1'}]});
    const plan=build([subject],[route(capabilityId),route('protocol.metrics.read')]);
    const row=(s,i)=>({id:'E'+i,taskId:'t',jobId:'j',capabilityId:s.capabilityId,implementationId:s.candidates[0].implementationId,provider:'defillama',subjectKind:s.subject.kind,subjectQuery:s.subject.query,network:s.subject.network,status:'verified',summary:'Provider observation',limitations:[],observedAt:at,fetchedAt:at,sourceUrl:'https://defillama.com/protocol/aave-v3',data:{scopedProtocolTvl:{name:'Aave V3',slug:'aave-v3',network:'arbitrum',match:'exact',tvlUsd:1234567.89,protocolTotalTvlUsd:99999999},protocolResolution:{reason:'exact_match',exactCount:1,network:'arbitrum'},requestParameters:{endpoint:'https://api.llama.fi/protocols',subject:'Aave V3',network:'arbitrum'},snapshotFingerprint:fp}});
    const evidence=plan.steps.map(row);
    const requirements=[{id:'R1',text:'Report the TVL amount and currency.'},{id:'R2',text:'Report the source and observation time.'},{id:'R3',text:'Verify that the figure is scoped to Aave V3 on Arbitrum.'}];
    const args={taskId:'t',jobId:'j',request:'What is the current TVL of Aave V3 on Arbitrum?',requirements,plan:researchPlanDiagnostics(plan,requirements,evidence,[]),evidence,includedIds:evidence.map(e=>e.id),calculations:[],supportingWorkerIds:[],specialistSteps:[],allowExactTvl:true,replayedSynthesis:false,now,leadSourceCount:1,leadModelSourceCount:0,leadWebSearchCalls:0,leadWebSearchCountBasis:'provider_reported'};
    const rerun=(overrides={})=>{const a={...args,...overrides};return verify({...a,plan:researchPlanDiagnostics(plan,a.requirements,a.evidence,[])});};
    const lendingSubjects=['Aave','Compound'].flatMap(query=>['arbitrum','base'].map(network=>({kind:'protocol',query,network})));
    const lendingPlan=build(lendingSubjects,[route('protocol.yield.read'),route('protocol.tvl.read')]);
    const lendingRows=lendingPlan.steps.map((s,i)=>({...row(s,i),status:s.capabilityId==='protocol.yield.read'?'partial':'verified',data:s.capabilityId==='protocol.yield.read'?{pools:[{pool:'pool-'+i,symbol:'USDC',chain:s.subject.network,apy:3.2}],snapshotFingerprint:fp}:{snapshotFingerprint:'b'.repeat(64)}}));
    ${code}`],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr||r.stdout);
}

test('production base supply APY regression and explicit network scope',()=>run(`
  const steps=lendingPlan.steps.filter(s=>s.capabilityId==='protocol.yield.read');
  for(const term of ['base supply APY','base lending yield','base incentive rate','base yield','base APY']){
    assert.equal(requirementAssociation({id:'R2',text:'For each verified market, report the observed '+term+', its source, and observation time.'},steps).candidateStepIds.length,4,term);
  }
  assert.deepEqual(explicitRequirementNetworks('Report base borrowing rate for each market.',steps),[]);
  assert.deepEqual(requirementAssociation({id:'R2',text:'Report base supply APY on Base.'},steps).candidateStepIds,['S2','S4']);
  assert.deepEqual(requirementAssociation({id:'R2',text:'Report base supply APY on Arbitrum.'},steps).candidateStepIds,['S1','S3']);
  assert.equal(requirementAssociation({id:'R2',text:'Compare base supply APY across Base and Arbitrum.'},steps).candidateStepIds.length,4);
`));
test('standalone perpetuals do not inherit lending or DEX evidence; lending liquidation is not classified as perps',()=>run(`
  for(const text of ['For perpetuals, report estimated annual returns and withdrawal liquidity.','Identify a perpetual futures venue and market.']){
    const a=requirementAssociation({id:'R1',text},lendingPlan.steps);assert.deepEqual(a.families,['perps']);assert.deepEqual(a.candidateStepIds,[]);
  }
  assert.ok(!requirementAssociation({id:'R1',text:'Explain the Aave liquidation threshold and collateral risk.'},lendingPlan.steps).families.includes('perps'));
`));
test('exact TVL deterministic rendering binds value, unit, scope and retrieval time, not upstream freshness',()=>run(`
  const a=verify(args);assert.equal(a.reportMode,'deterministic_exact_tvl');assert.equal(a.facts[0].valueUsd,1234567.89);assert.equal(a.facts[0].providerObservationTime,null);
  assert.equal(a.requirements[0].state,'verified');assert.equal(a.requirements[1].state,'partial');assert.equal(a.requirements[2].state,'verified');
  assert.equal(a.sourceSummary.knownSnapshotGroups,1);assert.equal(a.sourceSummary.sharedSnapshots.length,1);assert.equal(a.sourceSummary.independentCorroboration,'not_established');
  const answer=render('Wrong model value: $99999999',requirements,a);assert.match(answer,/1,234,567.89/);assert.doesNotMatch(answer,/99999999/);assert.ok(answer.includes('measurement/update time is not supplied'));assert.match(answer,/## Coverage/);
`));
test('positive, unknown and inferred-zero web usage cannot discard model analysis',()=>run(`
  for(const extra of [{leadWebSearchCalls:1},{leadWebSearchCalls:null,leadWebSearchCountBasis:null},{leadWebSearchCountBasis:'observed_output_items'},{leadModelSourceCount:1}]){
    const a=verify({...args,...extra});assert.equal(a.reportMode,'model_analysis_with_audit');assert.equal(a.counts.verified,0);assert.match(render('Keep the web analysis.',requirements,a),/Keep the web analysis/);assert.match(render('Keep the web analysis.',requirements,a),/Recorded structured observation/);
  }
`));
test('wrong chain, stale/future retrieval, missing scope, wrong task, excluded evidence, and replay fail closed',()=>run(`
  for(const override of [{now:now+121000},{now:now-20000},{evidence:evidence.map(e=>({...e,network:'base'}))},{evidence:evidence.map(e=>({...e,taskId:'other'}))},{includedIds:[]},{replayedSynthesis:true},{evidence:evidence.map(e=>({...e,data:{...e.data,scopedProtocolTvl:{...e.data.scopedProtocolTvl,match:'family_candidate'}}}))}]){
    const a=rerun(override);assert.equal(a.facts.length,0,JSON.stringify(override));assert.equal(a.counts.verified,0);
  }
`));
test('same snapshot inconsistent values conflict; different snapshots are not proof of simultaneous contradiction',()=>run(`
  const altered=evidence.map((e,i)=>i?{...e,data:{...e.data,scopedProtocolTvl:{...e.data.scopedProtocolTvl,tvlUsd:100}}}:e);
  const a=rerun({evidence:altered});assert.equal(a.exactTvlCheck.sameSnapshotConflict,true);assert.equal(a.requirements[0].state,'conflicting');assert.equal(a.facts.length,0);
  const b=rerun({evidence:altered.map((e,i)=>i?{...e,data:{...e.data,snapshotFingerprint:'b'.repeat(64)}}:e)});assert.equal(b.exactTvlCheck.sameSnapshotConflict,false);assert.equal(b.facts.length,0);assert.equal(b.requirements[0].state,'unverified');
`));
test('partial pools do not establish lending yield or withdrawal liquidity; specialist completion does not verify conclusions',()=>run(`
  const req=[{id:'R1',text:'Report base supply APY for each market.'},{id:'R2',text:'Assess available withdrawal liquidity, not protocol TVL.'},{id:'R3',text:'Identify the perpetual futures market.'},{id:'R4',text:'Explain the source and time.'}];
  const a=verify({...args,request:'Compare $1,000 USDC lending across four markets.',requirements:req,plan:researchPlanDiagnostics(lendingPlan,req,lendingRows,[]),evidence:lendingRows,allowExactTvl:false,supportingWorkerIds:['w-defi','w-risk'],specialistSteps:[{workerId:'w-defi',status:'completed',lastErrorCode:null}]});
  assert.equal(a.counts.verified,0);assert.equal(a.requirements[0].state,'partial');assert.equal(a.requirements[0].candidateEvidenceIds.length,4);assert.deepEqual(a.requirements[0].supportingEvidenceIds,[]);assert.equal(a.requirements[1].reason,'market_liquidity_not_established');assert.equal(a.requirements[2].reason,'perpetuals_domain_not_verified');assert.equal(a.specialistContributions[0].contentVerification,'not_performed');assert.equal(a.specialistContributions[1].executionStatus,'not_recorded');
`));
test('arithmetic verifies only exact hypothetical inputs; wrong amount, asset, pool and output remain unverified',()=>run(`
  const e=lendingRows[0],c={evidenceId:e.id,subject:e.subjectQuery,network:e.network,pool:e.data.pools[0].pool,symbol:'USDC',principalUsd:1000,apyPercent:3.2,annualGrossUsd:32};
  const base={...args,request:'Compare returns for $1,000 USDC',evidence:lendingRows,allowExactTvl:false,calculations:[c]};
  const a=verify(base);assert.equal(a.calculations[0].state,'arithmetic_verified');assert.equal(a.calculations[0].marketVerified,false);
  for(const override of [{request:'Compare returns for $1,000 USDC.e'},{request:'Compare returns for $1,000 and $2,000 USDC'},{calculations:[{...c,annualGrossUsd:33}]},{calculations:[{...c,pool:'wrong'}]},{calculations:[{...c,apyPercent:4}]}])assert.equal(verify({...base,...override}).calculations[0].state,'unverified');
`));
test('model claimed coverage is not authoritative; prose and basis notes remain',()=>run(`
  const a=verify({...args,allowExactTvl:false});const text='Research analysis.\\n\\n## Coverage\\n| Requirement | Requested analysis | Status | Basis |\\n| --- | --- | --- | --- |\\n| R1 | TVL | Verified from available evidence | Worker assertion |\\n\\n## Caveats\\nKeep this.';const out=render(text,requirements,a);assert.match(out,/Research analysis/);assert.match(out,/Keep this/);assert.ok(out.includes('Worker-reported basis (not checked): Worker assertion'));assert.doesNotMatch(out,/Verified from available evidence/);assert.ok(out.includes('| R1 | Report the TVL amount and currency. | partial |'));assert.equal((out.match(/^## Coverage$/gm)||[]).length,1);
`));
test('successful model research exposes search count and count basis without changing usage accounting',()=>run(`
  process.env.OPENAI_API_KEY='mock-key';process.env.AGENTPLACE_ENABLED_MODEL_PROVIDERS='openai';
  globalThis.fetch=async()=>new Response(JSON.stringify({status:'completed',output_text:'Report',output:[],usage:{input_tokens:10,output_tokens:10},tool_usage:{web_search:{num_requests:0}}}));
  let r=await researchWithWeb({provider:'openai',system:'research',query:'exact TVL',webSearchPolicy:'optional_exact_tvl'});assert.equal(r.value.webSearchCalls,0);assert.equal(r.value.webSearchCountBasis,'provider_reported');
  globalThis.fetch=async()=>new Response(JSON.stringify({status:'completed',output_text:'Report',output:[],usage:{input_tokens:10,output_tokens:10}}));
  r=await researchWithWeb({provider:'openai',system:'research',query:'exact TVL',webSearchPolicy:'optional_exact_tvl'});assert.equal(r.value.webSearchCalls,0);assert.equal(r.value.webSearchCountBasis,'observed_output_items');
`));
test('worker saves final audit with task lease, owner and exact completed run before publishing; no new model invocation',()=>{
  const worker=readFileSync('apps/worker/src/index.ts','utf8');assert.match(worker,/verifyResearchCoverage\(\{taskId:task.id,jobId/);assert.match(worker,/researchCoverageVerification/);assert.match(worker,/WHERE id=\$1 AND owner_user_id=\$2 AND task_id=\$3 AND job_id=\$4 AND worker_id=\$5/);assert.match(worker,/t.attempts=\$7 AND t.lease_until>now\(\)/);assert.ok(worker.indexOf('RESEARCH_COVERAGE_MANIFEST_NOT_SAVED')<worker.indexOf('await addAssistantMessage(task.ownerUserId, jobConversationId, answer,'));assert.match(worker,/reportContentHash/);assert.match(worker,/renderVerifiedResearch\(coveredAnswer,requirements,coverageVerification\)/);assert.match(worker,/replayedSynthesis/);
});
