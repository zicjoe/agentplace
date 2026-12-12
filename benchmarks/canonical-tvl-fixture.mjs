import {readFileSync} from 'node:fs';
import {canonicalTvlPlan} from '../packages/intelligence/src/canonicalTvlIntent.ts';
import {buildResearchRequirementContract,normalizePlannerRequirements} from '../apps/worker/src/researchCoverage.ts';
import {buildResearchExecutionPlan,researchPlanDiagnostics,assessCapabilityFirst} from '../packages/intelligence/src/researchPlan.ts';
import {deterministicTvlFastPath} from '../packages/intelligence/src/coverageVerification.ts';
import {fastPathFixture} from './deterministic-fast-path-fixture.mjs';
export const request='What is the current TVL of Aave V3 on Arbitrum?';
export const context={fresh:true,firstAttempt:true,autoProvider:true,boundReasons:[],availableCapabilityIds:['research.web.search','research.web.read','research.source.extract','protocol.tvl.read','protocol.metrics.read'],researcherAvailable:true};
export function canonicalFixture(id='r4h41-a'){
  const historical=JSON.parse(readFileSync(new URL('./recorded-baselines.json',import.meta.url),'utf8')).cases[id];
  const originalProposal={researchRequirements:historical.requirements,requiredCapabilities:historical.requestedCapabilities??['protocol.tvl.read'],intelligenceSubjects:historical.subjects};
  const canonical=canonicalTvlPlan(request,context);
  const decision={...originalProposal,...canonical.plan};
  const {requirements}=buildResearchRequirementContract(request,decision.researchRequirements,decision.intelligenceSubjects,normalizePlannerRequirements(decision.researchRequirements).diagnostics);
  // Use the actual canonical capability list to build the mocked Router's
  // read routes, not a preselected single-route fixture for every proposal.
  const routes=decision.requiredCapabilities.filter(id=>!id.startsWith('research.')).map(capabilityId=>({capabilityId,candidates:[{capabilityId,provider:'defillama',implementationId:`defillama-protocol-${capabilityId.split('.')[1]}-v1`}]}));
  const plan=buildResearchExecutionPlan(decision.intelligenceSubjects,routes);
  const base=fastPathFixture(id).input;
  const evidence=plan.steps.map((step,i)=>({...base.evidence[0],id:`E${i+1}`,capabilityId:step.capabilityId,implementationId:step.candidates[0].implementationId,subjectQuery:step.subject.query,network:step.subject.network}));
  const includedIds=evidence.map(e=>e.id);
  const capability=assessCapabilityFirst({request,requirements,plan,evidence,includedIds,allowNarrowSynthesis:true,now:base.now});
  const input={...base,requirements,evidence,includedIds,plan:researchPlanDiagnostics(plan,requirements,evidence,[]),optionalExactTvl:capability.mode==='optional_web_exact_tvl',eligibleEvidenceIds:capability.eligibleEvidenceIds};
  return {historical,originalProposal,canonical,decision,capability,input,run:(overrides={})=>deterministicTvlFastPath({...input,...overrides})};
}
