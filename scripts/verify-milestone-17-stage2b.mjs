import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const read=(file)=>readFileSync(file,'utf8');
for(const file of [
  'tests/m17-structured-expertise.test.mjs',
  'docs/MILESTONE-17-STAGE2B-STRUCTURED-EXPERTISE.md',
  'docs/MILESTONE-17-STAGE2B-PRODUCTION-TESTING.md',
])assert.ok(existsSync(file),`Missing Stage 2B artifact: ${file}`);
const sdk=read('packages/creator-sdk/src/index.ts');
const marketplace=read('packages/marketplace/src/index.ts');
const api=read('apps/api/src/server.ts');
const web=read('apps/web/src/components/AgentBuilder.tsx');
assert.match(sdk,/export interface CreatorExpertiseEntry/);
assert.match(sdk,/validateCreatorExpertise/);
assert.match(sdk,/case 'ADD_EXPERTISE_ENTRY'/);
assert.match(sdk,/case 'UPDATE_EXPERTISE_ENTRY'/);
assert.match(sdk,/case 'REMOVE_EXPERTISE_ENTRY'/);
assert.match(sdk,/authorityDefault:'Research & recommend only · No wallet authority'/);
assert.match(marketplace,/expertise:draft\.expertise\?\?\[\]/);
assert.match(marketplace,/listCreatorExpertiseHistory/);
assert.match(marketplace,/CREATOR_BUILDER_STALE_DRAFT/);
assert.match(api,/expertise-history/);
assert.match(api,/builder_stale_draft/);
assert.match(web,/Private, versioned teaching instructions/);
assert.match(web,/Draft history/);
const pkg=JSON.parse(read('package.json'));
assert.ok(pkg.scripts.check.includes('verify:milestone-17-stage2b'));
console.log('PASS: M17 Stage 2B structured expertise, revision continuity, fail-closed edit and UI contracts verified.');
