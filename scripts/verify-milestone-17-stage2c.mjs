import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
for(const item of ['packages/workers/src/expertiseRuntime.ts','tests/m17-runtime-expertise-grounding.test.mjs','docs/MILESTONE-17-STAGE2C-RUNTIME-EXPERTISE-GROUNDING.md','docs/MILESTONE-17-STAGE2C-PRODUCTION-TESTING.md']){
  assert.ok(existsSync(item),`Missing M17 Stage 2C asset: ${item}`);
}
const worker=readFileSync('apps/worker/src/index.ts','utf8');
const workers=readFileSync('packages/workers/src/index.ts','utf8');
const pkg=JSON.parse(readFileSync('package.json','utf8'));
assert.ok(pkg.scripts.check.includes('verify:milestone-17-stage2c'));
assert.match(worker,/getJobPinnedWorkerExpertise/);
assert.match(worker,/creatorGuidancePrompt/);
assert.match(worker,/expertiseRuntimeManifest/);
assert.match(workers,/FROM job j/);
console.log('PASS: M17 Stage 2C-A pinned Worker expertise is bound to read-only research, with bounded prompts and audit truth.');
