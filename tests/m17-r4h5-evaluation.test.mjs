import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { evaluateProduction } from '../benchmarks/evaluate-production.mjs';

const registry=JSON.parse(readFileSync(new URL('../benchmarks/recorded-baselines.json',import.meta.url),'utf8'));
const reviews=JSON.parse(readFileSync(new URL('../benchmarks/quality-reviews.json',import.meta.url),'utf8'));
const options=()=>{
  const r=structuredClone(registry);
  for(const key of Object.keys(r.cases))r.cases[key].taskIdSha256=createHash('sha256').update(`fixture-${key}`).digest('hex');
  return {registry:r,reviews};
};
const row=(key,cost='0.02000000',extra={})=>({id:`fixture-invocation-${key}`,task_id:`fixture-${key}`,operation:'manager-plan',provider:'fixture',model:'fixture',status:'completed',estimated_cost_usd_exact:cost,estimate_status:'estimated',pricing:{version:'fixture-tariff'},usage:{inputTokens:30,outputTokens:10,webSearchCalls:0,webSearchCountBasis:'provider_reported'},latency_ms:100,...extra});
const task=(key,cost,extra={})=>({case_key:key,task_id:`fixture-${key}`,task_status:'completed',task_created_at:'2026-01-01T00:00:00Z',task_completed_at:'2026-01-01T00:00:01Z',invocation_ledger_scope:'all_task_rows_owner_scoped',model_invocations:[row(key,cost)],model_runs:[],...extra});
const exportOf=(...tasks)=>({report:'agentplace-benchmark-economics-r4h5',tasks});

test('actual recorded observations preserve unknown economics, protected collaboration and quality limits',()=>{
  const r=evaluateProduction();assert.equal(r.caseCount,9);assert.equal(r.paidProviderRequests,0);assert.equal(r.completeComparisonLedgerCount,0);assert.equal(r.cases['r4h2-b'].retrieval.observedReuseReductionPercent,75);assert.equal(r.cases['r4h3-b'].context.projectionExcludedRecords,0);assert.equal(r.cases['r4h3-b'].retrieval.observedReuseReductionPercent,83.33);assert.equal(r.cases['r4h42-a'].economics.recorded.observedEstimateSubtotalUsd,'0.01422850');assert.equal(r.cases['r4h42-a'].context.leadPromptCharacters,null);assert.equal(r.cases['r4h42-a'].quality.counts.not_reviewed,8);assert.equal(r.cases['r4h41-a'].quality.counts.supported,5);assert.equal(r.cases['r4h41-a'].quality.overallScore,null);assert.ok(r.comparisons.every(c=>c.estimatedModelCostReductionPercent===null));
});
test('canonical audit distinguishes financial fact, conditional disclosure and unknown presentation',()=>{
  const a=evaluateProduction().cases['r4h42-a'];assert.equal(a.financial.coverageCounts.verified,0);assert.equal(a.financial.typedFacts,1);const v=a.financial.canonicalAudit;assert.equal(v.canonicalObligations.length,7);assert.equal(v.canonicalObligations.find(x=>x.obligation==='conditional_disclosure').state,'condition_not_triggered');assert.equal(v.actualDisplayedObligationCompliance,'not_reviewed');assert.equal(v.renderingRecorded,true);assert.equal(v.transactionAbsenceIndependentlyVerified,false);assert.equal(v.interruptedRecoveryVerified,false);assert.equal(a.timing.retrievalToAssessmentMs,206);
});
test('exact-task import uses ledger without duplicate model-run costs; comparisons require both complete same-tariff runs',()=>{
  const a=task('r4g-a','0.04000000'),b=task('r4g1-a','0.02000000');a.model_runs=[{invocation_id:a.model_invocations[0].id,estimated_cost_usd:999}];const r=evaluateProduction(exportOf(a,b),options());assert.equal(r.completeComparisonLedgerCount,2);assert.equal(r.comparisons[0].estimatedModelCostReductionPercent,50);assert.equal(r.cases['r4g-a'].economics.imported.byOperation[0].estimated.knownSubtotalUsd,'0.04000000');assert.equal(r.cases['r4g-a'].economics.imported.byOperation[0].estimated.totalUsd,null);assert.equal(r.cases['r4g-a'].economics.imported.summary.reconciled.totalUsd,null);assert.equal(r.comparisons[0].causalSavingsEstablished,false);assert.ok(!JSON.stringify(r).includes('fixture-r4g-a'));
});
test('missing, pending, incomplete, failed, unlinked, partial tariff and mixed pricing cannot establish comparison savings',()=>{
  const a=task('r4g-a','0.04000000');for(const b of [task('r4g1-a',undefined,{model_invocations:[]}),task('r4g1-a',undefined,{model_invocations:[row('r4g1-a',undefined,{status:'pending'})]}),task('r4g1-a',undefined,{model_invocations:[row('r4g1-a',undefined,{status:'incomplete'})]}),task('r4g1-a',undefined,{model_invocations:[row('r4g1-a',undefined,{status:'failed'})]}),task('r4g1-a',undefined,{model_runs:[{invocation_id:null}]}),task('r4g1-a',undefined,{model_invocations:[row('r4g1-a',undefined,{estimate_status:'partial'})]}),task('r4g1-a',undefined,{model_invocations:[row('r4g1-a',undefined,{pricing:{version:'other'}})]}),task('r4g1-a',undefined,{task_status:'failed'})])assert.equal(evaluateProduction(exportOf(a,b),options()).comparisons[0].estimatedModelCostReductionPercent,null);
});
test('reject unknown, duplicate, foreign task and malformed ledger imports',()=>{
  const t=task('r4g-a');for(const x of [exportOf(t,t),exportOf({...t,case_key:'r4g-b'}),exportOf({...t,case_key:'unknown'}),exportOf({...t,model_invocations:[row('r4g-b')]}),exportOf({...t,model_invocations:[row('r4g-a'),row('r4g-a')]}),{tasks:[t]}])assert.throws(()=>evaluateProduction(x,options()));
});
test('observed successful ledger and imported records disagree rather than silently overriding the baseline',()=>{
  const r=evaluateProduction(exportOf(task('r4h42-a')),options()).cases['r4h42-a'];assert.equal(r.economics.recordedLedgerDiscrepancy,true);assert.equal(r.economics.comparisonEstimatedUsd,null);
});
test('same exact-task ledger reconciles the observed H42 record and preserves unknown invoice',()=>{
  const m=registry.cases['r4h42-a'].metrics.invocationEconomics;
  const t=task('r4h42-a',m.observedEstimateSubtotalUsd,{model_invocations:[row('r4h42-a',m.observedEstimateSubtotalUsd,{provider:m.provider,model:m.model,pricing:{version:m.pricingVersion},usage:m.usage})]});
  const a=evaluateProduction(exportOf(t),options()).cases['r4h42-a'];assert.equal(a.economics.recordedLedgerDiscrepancy,false);assert.equal(a.economics.comparisonEstimatedUsd,'0.01422850');assert.equal(a.economics.imported.summary.reconciled.totalUsd,null);
});
test('manual rubric cannot conflate missing review with verified answer',()=>{
  const o=options();o.reviews=structuredClone(reviews);o.reviews.reviews['r4g-a']={basis:'test',reviewer:'test',checks:{amountAgreement:{state:'invented',basis:'test'}}};assert.throws(()=>evaluateProduction(null,o));
});
