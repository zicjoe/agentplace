import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const t=spawnSync(process.execPath,['--test','tests/m17-r5b-asset-identity.test.mjs','tests/m17-r5a-protocol-identity.test.mjs'],{encoding:'utf8'});assert.equal(t.status,0,t.stdout+t.stderr);
const r=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','benchmarks/run.mjs'],{encoding:'utf8'});assert.equal(r.status,0,r.stdout+r.stderr);const report=JSON.parse(r.stdout);assert.equal(report.correctnessGate,'passed');assert.equal(report.paidProviderRequests,0);assert.ok(report.total>=13);
console.log(`PASS: M17-R5-B reference asset registry, exact contract binding, mocked metadata and collection checks, R5-A regression and ${report.passed}/${report.total} existing offline gates.`);
