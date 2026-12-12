import type { IntelligenceEvidence } from './index.js';
import type { ResearchRequirementInput, researchPlanDiagnostics } from './researchPlan.js';

export const COVERAGE_VERIFICATION_POLICY='m17-r4g.1-v1';
export type CoverageState='verified'|'partial'|'unverified'|'conflicting'|'unavailable';
type PlanDiagnostics=ReturnType<typeof researchPlanDiagnostics>;
type Calculation={evidenceId:string;subject:string;network:string;pool:string;symbol:string;principalUsd:number;apyPercent:number;annualGrossUsd:number};
type SpecialistStep={workerId:string;status:string;lastErrorCode:string|null};
const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
const canonical=(value:string)=>value.trim().toLowerCase().replace(/[-_\s]+/g,' ');
const fingerprint=(e:IntelligenceEvidence)=>typeof e.data.snapshotFingerprint==='string'&&/^[a-f0-9]{64}$/i.test(e.data.snapshotFingerprint)?e.data.snapshotFingerprint:null;
const distinct=<T>(values:readonly T[])=>[...new Set(values)];

interface TvlFact {
  kind:'protocol_tvl_usd'; subject:string; network:string; valueUsd:number;
  evidenceIds:string[]; sourceUrl:string; retrievedAt:string; providerObservationTime:null;
  snapshotFingerprint:string;
}
interface ScopeAudit {query:string;network:string;state:CoverageState;candidateEvidenceIds:string[];reason:string;}
interface RequirementAudit {
  id:string; state:CoverageState; reason:string; basis:string;
  candidateEvidenceIds:string[]; supportingEvidenceIds:string[]; scopeAssessments?:ScopeAudit[];
}

/** Only the known DeFiLlama chain TVL schema can establish a typed financial
 * fact in this baseline. Provider status alone never proves a requirement. */
function exactTvl(e:IntelligenceEvidence,subject:string,network:string):TvlFact|null {
  const metric=record(e.data.scopedProtocolTvl),resolution=record(e.data.protocolResolution),params=record(e.data.requestParameters);
  const fp=fingerprint(e);
  if(e.status!=='verified'||e.provider!=='defillama'||e.subjectKind!=='protocol'||canonical(e.subjectQuery)!==canonical(subject)||e.network!==network||
    !['protocol.tvl.read','protocol.metrics.read'].includes(e.capabilityId)||e.implementationId!==`defillama-protocol-${e.capabilityId==='protocol.tvl.read'?'tvl':'metrics'}-v1`||
    metric.match!=='exact'||metric.network!==network||!finite(metric.tvlUsd)||metric.tvlUsd<0||metric.tvlUsd>Number.MAX_SAFE_INTEGER||
    typeof metric.slug!=='string'||typeof metric.name!=='string'||![metric.slug,metric.name].some(v=>canonical(v)===canonical(subject))||
    resolution.reason!=='exact_match'||resolution.exactCount!==1||resolution.network!==network||params.endpoint!=='https://api.llama.fi/protocols'||params.network!==network||params.subject!==e.subjectQuery||
    !fp||!e.sourceUrl||e.sourceUrl!==`https://defillama.com/protocol/${encodeURIComponent(metric.slug)}`||!Number.isFinite(Date.parse(e.observedAt))||!Number.isFinite(Date.parse(e.fetchedAt))||Date.parse(e.fetchedAt)<Date.parse(e.observedAt))return null;
  return {kind:'protocol_tvl_usd',subject:metric.name,network,valueUsd:metric.tvlUsd,evidenceIds:[e.id],sourceUrl:e.sourceUrl,retrievedAt:e.observedAt,providerObservationTime:null,snapshotFingerprint:fp};
}

/** Never promote a hypothetical pool calculation to a verified market or
 * a verified model claim. Check the original request amount and exact row. */
