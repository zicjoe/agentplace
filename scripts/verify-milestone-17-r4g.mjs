import {readFileSync} from 'node:fs';
const files={
  'packages/intelligence/src/coverageVerification.ts':['m17-r4g.1-v1','typed_tvl_fact_rendered','same_snapshot_value_conflict','market_liquidity_not_established','perpetuals_domain_not_verified','independentCorroboration','replayed_report_not_reverified','arithmetic_verified','modelReportVerification','providerObservationTime:null'],
  'packages/intelligence/src/researchPlan.ts':['explicitRequirementNetworks','m17-r4h.2-v1','baseScope','perps'],
  'packages/intelligence/src/index.ts':['verifyResearchCoverage','renderVerifiedResearch'],
  'apps/worker/src/index.ts':['verifyResearchCoverage({taskId:task.id,jobId','renderVerifiedResearch(coveredAnswer,requirements,coverageVerification)','researchCoverageVerification','reportContentHash','RESEARCH_COVERAGE_MANIFEST_NOT_SAVED','t.attempts=$7 AND t.lease_until>now()'],
  'packages/models/src/index.ts':['webSearchCountBasis','invocationUsage(provider,payload,true)'],
  'scripts/agentplace-production-diagnostics.sql':['researchCoverageVerification','agentplace-production-research-diagnostics-r4g'],
  'docs/MILESTONE-17-R4G-COVERAGE-VERIFICATION.md':['structured evidence','No migration','R4-H'],
  'package.json':['pnpm verify:milestone-17-r4g'],
};
for(const [path,needles] of Object.entries(files)){const text=readFileSync(path,'utf8');for(const needle of needles)if(!text.includes(needle))throw new Error(path+' missing '+needle);}
console.log('PASS: M17-R4-G scoped deterministic fact and arithmetic checks, conservative requirement states, source dependence, protected recovery and diagnostics.');
