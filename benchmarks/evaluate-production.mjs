// Local, read-only evaluation. No provider, database or application runtime imports.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { summarizeTask } from './ledger.mjs';

const load = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const baseline = load('./recorded-baselines.json');
const reviewRegistry = load('./quality-reviews.json');
const rubric = ['amountAgreement','exactScope','sourceAttribution','retrievalTimestamp','measurementTimeDisclosure','materialExtraClaims','requirementCompleteness','presentationAndDelivery'];
const states = new Set(['supported','contradicted','not_established','not_applicable','not_reviewed']);
const hash = id => createHash('sha256').update(id).digest('hex');
const count = v => Number.isSafeInteger(v) && v >= 0 ? v : null;
const percentReduction = (before, after) => Number.isFinite(before) && before > 0 && Number.isFinite(after) && after >= 0 ? Math.round((before - after) / before * 10000) / 100 : null;
const exactMoney = s => typeof s === 'string' && /^\d+\.\d{8}$/.test(s) ? BigInt(s.replace('.','')) : null;
const moneyReduction = (a,b) => {
  const x=exactMoney(a),y=exactMoney(b);
  if(x===null||y===null||x===0n)return null;
  const difference=x-y,abs=difference<0n?-difference:difference;
  return (difference<0n?-1:1)*Number((abs*10000n+x/2n)/x)/100;
};

function evaluateReview(review) {
  if (review && (typeof review.basis !== 'string' || !review.basis || typeof review.reviewer !== 'string' || !review.reviewer || Object.keys(review.checks??{}).some(k=>!rubric.includes(k)))) throw new Error('Invalid quality review');
  const checks = Object.fromEntries(rubric.map(key => {
    const c = review?.checks?.[key] ?? {state:'not_reviewed',basis:'No displayed-answer review for this criterion.'};
    if (!states.has(c.state) || typeof c.basis !== 'string' || !c.basis) throw new Error('Invalid quality criterion');
    return [key,{state:c.state,basis:c.basis}];
  }));
  return {basis:review?.basis??'Displayed answer not supplied for review.',reviewer:review?.reviewer??null,checks,counts:Object.fromEntries([...states].map(state=>[state,Object.values(checks).filter(c=>c.state===state).length])),overallScore:null};
}

// Reporting obligations are not financial verification labels. Do not upgrade existing coverage counts.
function canonicalAuditReview(record) {
  const a=record.canonicalAudit, f=record.snapshot;
  if(!a)return null;
  const fact=a.factVerification?.status==='verified_provider_snapshot'&&typeof f?.valueUsd==='number'&&Number.isFinite(f.valueUsd)&&f.valueUsd>=0&&a.exactTvlCheck?.freshCandidateCount===1&&a.exactTvlCheck?.distinctValues===1&&a.exactTvlCheck?.sameSnapshotConflict===false;
  const rendering=a.factVerification?.deterministicAnswerRendered===true&&a.leadExecutionMode==='no_model_invoked'&&a.durableResultRecorded===true;
  const checks={amount_usd:fact?'provider_fact_supported':'not_established',exact_scope:fact&&f.subject&&f.network?'provider_fact_supported':'not_established',source_attribution:fact&&f.sourceUrl?'source_recorded':'not_established',retrieval_time_or_unknown_measurement_time:fact&&f.retrievedAt&&f.providerObservationTime===null?'retrieval_recorded_measurement_unknown':'not_established',conditional_disclosure:fact?'condition_not_triggered':'not_established',no_broader_substitution:fact?'exact_fact_supported':'not_established',read_only:a.authority==='read_only'&&a.contextChecks?.readOnlyRoute===true?'read_only_route_recorded':'not_established'};
  return {assessmentScope:'persisted_audit_not_displayed_answer',canonicalObligations:a.obligations.map(obligation=>({obligation,state:checks[obligation]??'not_established'})),renderingRecorded:rendering,actualDisplayedObligationCompliance:'not_reviewed',providerMeasurementTime:f?.providerObservationTime??null,independentCorroboration:a.independentCorroboration??null,allRuntimeContextChecksPassed:Object.values(a.contextChecks??{}).length===12&&Object.values(a.contextChecks).every(v=>v===true),atomicPublicationRecorded:a.durableResultRecorded&&a.taskStatus==='completed'&&a.originAndJobMessageIdsRecorded,interruptedRecoveryVerified:false,transactionAbsenceIndependentlyVerified:false};
}