function auditCalculation(c:Calculation,rows:readonly IntelligenceEvidence[],request:string) {
  const amounts=[...request.matchAll(/\$\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?![\d,.])/g)];
  const symbol=c.symbol.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const symbolRequested=!!symbol&&new RegExp(`(?:^|[^a-z0-9._-])${symbol}(?=$|[^a-z0-9._-])`,'i').test(request);
  const principal=amounts.length===1?Number(amounts[0]![1]!.replace(/,/g,'')):null;
  const e=rows.find(row=>row.id===c.evidenceId&&row.capabilityId==='protocol.yield.read'&&row.subjectQuery===c.subject&&row.network===c.network&&['partial','verified'].includes(row.status));
  const pools=Array.isArray(e?.data.pools)?e.data.pools.map(record).filter(p=>p.pool===c.pool&&p.symbol===c.symbol&&typeof p.chain==='string'&&p.chain.toLowerCase()===c.network):[];
  const amount=c.principalUsd*c.apyPercent/100;
  const valid=symbolRequested&&principal===c.principalUsd&&finite(principal)&&principal>0&&principal<=1e12&&pools.length===1&&finite(c.apyPercent)&&c.apyPercent>=-100&&pools[0]?.apy===c.apyPercent&&finite(amount)&&Math.abs(amount)<=Number.MAX_SAFE_INTEGER/100&&Math.round(amount*100)/100===c.annualGrossUsd;
  return {...c,state:valid?'arithmetic_verified':'unverified',reason:valid?'hypothetical_gross_annual_arithmetic_only':'input_or_result_mismatch',marketVerified:false,modelClaimVerified:false};
}

