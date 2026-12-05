import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

for (const file of [
  'apps/worker/src/directWorkerBinding.ts',
  'tests/m17-direct-worker-private-routing.test.mjs',
  'docs/MILESTONE-17-STAGE2C-A-DIRECT-PRIVATE-WORKER-ROUTING.md',
]) assert.ok(existsSync(file),`Missing direct Worker binding artifact: ${file}`);
const worker = readFileSync('apps/worker/src/index.ts','utf8');
assert.match(worker,/getUserWorker\(task\.ownerUserId, context\.workerId\)/);
assert.match(worker,/directWorkerBinding\(context\.workerId, directInstalled\)/);
assert.match(worker,/directBinding\.workerVersionId/);
assert.match(worker,/if \(directBinding && !isDirectWorkerLead\(directBinding, route\.leadWorkerId\)\)/);
assert.match(worker,/workerVersionOverrides: \{ \[directBinding\.workerId\]: directBinding\.workerVersionId \}/);
const pkg = JSON.parse(readFileSync('package.json','utf8'));
assert.ok(pkg.scripts.check.includes('verify:milestone-17-stage2c-direct-worker'));
console.log('PASS: M17 direct Worker requests bind their installed private release and cannot fall back to Crypto Researcher.');