function importedEconomics(task) {
  const summary=summarizeTask({tasks:[task]},task.task_id);
  // Completed rows only for like-for-like cost comparison; failed/incomplete attempts remain visible in subtotal.
  const comparisonEligible=summary.exportLedgerComplete&&summary.taskStatus==='completed'&&summary.statusCounts.failed===0&&summary.statusCounts.incomplete===0&&summary.estimated.totalUsd!==null&&summary.pricingVersions.length===1&&typeof summary.pricingVersions[0]==='string'&&summary.pricingVersions[0].length>0;
  const operations=[...new Set(task.model_invocations.map(r=>r.operation??'unknown'))];
  const byOperation=operations.map(operation=>{
    const rows=task.model_invocations.filter(r=>(r.operation??'unknown')===operation);
    const subset=summarizeTask({tasks:[{...task,invocation_ledger_scope:'operation_subset',model_invocations:rows,model_runs:[]}]},task.task_id);
    return {operation,invocationRows:rows.length,models:[...new Set(rows.map(r=>`${r.provider??'unknown'}/${r.model??'unknown'}`))],statusCounts:subset.statusCounts,usage:subset.usage,estimated:subset.estimated,reconciled:subset.reconciled,invocationLatencyMs:subset.invocationLatencyMs};
  });
  return {basis:'owner_scoped_exact_task_export',summary,byOperation,comparisonEligible,pricingVersion:comparisonEligible?summary.pricingVersions[0]:null,comparisonEstimatedUsd:comparisonEligible?summary.estimated.totalUsd:null};
}