export function verifyResearchCoverage(args:{taskId:string;jobId:string;request:string;requirements:readonly ResearchRequirementInput[];plan:PlanDiagnostics;evidence:readonly IntelligenceEvidence[];includedIds:readonly string[];calculations:readonly Calculation[];supportingWorkerIds:readonly string[];specialistSteps:readonly SpecialistStep[];allowExactTvl:boolean;replayedSynthesis:boolean;now:number;leadSourceCount:number;leadModelSourceCount:number;leadWebSearchCalls:number|null;leadWebSearchCountBasis:string|null;leadExecutionMode?:'no_model_invoked'}) {
  const rows=args.evidence.filter(e=>e.taskId===args.taskId&&e.jobId===args.jobId);
  const plannedIds=new Set(args.plan.steps.flatMap(s=>s.evidenceIds));
  const scoped=rows.filter(e=>plannedIds.has(e.id));
  const included=new Set(args.includedIds);
  const match=/^what is (?:the )?(?:current |latest )?(?:tvl|total value locked) (?:of|for) ([a-z0-9][a-z0-9 -]{1,60}) on (arbitrum|base|ethereum|bnb|solana)\??$/i.exec(args.request.trim());
  const subject=match?.[1],network=match?.[2]?.toLowerCase();
  const exact=subject&&network?scoped.flatMap(e=>{const fact=exactTvl(e,subject,network);return fact?[fact]:[];}):[];
  const values=distinct(exact.map(f=>f.valueUsd));
  // Different retrieval times are not proof of conflicting market timestamps.
  // Disagreement within the SAME provider snapshot is an integrity conflict.
  const conflicting=exact.some(a=>exact.some(b=>a.snapshotFingerprint===b.snapshotFingerprint&&a.valueUsd!==b.valueUsd));
  const fresh=exact.filter(f=>args.now-Date.parse(f.retrievedAt)>=0&&args.now-Date.parse(f.retrievedAt)<=120000);
  const tvlRow=fresh.find(f=>f.evidenceIds.some(id=>included.has(id)&&scoped.some(e=>e.id===id&&e.capabilityId==='protocol.tvl.read')));
  // Fact validity is independent of the report/search policy. A valid recorded
  // snapshot may coexist with unresolved obligations and additional web analysis.
  const eligible=!!tvlRow&&!args.replayedSynthesis&&!conflicting&&values.length===1&&args.plan.subjects.length===1&&distinct(exact.map(f=>f.snapshotFingerprint)).length===1;
  const fact:TvlFact|null=eligible&&tvlRow?{...tvlRow,evidenceIds:distinct(exact.flatMap(f=>f.evidenceIds))}:null;
  const deterministicAnswer=!!fact&&args.allowExactTvl&&args.leadWebSearchCalls===0&&(args.leadWebSearchCountBasis==='provider_reported'||(args.leadExecutionMode==='no_model_invoked'&&args.leadWebSearchCountBasis==='not_invoked'))&&args.leadModelSourceCount===0;
  const audits:RequirementAudit[]=args.requirements.map(r=>{
    const a=args.plan.requirements.find(x=>x.id===r.id);
    const stepIds=new Set(a?.candidateStepIds??[]);
    const ids=new Set(args.plan.steps.filter(s=>stepIds.has(s.id)).flatMap(s=>s.evidenceIds));
    const candidates=scoped.filter(e=>ids.has(e.id));
    const candidateEvidenceIds=distinct(candidates.map(e=>e.id));
    const result=(state:CoverageState,reason:string,basis:string,supportingEvidenceIds:string[]=[]):RequirementAudit=>({id:r.id,state,reason,basis,candidateEvidenceIds,supportingEvidenceIds});
    const families=a?.families??[];
    if(args.replayedSynthesis)return result('unverified','replayed_report_not_reverified','Recovered prose is not verified against a newly retrieved snapshot.');
    if(families.includes('perps'))return result('unverified','perpetuals_domain_not_verified','Dedicated perpetuals facts are not deterministically verified; lending and DEX observations cannot establish them.');
    if(families.includes('tvl')&&conflicting)return result('conflicting','same_snapshot_value_conflict','Exact scoped TVL records disagree within one provider snapshot. No verified value selected.');
    if(fact){
      // Exact narrow output is produced by code, not by trusting the model's
      // table or attempting universal free-text entailment. Verify only the
      // explicitly supported atomic requirement forms; compound requests stay partial.
      const text=r.text.trim();
      const amountOnly=/^(?:report|provide|state) (?:the )?(?:tvl|total value locked)(?: (?:amount|value))?(?: and (?:its )?(?:currency|unit)(?: or unit)?)?\.?$/i.test(text);
      const positiveScope=text.split(/\s+rather than\s+/i)[0]?.replace(/[.]$/,'')??'';
      const scopeOnly=!!subject&&!!network&&canonical(positiveScope)===canonical(`Verify that the figure is scoped to ${subject} on ${network}`)&&(!/\brather than\b/i.test(text)||/\brather than (?:a broader figure|cross-chain TVL)\.?$/i.test(text));
      if(deterministicAnswer&&(amountOnly||scopeOnly))return result('verified','typed_tvl_fact_rendered','The deterministic output supplies the exact scoped provider TVL fact.',fact.evidenceIds);
      if(families.includes('tvl')||/\b(?:source|observation time|retrieval time|timestamp)\b/i.test(text))return result('partial','typed_fact_with_unverified_requirement_elements','Exact scoped USD TVL and retrieval time are supplied; provider measurement time and other requirement elements, including any Worker-generated claims, are not independently verified.',fact.evidenceIds);
    }
    if(families.includes('tvl')&&match&&exact.length&&!fresh.length)return result('unverified','retrieval_stale_or_future','The exact TVL retrieval is outside the 120-second freshness bound at assessment.');
    if(families.includes('tvl')&&match&&values.length>1)return result('unverified','different_snapshot_values','Recorded values differ across retrievals; no single current value is deterministically selected.');
    if(families.includes('withdrawal'))return result('unverified','market_liquidity_not_established','Protocol TVL and candidate pool yield are not withdrawable reserve evidence.');
    if(families.includes('yield')||families.includes('market')){
      const partial=candidates.filter(e=>e.capabilityId==='protocol.yield.read'&&e.status==='partial'&&Array.isArray(e.data.pools)&&e.data.pools.length>0);
      if(partial.length)return result('partial','candidate_pool_only','Candidate pool observations exist; precise asset, market, base APY, incentives and applicability are not established by this check.');
    }
    if(candidates.length&&candidates.every(e=>e.status==='unavailable'||e.status==='error'))return result('unavailable','candidate_observations_unavailable','Candidate structured retrievals were unavailable or failed; this does not prove absence of a market or a web finding.');
    return result('unverified','no_supported_deterministic_check','No applicable deterministic check establishes this requirement. Web or Worker analysis may address it, but is not independently verified here.');
  });
  // A repeated template is not a single-market check. Record each explicit
  // obligation separately, even if the Manager failed to plan that scope.
  for(const audit of audits){
    const requirement=args.requirements.find(r=>r.id===audit.id);
    if(!requirement?.appliesTo?.length)continue;
    const association=args.plan.requirements.find(r=>r.id===audit.id);
    audit.scopeAssessments=requirement.appliesTo.map(scope=>{
      const steps=args.plan.steps.filter(s=>association?.candidateStepIds.includes(s.id)&&s.subject.kind===scope.kind&&canonical(s.subject.query)===canonical(scope.query)&&s.subject.network===scope.network);
      const ids=new Set(steps.flatMap(s=>s.evidenceIds));
      const candidates=scoped.filter(e=>ids.has(e.id));
      const result=(state:CoverageState,reason:string):ScopeAudit=>({query:scope.query,network:scope.network,state,reason,candidateEvidenceIds:distinct(candidates.map(e=>e.id))});
      if(args.replayedSynthesis)return result('unverified','replayed_report_not_reverified');
      if(!steps.length)return result('unverified','no_applicable_structured_step');
      if(association?.families.includes('withdrawal'))return result('unverified','market_liquidity_not_established');
      if((association?.families.includes('market')||association?.families.includes('yield'))&&candidates.some(e=>e.capabilityId==='protocol.yield.read'&&['partial','verified'].includes(e.status)))return result('partial','candidate_pool_only');
      if(candidates.length&&candidates.every(e=>e.status==='unavailable'||e.status==='error'))return result('unavailable','candidate_observations_unavailable');
      return result('unverified','no_supported_deterministic_check');
    });
    audit.state=audit.scopeAssessments.some(s=>s.state==='partial')?'partial':audit.scopeAssessments.every(s=>s.state==='unavailable')?'unavailable':'unverified';
    audit.reason='scoped_template_not_fully_verified';
    audit.basis='Each explicit scope is assessed separately; candidate records do not establish precise market-level facts.';
    audit.supportingEvidenceIds=[];
  }
  const scopedObligationCounts:Record<CoverageState,number>={verified:0,partial:0,unverified:0,conflicting:0,unavailable:0};
  for(const audit of audits)for(const scope of audit.scopeAssessments??[])scopedObligationCounts[scope.state]++;
  const snapshotGroups=new Map<string,string[]>();
  for(const e of rows){const fp=fingerprint(e);if(!fp)continue;const key=`${e.provider}:${fp}`;snapshotGroups.set(key,[...(snapshotGroups.get(key)??[]),e.id]);}
  const counts:Record<CoverageState,number>={verified:0,partial:0,unverified:0,conflicting:0,unavailable:0};
  for(const audit of audits)counts[audit.state]++;
  return {policyVersion:COVERAGE_VERIFICATION_POLICY,assessmentScope:'structured_evidence_only',assessedAt:new Date(args.now).toISOString(),
    reportMode:deterministicAnswer?'deterministic_exact_tvl':'model_analysis_with_audit',...(args.leadExecutionMode?{leadExecutionMode:args.leadExecutionMode}:{}),replayedSynthesis:args.replayedSynthesis,modelReportVerification:'not_performed',leadWebSearchCalls:args.leadWebSearchCalls,leadWebSearchCountBasis:args.leadWebSearchCountBasis,
    requirements:audits,counts,scopedObligationCounts,facts:fact?[fact]:[],factVerification:{status:fact?'verified_provider_snapshot':'not_established',reason:fact?'exact_scoped_provider_snapshot':args.replayedSynthesis?'replayed_report_not_reverified':!match?'unsupported_request_shape':conflicting?'same_snapshot_value_conflict':values.length>1?'different_snapshot_values':!exact.length?'no_exact_typed_observation':!fresh.length?'retrieval_stale_or_future':!tvlRow?'required_tvl_row_not_included':args.plan.subjects.length!==1?'subject_count_not_one':'multiple_snapshot_groups',independentOfReportEligibility:true,reportPolicyAllowsDeterministicRendering:args.allowExactTvl,deterministicAnswerRendered:deterministicAnswer,providerMeasurementTime:fact?'unknown':'not_established'},exactTvlCheck:{candidateCount:exact.length,freshCandidateCount:fresh.length,distinctValues:values.length,sameSnapshotConflict:conflicting},
    sourceSummary:{records:rows.length,knownSnapshotGroups:snapshotGroups.size,recordsWithoutFingerprint:rows.filter(e=>!fingerprint(e)).length,sharedSnapshots:[...snapshotGroups].filter(([,ids])=>ids.length>1).map(([key,ids])=>({key,evidenceIds:ids})),leadSourceReferenceCount:args.leadSourceCount,independentCorroboration:'not_established'},
    calculations:args.replayedSynthesis?[]:args.calculations.map(c=>auditCalculation(c,rows,args.request)),
    specialistContributions:args.supportingWorkerIds.map(workerId=>{const step=args.specialistSteps.find(s=>s.workerId===workerId);return {workerId,executionStatus:step?.status??'not_recorded',lastErrorCode:step?.lastErrorCode??null,contentVerification:'not_performed'};})};
}
export type ResearchCoverageVerification=ReturnType<typeof verifyResearchCoverage>;

