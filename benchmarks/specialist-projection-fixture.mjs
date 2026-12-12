import {buildResearchExecutionPlan, researchPlanDiagnostics, evidencePriorities} from '../packages/intelligence/src/researchPlan.ts';
import {buildIntelligenceEvidencePacket} from '../packages/intelligence/src/evidencePacket.ts';
import {projectSpecialistEvidence} from '../packages/intelligence/src/specialistProjection.ts';
import {assignSpecialistRequirements} from '../apps/worker/src/collaborationPlan.ts';

// Synthetic, same raw evidence for both variants. No provider calls.
export function specialistFixture(){
  const subjects=['Aave','Compound'].flatMap(query=>['arbitrum','base'].map(network=>({kind:'protocol',query,network})));
  subjects.push({kind:'stablecoin',query:'USDC',network:'arbitrum'});
  const routes=['protocol.yield.read','protocol.tvl.read','stablecoin.market.read'].map(capabilityId=>({capabilityId,candidates:[{capabilityId,provider:'fixture',implementationId:`fixture-${capabilityId}`}]}));
  const plan=buildResearchExecutionPlan(subjects,routes);
  const requirements=[{id:'R1',text:'For Aave on Arbitrum, investigate base USDC supply APY.'},{id:'R2',text:'For Compound on Base, report TVL.'}];
  const evidence=plan.steps.map((s,i)=>({id:`E${i+1}`,taskId:'fixture-task',jobId:'fixture-job',capabilityId:s.capabilityId,implementationId:s.candidates[0].implementationId,provider:'fixture',subjectKind:s.subject.kind,subjectQuery:s.subject.query,network:s.subject.network,status:s.subject.kind==='stablecoin'?'unavailable':'partial',summary:'Synthetic observation; no live financial claim.',limitations:['Candidate observation, not exact lending market verification.'],observedAt:'2026-12-12T12:00:00.000Z',fetchedAt:'2026-12-12T12:00:00.000Z',sourceUrl:'https://example.com/fixture',data:{snapshotFingerprint:'a'.repeat(64),requestParameters:{subject:s.subject.query,network:s.subject.network},pools:[{symbol:'USDC',chain:s.subject.network,apy:3.2,detail:'x'.repeat(300)}]}}));
  const target=evidence.find(e=>e.subjectQuery==='Aave'&&e.network==='arbitrum'&&e.capabilityId==='protocol.yield.read');
  evidence.push({...target,id:'E-conflict',data:{...target.data,pools:[{symbol:'USDC',chain:'arbitrum',apy:8.4}]},limitations:['Potential disagreement; do not select one without evidence.']});
  const metrics=researchPlanDiagnostics(plan,requirements,evidence,[]);
  const sharedPacket=buildIntelligenceEvidencePacket(evidence,{priorityCapabilities:evidencePriorities(requirements,plan)});
  const assignment=assignSpecialistRequirements({supportingWorkerIds:['w-defi'],requirements:metrics.requirements,steps:plan.steps,candidates:[{workerId:'w-defi',collaborationSelection:{reason:'distinct_primary_expertise',distinctCapabilityIds:['protocol.yield.read'],distinctPrimaryCapabilityIds:[]}}]})[0];
  const input={enabled:true,assignmentMode:assignment.mode,taskId:'fixture-task',jobId:'fixture-job',requirements:requirements.filter(r=>assignment.requirementIds.includes(r.id)),plan:metrics,evidence,sharedPacket,buildPacket:buildIntelligenceEvidencePacket};
  return {input,assignment,requirements,project:(overrides={})=>projectSpecialistEvidence({...input,...overrides})};
}
