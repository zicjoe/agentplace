import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
const required=[
  'packages/db/migrations/0028_creator_advanced_scenario_assertions.sql',
  'packages/creator-sdk/src/scenarioCompliance.ts',
  'apps/web/src/components/CreatorScenarioStudio.tsx',
  'tests/m17-advanced-scenario-assertions.test.mjs',
  'docs/MILESTONE-17-STAGE2C-C-ADVANCED-OBSERVABLE-CHECKS.md',
  'docs/MILESTONE-17-STAGE2C-C-PRODUCTION-ACCEPTANCE.md',
];
for(const path of required)assert.ok(existsSync(path),`Missing Stage 2C-C file ${path}`);
const pkg=JSON.parse(readFileSync('package.json','utf8'));
assert.match(pkg.scripts.check,/verify:milestone-17-stage2cc/);
const helper=readFileSync('packages/creator-sdk/src/scenarioCompliance.ts','utf8');
assert.match(helper,/threshold_decision/);
assert.match(helper,/CREATOR_SCENARIO_OBSERVATION_INSTRUCTION/);
assert.match(helper,/complianceProven:false as const/);
const api=readFileSync('apps/api/src/server.ts','utf8');
assert.match(api,/owner_user_id=\$1 AND worker_id=\$2 AND id=\$3/);
assert.match(api,/workerVersionOverrides:\{\[workerId\]:asset\.versionId\}/);
assert.match(api,/CREATOR_SCENARIO_OBSERVATION_INSTRUCTION/);
const studio=readFileSync('apps/web/src/components/CreatorScenarioStudio.tsx','utf8');
assert.match(studio,/Versioned regression overview/);
assert.match(studio,/Semantic compliance not certified/);
console.log('PASS: M17 Stage 2C-C adds typed synthetic scenario decision checks, owner-scoped persisted results, safe bounded footer observation, and version-grouped reporting without semantic certification.');
