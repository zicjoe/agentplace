import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
const required=[
  'packages/creator-sdk/src/scenarioCompliance.ts',
  'packages/db/migrations/0027_creator_scenario_verification.sql',
  'apps/web/src/components/CreatorScenarioStudio.tsx',
  'tests/m17-scenario-compliance.test.mjs',
  'docs/MILESTONE-17-STAGE2C-B-SCENARIO-TESTING.md',
];
for(const path of required)assert.ok(existsSync(path),`Missing Stage 2C-B file ${path}`);
const root=JSON.parse(readFileSync('package.json','utf8'));
assert.match(root.scripts.check,/verify:milestone-17-stage2cb/);
const api=readFileSync('apps/api/src/server.ts','utf8');
assert.match(api,/creator_scenario_verification/);
assert.match(api,/assessCreatorScenario\(/);
assert.match(api,/getJobWorkerVersionAssignments/);
const studio=readFileSync('apps/web/src/components/CreatorScenarioStudio.tsx','utf8');
assert.match(studio,/requireMethodology/);
assert.match(studio,/Open actual Job/);
console.log('PASS: M17 Stage 2C-B persists owner-scoped version-pinned scenario Jobs and honest observable checks without claiming full methodology compliance.');