export function evaluateProduction(exported=null,{registry=baseline,reviews=reviewRegistry}={}) {
  if(registry.schemaVersion!==1||reviews.schemaVersion!==1)throw new Error('Unsupported benchmark schema');
  const imports=new Map();
  if(exported!==null){
    if(exported.report!=='agentplace-benchmark-economics-r4h5'||!Array.isArray(exported.tasks))throw new Error('Expected H.5 exact-task economics export');
    for(const t of exported.tasks){
      if(!Object.hasOwn(registry.cases,t.case_key)||imports.has(t.case_key)||typeof t.task_id!=='string'||hash(t.task_id)!==registry.cases[t.case_key].taskIdSha256)throw new Error('Unknown, duplicated or mismatched benchmark task');
      imports.set(t.case_key,importedEconomics(t));
    }
  }
  const cases=Object.fromEntries(Object.entries(registry.cases).map(([key,c])=>{
    const m=c.metrics, imported=imports.get(key)??null, recorded=m.invocationEconomics??null;
    const knownOps=count(m.operationsWithKnownOutboundAttempts), attempts=count(m.outboundAttempts), reuses=count(m.snapshotReuses);
    const comparisonBasis=knownOps!==null&&attempts!==null&&reuses!==null&&knownOps===attempts+reuses&&knownOps>0?'one_outbound_per_telemetry_observation':null;
    const recordedLedgerDiscrepancy=recorded&&imported?.summary.exportLedgerComplete?(imported.summary.invocationRows!==recorded.observedInvocationRows||imported.summary.estimated.knownSubtotalUsd!==recorded.observedEstimateSubtotalUsd||imported.byOperation.length!==recorded.observedOperations.length||imported.byOperation.some(o=>!recorded.observedOperations.includes(o.operation))||imported.summary.pricingVersions.length!==1||imported.summary.pricingVersions[0]!==recorded.pricingVersion||Object.entries(recorded.usage).some(([k,v])=>typeof v==='number'&&imported.summary.usage[k]&&imported.summary.usage[k].total!==String(v))):null;
    return [key,{origin:c.origin,sourceRecord:c.sourceRecord??null,assessedAt:c.assessedAt,cohort:key.endsWith('-a')?'exact_tvl':'lending_team',planning:{requirementRows:m.requirementRows,scopedObligations:m.scopedObligations??null,typedObligations:m.typedObligations??null,completenessStatus:m.completenessStatus??null},retrieval:{structuredOperations:m.structuredOperations,operationsWithKnownTelemetry:knownOps,outboundAttempts:attempts,snapshotReuses:reuses,comparisonBasis,observedReuseReductionPercent:comparisonBasis?percentReduction(knownOps,attempts):null,knownSnapshotGroups:m.knownSnapshotGroups},context:{leadPromptCharacters:m.leadPromptCharacters??null,specialistPromptCharacters:m.specialistPromptCharacters??null,combinedLeadSpecialistPromptCharacters:m.combinedLeadSpecialistPromptCharacters??null,evidenceCharacters:m.evidenceCharacters,legacyEvidenceCharacters:m.legacyEvidenceCharacters,evidenceNormalizationReductionPercent:percentReduction(m.legacyEvidenceCharacters,m.evidenceCharacters),projectionMode:m.projectionMode??null,projectionExcludedRecords:m.projectionExcludedRecords??null},execution:{leadResearchModelInvoked:m.leadResearchModelInvoked??null,avoidedLeadModelInvocations:m.avoidedLeadModelInvocations??null,leadWebSearchCalls:m.leadWebSearchCalls??null,leadWebSearchCountBasis:m.leadWebSearchCountBasis??null,specialistCompleted:m.specialistCompleted??null,reportMode:m.reportMode??null},timing:{recordedTaskDurationSecondsApproximate:m.taskDurationSecondsApproximate??null,exportTaskCreatedToCompletedMs:imported?.summary.taskCreatedToCompletedMs??null,retrievalToAssessmentMs:c.snapshot?Date.parse(c.assessedAt)-Date.parse(c.snapshot.retrievedAt):null,browserLatencyMs:null},financial:{typedFacts:m.typedFacts,coverageCounts:m.coverageCounts??null,scopedCounts:m.scopedCounts??null,snapshot:c.snapshot??null,canonicalAudit:canonicalAuditReview(c)},economics:{recorded,imported,recordedLedgerDiscrepancy,comparisonEstimatedUsd:recordedLedgerDiscrepancy?null:imported?.comparisonEstimatedUsd??null,pricingVersion:recordedLedgerDiscrepancy?null:imported?.pricingVersion??null,nonModelCostUsd:null},quality:evaluateReview(reviews.reviews[key])}];
  }));
  const compare=(before,after,comparability)=>{
    const a=cases[before],b=cases[after];
    const pricingComparable=a.economics.pricingVersion!==null&&a.economics.pricingVersion===b.economics.pricingVersion;
    return {before,after,comparability,observationalOnly:true,leadPromptCharacterReductionPercent:percentReduction(a.context.leadPromptCharacters,b.context.leadPromptCharacters),structuredOperationReductionPercent:percentReduction(a.retrieval.structuredOperations,b.retrieval.structuredOperations),leadWebSearchReductionPercent:percentReduction(a.execution.leadWebSearchCalls,b.execution.leadWebSearchCalls),approximateTaskDurationReductionPercent:percentReduction(a.timing.recordedTaskDurationSecondsApproximate,b.timing.recordedTaskDurationSecondsApproximate),exportTaskDurationReductionPercent:percentReduction(a.timing.exportTaskCreatedToCompletedMs,b.timing.exportTaskCreatedToCompletedMs),estimatedModelCostReductionPercent:comparability==='same_question_different_live_runs'&&pricingComparable?moneyReduction(a.economics.comparisonEstimatedUsd,b.economics.comparisonEstimatedUsd):null,pricingComparable,causalSavingsEstablished:false,qualityEquivalenceEstablished:false};
  };
  return {schemaVersion:1,policyVersion:'m17-r4h.5-v1',mode:'offline_recorded_production_evaluation',paidProviderRequests:0,caseCount:Object.keys(cases).length,importedLedgerCount:imports.size,completeComparisonLedgerCount:Object.values(cases).filter(c=>c.economics.comparisonEstimatedUsd!==null).length,cases,comparisons:[compare('r4g-a','r4g1-a','same_question_different_live_runs'),compare('r4g1-a','r4h42-a','same_question_different_live_runs'),compare('r4h4-a','r4h42-a','same_question_different_live_runs'),compare('r4h41-a','r4h42-a','same_question_different_live_runs'),compare('r4g1-b','r4h2-b','related_lending_runs_not_controlled'),compare('r4h2-b','r4h3-b','different_prompt_wording_not_equivalent')],limitations:['Recorded observations are not a controlled performance experiment. No live requests were issued.','No missing ledger, source, timing, or quality field inferred as zero. Character counts are not tokens or dollars.','Configured estimated costs are not invoices, and non-model expenses are unknown. Cache and reasoning fields may overlap input/output.','Operation subsets are known subtotals, not independent task totals.','No complete cost comparison until both exact-task exports are complete, pricing versions agree, and recorded evidence does not disagree.','Scoped representation is not semantic completeness or verified claim coverage. Canonical audit records are not displayed answer review.','Automatic narrow specialist projection and interrupted-task recovery remain unverified live.']};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [path,...extra]=process.argv.slice(2);
  if(extra.length){console.error('Usage: node benchmarks/evaluate-production.mjs [exact-task-economics-export.json]');process.exitCode=1;}
  else try{console.log(JSON.stringify(evaluateProduction(path?JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,'')):null),null,2));}catch(e){console.error(e.message);process.exitCode=1;}
}
