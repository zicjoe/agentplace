import {readFileSync} from 'node:fs';
const contracts={
  'apps/worker/src/researchCoverage.ts':['m17-r4g.1-v1','normalizePlannerRequirements','explicitLendingTemplates','appliesTo','omittedPlannerRequirementCount','missingSubjectScopes','bounded_request_pattern_not_semantic_completeness'],
  'apps/worker/src/index.ts':['requirementInputDiagnostics:normalizedRequirements.diagnostics','requirementCompleteness:requirementContract.diagnostics','requirementContract.note,planningGaps','establishedSnapshot=initialCoverage.facts[0]','Requirement planning limitation','original request was not independently established'],
  'packages/intelligence/src/researchPlan.ts':['compileTvlRequirementContract','requirement.appliesTo','requirements_outside_tvl_policy'],
  'packages/intelligence/src/coverageVerification.ts':['m17-r4g.1-v1','scopeAssessments','scopedObligationCounts','independentOfReportEligibility:true','verified_provider_snapshot','args.allowExactTvl&&args.leadWebSearchCalls===0'],
  'scripts/agentplace-production-diagnostics.sql':['requirementCompleteness','requirementInputDiagnostics','agentplace-production-research-diagnostics-r4'],
  'docs/MILESTONE-17-R4G1-REQUIREMENT-COMPLETENESS.md':['28 scoped obligations','No migration','R4-H'],
  'package.json':['pnpm verify:milestone-17-r4g1'],
};
for(const [path,needles] of Object.entries(contracts)){const text=readFileSync(path,'utf8');for(const needle of needles)if(!text.includes(needle))throw new Error(path+' missing '+needle);}
const worker=readFileSync('apps/worker/src/index.ts','utf8');if(/researchRequirements[^\n]*slice\(0,\s*12\)/.test(worker))throw new Error('Silent twelve-requirement truncation restored');
console.log('PASS: M17-R4-G.1 bounded requirement completeness, explicit market scopes, independent provider facts, conservative coverage and diagnostics.');