/** Strip only a model-authored Coverage section's contiguous Markdown table.
 * Preserve non-table prose and later headings. The runtime table is authoritative
 * about the limited check, not a semantic audit of the entire model answer. */
function extractModelCoverage(answer:string):{body:string;notes:Map<string,string>} {
  const lines=answer.trim().split(/\r?\n/);const result:string[]=[];const notes=new Map<string,string>();let fence=false;
  // Split only the canonical four-column Markdown shape, honoring escaped pipes.
  const columns=(line:string)=>line.trim().replace(/^\|/,'').replace(/\|$/,'').split(/(?<!\\)\|/).map(x=>x.trim());
  for(let i=0;i<lines.length;i++){
    const line=lines[i]!;
    if(/^\s*(?:```|~~~)/.test(line)){fence=!fence;result.push(line);continue;}
    if(!fence&&/^#{1,6}\s+Coverage\s*$/i.test(line)){
      let start=i+1;while(start<lines.length&&!lines[start]!.trim())start++;
      const header=columns(lines[start]??'');const separator=columns(lines[start+1]??'');
      if(header.length===4&&/^requirement(?: id)?$/i.test(header[0]??'')&&/^basis$/i.test(header[3]??'')&&separator.length===4&&separator.every(x=>/^:?-{3,}:?$/.test(x))){
        let end=start+2;const parsed:Array<[string,string]>=[];
        while(end<lines.length&&/^\s*\|.*\|\s*$/.test(lines[end]!)){
          const row=columns(lines[end]!);if(row.length!==4||!/^R\d+$/.test(row[0]??''))break;
          parsed.push([row[0]!,row[3]!]);end++;
        }
        if(parsed.length&&new Set(parsed.map(x=>x[0])).size===parsed.length&&!(end<lines.length&&/^\s*\|/.test(lines[end]!))){
          for(const [id,basis] of parsed)if(!notes.has(id))notes.set(id,basis);
          i=end-1;continue;
        }
      }
      result.push('## Worker-reported coverage (not independently verified)');continue;
    }
    result.push(line);
  }
  return {body:result.join('\n').trim(),notes};
}
const cell=(text:string)=>text.replace(/\s+/g,' ').replace(/\|/g,'\\|');
export function renderVerifiedResearch(answer:string,requirements:readonly ResearchRequirementInput[],audit:ResearchCoverageVerification):string {
  const fact=audit.facts[0];
  const deterministic=audit.reportMode==='deterministic_exact_tvl'&&!!fact;
  const extracted=extractModelCoverage(answer);
  const observation=fact?`${fact.subject} on ${fact.network} had **$${fact.valueUsd.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})} USD in TVL** in the DeFiLlama dataset retrieved at ${fact.retrievedAt}. The figure is network-specific, not protocol-wide TVL or withdrawable liquidity. The provider's underlying measurement/update time is not supplied, so its exact market-data age is unknown.\n\nSource: ${fact.sourceUrl} (evidence: ${fact.evidenceIds[0]}).`:'';
  const body=deterministic?`## Bottom line\n\n${observation}`:[extracted.body, ...(fact?[`## Recorded structured observation\n\n${observation}`]:[]), '**Verification scope:** Worker-generated analysis is not independently verified. See the structured-evidence checks below.'].filter(Boolean).join('\n\n');
  const note=deterministic?'This numeric fact was rendered from the exact structured observation. The audit does not establish facts beyond it.':'The table below checks structured evidence only; web citations and free-text claims have not been independently verified. A completed research report is not a verified outcome.';
  const table=['## Coverage','',note,'','| Requirement | Requested analysis | Deterministic status | Basis |','| --- | --- | --- | --- |',...audit.requirements.map(r=>`| ${cell(r.id)} | ${cell(requirements.find(x=>x.id===r.id)?.text??'')} | ${r.state} | ${cell(r.basis)}${r.scopeAssessments?.length?` Scope checks: ${cell(r.scopeAssessments.map(s=>`${s.query} on ${s.network}: ${s.state} (${s.reason})`).join('; '))}.`:''}${!deterministic&&extracted.notes.get(r.id)?` Worker-reported basis (not checked): ${cell(extracted.notes.get(r.id)!)}`:''} |`)];
  if(audit.sourceSummary.sharedSnapshots.length)table.push('','Shared provider snapshots are not independent corroboration.');
  if(audit.calculations.length)table.push('','Arithmetic checks apply only to the recorded hypothetical gross calculation inputs, not market validity, future returns or arbitrary figures in the analysis.');
  return `${body}\n\n${table.join('\n')}`.trim();
}


export const DETERMINISTIC_FAST_PATH_POLICY='m17-r4h.4-v1';
export interface DeterministicFastPathDiagnostics {policyVersion:typeof DETERMINISTIC_FAST_PATH_POLICY;mode:'research_fallback'|'deterministic_exact_tvl';blockers:string[];avoidedLeadModelInvocations:number;leadResearchModelInvoked:boolean|null;leadWebSearchCalls:number|null;measurementScope:'downstream_research_only';}

/** Explicit allowlist of complete requirement forms, not keyword sufficiency.
 * The original request must itself match the narrow exact TVL grammar. Unknown
 * planner wording (even if it mentions TVL) retains the existing model path. */
export function deterministicTvlFastPath(args:Omit<Parameters<typeof verifyResearchCoverage>[0], 'allowExactTvl'|'leadWebSearchCalls'|'leadWebSearchCountBasis'|'leadModelSourceCount'|'leadSourceCount'|'leadExecutionMode'>&{
  contextEligible:boolean; optionalExactTvl:boolean; eligibleEvidenceIds:readonly string[];
}):{diagnostics:DeterministicFastPathDiagnostics;result:{audit:ResearchCoverageVerification;answer:string}|null} {
  const blockers:string[]=[];
  const match=/^what is (?:the )?(?:current |latest )?(?:tvl|total value locked) (?:of|for) ([a-z0-9][a-z0-9 -]{1,60}) on (arbitrum|base|ethereum|bnb|solana)\??$/i.exec(args.request.trim());
  if(!args.contextEligible||args.replayedSynthesis||args.supportingWorkerIds.length||args.specialistSteps.length)blockers.push('protected_context_or_recovery');
  if(!args.optionalExactTvl)blockers.push('capability_first_not_eligible');
  if(!match)blockers.push('unsupported_request_shape');
  const normalize=(s:string)=>s.trim().toLowerCase().replace(/[–—]/g,'-').replace(/\s+/g,' ').replace(/\.$/,'');
  const subject=match?.[1]??'',network=match?.[2]??'';
  const amountForms=[
    `Report the latest available TVL for ${subject} on ${network}, not ${subject.split(' ')[0]}-wide or cross-chain TVL.`,
    `Identify the latest available TVL for ${subject} on ${network}, rather than ${subject.split(' ')[0]}-wide or cross-chain TVL.`,
    `Report the current TVL of ${subject} on ${network}.`,
    `Report the current TVL for ${subject} on ${network}.`,
    `Report the latest available TVL for ${subject} on ${network}.`,
    'Report the TVL amount and currency.',
    'Report the TVL value in USD.',
  ].map(normalize);
  const auxiliaryForms=[
    'Give the observation time or date and identify the source of the figure.',
    'Provide the observation time and source for the reported value.',
    'Provide the retrieval time and source.',
    'Provide the source and retrieval timestamp.',
    'State the source and observation time.',
    `Verify that the figure is scoped to ${subject} on ${network}.`,
    `Verify that the figure is scoped to ${subject} on ${network} rather than a broader figure.`,
    `Verify that the figure is scoped to ${subject} on ${network} rather than cross-chain TVL.`,
    `State clearly if an ${subject}-specific ${network} figure cannot be verified.`,
    `If a current ${network}-specific ${subject} figure cannot be verified, state that limitation rather than substituting another TVL figure.`,
    'Do not execute transactions.',
  ].map(normalize);
  if(!args.requirements.length||!args.requirements.some(r=>amountForms.includes(normalize(r.text)))||args.requirements.some(r=>r.appliesTo?.length||![...amountForms,...auxiliaryForms].includes(normalize(r.text))))blockers.push('unsupported_requirement_wording');
  // First release: exactly one planned TVL retrieval and one persisted observation.
  // More complex plans, partial/error rows, unknown provenance, or omitted rows
  // deliberately remain on the normal research path.
  const row=args.evidence[0],step=args.plan.steps[0],scope=args.plan.subjects[0];
  if(args.evidence.length!==1||args.plan.steps.length!==1||args.plan.subjects.length!==1||args.plan.omittedRoutes||args.plan.omittedSubjects||args.plan.skipped.length||args.plan.nonLiveCapabilities.length||args.calculations.length||
    !row||!step||!scope||scope.kind!=='protocol'||canonical(scope.query)!==canonical(subject)||scope.network!==network.toLowerCase()||step.capabilityId!=='protocol.tvl.read'||step.evidenceIds.length!==1||step.evidenceIds[0]!==row.id||args.includedIds.length!==1||args.includedIds[0]!==row.id||args.eligibleEvidenceIds.length!==1||args.eligibleEvidenceIds[0]!==row.id||row.capabilityId!=='protocol.tvl.read'||row.status!=='verified'||Date.parse(row.fetchedAt)>args.now)blockers.push('not_single_exact_planned_observation');
  const fallback=():{diagnostics:DeterministicFastPathDiagnostics;result:null}=>({diagnostics:{policyVersion:DETERMINISTIC_FAST_PATH_POLICY,mode:'research_fallback' as const,blockers,avoidedLeadModelInvocations:0,leadResearchModelInvoked:null,leadWebSearchCalls:null,measurementScope:'downstream_research_only' as const},result:null});
  if(blockers.length)return fallback();
  const audit=verifyResearchCoverage({...args,allowExactTvl:true,leadExecutionMode:'no_model_invoked',leadWebSearchCalls:0,leadWebSearchCountBasis:'not_invoked',leadSourceCount:1,leadModelSourceCount:0});
  if(audit.reportMode!=='deterministic_exact_tvl'||audit.facts.length!==1){blockers.push('typed_fact_not_established');return fallback();}
  const diagnostics:DeterministicFastPathDiagnostics={policyVersion:DETERMINISTIC_FAST_PATH_POLICY,mode:'deterministic_exact_tvl',blockers,avoidedLeadModelInvocations:1,leadResearchModelInvoked:false,leadWebSearchCalls:0,measurementScope:'downstream_research_only'};
  const answer=renderVerifiedResearch('',args.requirements,audit)+'\n\nThis answer was generated directly from the recorded provider observation without a downstream research-model invocation. The earlier Manager planning invocation is separate. Independent corroboration is not established.\n\nThe coverage audit assesses the recorded requirements; semantic completeness against arbitrary requests is not independently established.';
  return {diagnostics,result:{audit,answer}};
}
