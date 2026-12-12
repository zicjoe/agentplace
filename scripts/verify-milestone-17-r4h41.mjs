import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const r=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','benchmarks/run.mjs'],{encoding:'utf8'});
assert.equal(r.status,0,r.stdout+r.stderr);const report=JSON.parse(r.stdout);assert.equal(report.correctnessGate,'passed');assert.equal(report.paidProviderRequests,0);assert.ok(['m17-r4h.4.1-v1','m17-r4h.4.2-v1'].includes(report.suiteRevision));assert.ok(report.total>=12);
const gate=report.results.find(x=>x.id==='structured-tvl-requirement-contract');assert.equal(gate.status,'passed');assert.equal(gate.metrics.eligibleCases,3);
const t=spawnSync(process.execPath,['--test','tests/m17-r4h41-requirement-contract.test.mjs'],{encoding:'utf8'});assert.equal(t.status,0,t.stdout+t.stderr);
assert.ok(readFileSync('apps/worker/src/deterministicResearchCommit.ts','utf8').includes("manager_plan_snapshot->>'deterministicFastPathPolicy'='m17-r4h.4.2-v1'"));
console.log(`PASS: M17-R4-H.4.1 ${report.passed}/${report.total} offline gates, shared typed TVL contract, three recorded wording variants and fail-closed evidence guards.`);
