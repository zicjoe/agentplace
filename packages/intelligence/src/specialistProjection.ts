import type { IntelligenceEvidence } from './index.js';
import type { IntelligenceEvidencePacket } from './evidencePacket.js';
import type { ResearchRequirementInput, researchPlanDiagnostics } from './researchPlan.js';

export const SPECIALIST_PROJECTION_POLICY = 'm17-r4h.3-v1';
type Plan = ReturnType<typeof researchPlanDiagnostics>;
type Mode = 'distinct_requirements'|'overlap_review'|'full_specialty_review';
export interface SpecialistProjectionDiagnostics {
  policyVersion:string;
  mode:'shared_full'|'assigned_scope_projection';
  reason:string;
  assignedRequirementIds:string[];
  sharedRecords:number;
  selectedRecords:number;
  excludedRecords:number;
  excludedEvidenceIds:string[];
  sharedPacketCharacters:number;
  projectedPacketCharacters:number;
  scopeNoticeCharacters:number;
  suppliedEvidenceCharacters:number;
  retainedSharedRelevantIds:string[];
  relevantBudgetOmissions:number;
}
export interface SpecialistProjection {
  packet:IntelligenceEvidencePacket;
  note:string;
  diagnostics:SpecialistProjectionDiagnostics;
}

/** Context selection only. No provider calls, evidence mutation, requirement
 * reassignment or authority changes. The lead retains its original packet.
 * Advisory lexical associations alone are not permission to drop evidence.
 */
