import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const r=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','benchmarks/run.mjs'],{encoding:'utf8'});
assert.equal(r.status,0,r.stdout+r.stderr);const report=JSON.parse(r.stdout);assert.equal(report.correctnessGate,'passed');assert.equal(report.paidProviderRequests,0);assert.equal(report.suiteRevision,'m17-r4h.4.2-v1');assert.ok(report.total>=13);
const gate=report.results.find(x=>x.id==='canonical-tvl-intent-planning');assert.equal(gate.status,'passed');assert.equal(gate.metrics.recordedProposals,4);assert.equal(gate.metrics.canonicalPlanCount,1);
const t=spawnSync(process.execPath,['--test','tests/m17-r4h42-canonical-tvl.test.mjs'],{encoding:'utf8'});assert.equal(t.status,0,t.stdout+t.stderr);
console.log(`PASS: M17-R4-H.4.2 ${report.passed}/${report.total} offline gates, canonical TVL planning across four recorded proposals and fail-closed eligibility.`);
