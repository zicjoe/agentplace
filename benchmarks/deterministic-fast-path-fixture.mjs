import {readFileSync} from 'node:fs';
import {buildResearchExecutionPlan,researchPlanDiagnostics,assessCapabilityFirst} from '../packages/intelligence/src/researchPlan.ts';
import {deterministicTvlFastPath} from '../packages/intelligence/src/coverageVerification.ts';
export function fastPathFixture(caseId='r4g1-a',overrides={}){
  const cases=JSON.parse(readFileSync(new URL('./recorded-baselines.json',import.meta.url),'utf8')).cases;
  const baseline=cases[caseId];
  const request='What is the current TVL of Aave V3 on Arbitrum?';
  const requirements=overrides.requirements??baseline.requirements.map((text,i)=>({id:`R${i+1}`,text}));
  const taskId='fixture-task',jobId='fixture-job',now=Date.parse(baseline.snapshot?baseline.assessedAt:cases['r4g1-a'].assessedAt),snapshot=baseline.snapshot??cases['r4g1-a'].snapshot;
  const plan=buildResearchExecutionPlan(baseline.subjects,[{capabilityId:'protocol.tvl.read',candidates:[{capabilityId:'protocol.tvl.read',provider:'defillama',implementationId:'defillama-protocol-tvl-v1'}]}]);
  const evidence=[{id:'E1',taskId,jobId,subjectKind:'protocol',subjectQuery:'Aave V3',network:'arbitrum',capabilityId:'protocol.tvl.read',implementationId:'defillama-protocol-tvl-v1',provider:'defillama',status:'verified',observedAt:snapshot.retrievedAt,fetchedAt:snapshot.fetchedAt,sourceUrl:snapshot.sourceUrl,summary:'Reconstructed recorded fixture',limitations:[],data:{snapshotFingerprint:snapshot.snapshotFingerprint,scopedProtocolTvl:{name:'Aave V3',slug:'aave-v3',network:'arbitrum',match:'exact',tvlUsd:snapshot.valueUsd},protocolResolution:{reason:'exact_match',exactCount:1,network:'arbitrum'},requestParameters:{endpoint:'https://api.llama.fi/protocols',subject:'Aave V3',network:'arbitrum'}}}];
  const includedIds=['E1'];
  const capability=assessCapabilityFirst({request,requirements,plan,evidence,includedIds,allowNarrowSynthesis:true,now});
  const input={taskId,jobId,request,requirements,plan:researchPlanDiagnostics(plan,requirements,evidence,[]),evidence,includedIds,calculations:[],supportingWorkerIds:[],specialistSteps:[],contextEligible:true,optionalExactTvl:capability.mode==='optional_web_exact_tvl',eligibleEvidenceIds:capability.eligibleEvidenceIds,replayedSynthesis:false,now};
  return {input,capability,run:(overrides={})=>deterministicTvlFastPath({...input,...overrides})};
}