export function projectSpecialistEvidence(args:{
  enabled:boolean; assignmentMode:Mode; taskId:string; jobId:string;
  requirements:readonly ResearchRequirementInput[];
  plan:Plan; evidence:readonly IntelligenceEvidence[];
  sharedPacket:IntelligenceEvidencePacket;
  buildPacket:(rows:readonly IntelligenceEvidence[],options:{priorityCapabilities:readonly string[]})=>IntelligenceEvidencePacket;
}):SpecialistProjection {
  const {sharedPacket,evidence,requirements,plan}=args;
  const assignedRequirementIds=requirements.map(r=>r.id);
  const base={policyVersion:SPECIALIST_PROJECTION_POLICY,assignedRequirementIds,sharedRecords:evidence.length,sharedPacketCharacters:sharedPacket.prompt.length};
  const full=(reason:string):SpecialistProjection=>({packet:sharedPacket,note:'',diagnostics:{...base,mode:'shared_full',reason,selectedRecords:evidence.length,excludedRecords:0,excludedEvidenceIds:[],projectedPacketCharacters:sharedPacket.prompt.length,scopeNoticeCharacters:0,suppliedEvidenceCharacters:sharedPacket.prompt.length,retainedSharedRelevantIds:[...sharedPacket.diagnostics.includedEvidenceIds],relevantBudgetOmissions:sharedPacket.diagnostics.omittedRecords}});
  if(!args.enabled)return full('protected_context_or_recovery');
  if(args.assignmentMode!=='distinct_requirements')return full('full_or_overlap_review');
  if(!requirements.length)return full('assignment_scope_not_explicit');
  if(plan.omittedRoutes||plan.omittedSubjects||plan.skipped.length||plan.nonLiveCapabilities.length)return full('planning_gaps');
  if(evidence.some(e=>e.taskId!==args.taskId||e.jobId!==args.jobId)||new Set(evidence.map(e=>e.id)).size!==evidence.length)return full('evidence_binding_uncertain');
  const key=(query:string,network:string)=>JSON.stringify([query.trim().toLowerCase(),network]);
  // An anchored, single-scope metric grammar also supports ordinary planner
  // rows without scope arrays. Match a known exact plan subject and the whole
  // requirement; qualifiers, comparisons, negatives or ambiguous names fall back.
  const scopesFor=(r:ResearchRequirementInput):string[]=>{
    if(r.appliesTo?.length)return r.appliesTo.map(s=>key(s.query,s.network));
    const match=/^For (.+) on (arbitrum|base|ethereum|bnb|solana), (?:report|investigate) (?:the )?(?:base (?:USDC )?supply APY|supply APY|TVL|total value locked|available withdrawal liquidity|utilization|withdrawal conditions)\.?$/i.exec(r.text.trim());
    if(!match)return [];
    const query=match[1]!,network=match[2]!.toLowerCase();
    const matches=plan.subjects.filter(s=>s.kind==='protocol'&&s.network===network&&s.query.toLowerCase()===query.toLowerCase()&&!s.address);
    return matches.length===1?[key(query,network)]:[];
  };
  const scopeLists=requirements.map(scopesFor);
  if(scopeLists.some(s=>!s.length))return full('assignment_scope_not_explicit');
  const scopes=new Set(scopeLists.flat());
  const byId=new Map(plan.steps.map(s=>[s.id,s]));
  if(byId.size!==plan.steps.length)return full('planning_gaps');
  const requiredSteps=new Set<string>();
  for(const [index,r] of requirements.entries()){
    const ownScopes=scopeLists[index]!;
    const association=plan.requirements.find(p=>p.id===r.id);
    if(!association?.candidateCapabilityIds.length||!association.candidateStepIds.length)return full('assignment_mapping_uncertain');
    const candidates=association.candidateStepIds.map(id=>byId.get(id));
    if(candidates.some(s=>!s||s.subject.kind!=='protocol'||!s.subject.network||!ownScopes.includes(key(s.subject.query,s.subject.network))))return full('assignment_mapping_uncertain');
    for(const scope of ownScopes){
      if(!candidates.some(s=>s?.subject.network&&key(s.subject.query,s.subject.network)===scope))return full('assignment_mapping_uncertain');
    }
    for(const id of association.candidateStepIds)requiredSteps.add(id);
  }
  // Keep all observations at assigned protocol/network scopes, not just the
  // preferred capability. This retains alternate sources, contradictions,
  // unavailable observations and context needed to interpret market facts.
  // Non-protocol evidence (including identity and wallet dependencies) stays
  // intact; unbound/ambiguous observations are never classified as irrelevant.
  for(const s of plan.steps)if(s.subject.kind!=='protocol'||!s.subject.network||scopes.has(key(s.subject.query,s.subject.network)))requiredSteps.add(s.id);
  const pending=[...requiredSteps];
  for(let i=0;i<pending.length;i++){
    const step=byId.get(pending[i]!);
    if(!step)return full('dependency_mapping_uncertain');
    for(const dependency of step.dependsOn){if(!byId.has(dependency))return full('dependency_mapping_uncertain');if(!requiredSteps.has(dependency)){requiredSteps.add(dependency);pending.push(dependency);}}
  }
  const keptIds=new Set(plan.steps.filter(s=>requiredSteps.has(s.id)).flatMap(s=>s.evidenceIds));
  const excludedCandidates=new Set(plan.steps.filter(s=>!requiredSteps.has(s.id)).flatMap(s=>s.evidenceIds));
  const excluded=evidence.filter(e=>e.subjectKind==='protocol'&&!!e.network&&!scopes.has(key(e.subjectQuery,e.network))&&!keptIds.has(e.id)&&excludedCandidates.has(e.id));
  if(!excluded.length)return full('all_evidence_relevant_or_uncertain');
  const excludedIds=new Set(excluded.map(e=>e.id));
  const selected=evidence.filter(e=>!excludedIds.has(e.id));
  const excludedScopes=[...new Set(excluded.map(e=>`${e.subjectQuery} on ${e.network}`))];
  const note=`SPECIALIST EVIDENCE SCOPE: ${excluded.length} structured record(s) from other assigned-team scopes (${excludedScopes.join('; ')}) are outside this specialist projection; the lead retains the shared evidence foundation. This is context selection, not proof of absence, verification, independent corroboration or a change to the assigned work. Investigate relevant unresolved information or disclose limitations. Do not attribute findings about excluded scopes to this projection.`;
  if(note.length>1200)return full('scope_notice_limit');
  let packet:IntelligenceEvidencePacket;
  try{packet=args.buildPacket(selected,{priorityCapabilities:sharedPacket.diagnostics.priorityCapabilities});}catch{return full('projection_packet_unavailable');}
  const included=new Set(packet.diagnostics.includedEvidenceIds);
  const retainedSharedRelevantIds=sharedPacket.diagnostics.includedEvidenceIds.filter(id=>!excludedIds.has(id));
  // Never lose a relevant row already present in the shared packet. A budget
  // omission that is not summarized also blocks projection; the original
  // shared packet remains the fallback, with its own limitations intact.
  if(retainedSharedRelevantIds.some(id=>!included.has(id))||packet.diagnostics.omissionSummaryRemaining>0)return full('relevant_evidence_budget_gap');
  // The normalizer may allocate its data-field budget differently after a
  // subset is selected. Do not replace an existing relevant field with a
  // smaller/different sample. If uncertain, preserve the original shared packet.
  const dataRows=(prompt:string)=>{
    const rows=new Map<string,Record<string,unknown>>();
    for(const line of prompt.split('\n')){
      const match=/^persisted_evidence_id=("(?:[^"\\]|\\.)*") .*? data=(\{.*\}) data_omitted_fields=\d+ sampled_arrays=\d+$/.exec(line);
      if(match)rows.set(JSON.parse(match[1]!) as string,JSON.parse(match[2]!) as Record<string,unknown>);
    }
    return rows;
  };
  const preserves=(old:unknown,next:unknown):boolean=>{
    if(JSON.stringify(old)===JSON.stringify(next))return true;
    if(!old||typeof old!=='object'||Array.isArray(old))return false;
    const sample=old as {sample?:unknown[];totalItems?:number;includedItems?:number};
    if(Object.keys(sample).length!==3||!Array.isArray(sample.sample)||typeof sample.totalItems!=='number'||sample.includedItems!==sample.sample.length)return false;
    const list=Array.isArray(next)?next:(next as {sample?:unknown[]}|null|undefined)?.sample;
    const total=Array.isArray(next)?next.length:(next as {totalItems?:number}|null|undefined)?.totalItems;
    if(!Array.isArray(next)&&(!next||typeof next!=='object'||Object.keys(next).length!==3||(next as {includedItems?:number}).includedItems!==list?.length))return false;
    return Array.isArray(list)&&total===sample.totalItems&&list.length>=sample.sample.length&&sample.sample.every((item,i)=>JSON.stringify(item)===JSON.stringify(list[i]));
  };
  try{
    const oldRows=dataRows(sharedPacket.prompt),newRows=dataRows(packet.prompt);
    for(const id of retainedSharedRelevantIds){const old=oldRows.get(id),next=newRows.get(id);if(!old||!next||Object.entries(old).some(([field,value])=>!preserves(value,next[field])))return full('relevant_data_field_changed');}
  }catch{return full('relevant_data_field_changed');}
  if(packet.prompt.length+note.length+2>=sharedPacket.prompt.length)return full('no_context_reduction');
  return {packet,note,diagnostics:{...base,mode:'assigned_scope_projection',reason:'explicit_assigned_scopes',selectedRecords:selected.length,excludedRecords:excluded.length,excludedEvidenceIds:[...excludedIds],projectedPacketCharacters:packet.prompt.length,scopeNoticeCharacters:note.length+2,suppliedEvidenceCharacters:packet.prompt.length+note.length+2,retainedSharedRelevantIds,relevantBudgetOmissions:packet.diagnostics.omittedRecords}};
}
