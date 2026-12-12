import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const prelude=`import assert from 'node:assert/strict';import {specialistFixture} from './benchmarks/specialist-projection-fixture.mjs';const f=specialistFixture();const a=f.input;`;
function run(code){const r=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',prelude+code],{encoding:'utf8'});assert.equal(r.status,0,r.stderr||r.stdout);}
test('actual assignment engine yields a scoped packet with relevant conflicts, unavailable identity and alternate metrics retained',()=>run(`
assert.equal(f.assignment.mode,'distinct_requirements');assert.deepEqual(f.assignment.requirementIds,['R1']);
const p=f.project();assert.equal(p.diagnostics.mode,'assigned_scope_projection');assert.ok(p.diagnostics.suppliedEvidenceCharacters<a.sharedPacket.prompt.length);
const kept=a.evidence.filter(e=>e.subjectKind!=='protocol'||(e.subjectQuery==='Aave'&&e.network==='arbitrum'));
assert.equal(p.diagnostics.selectedRecords,kept.length);for(const e of kept)assert.ok(p.packet.diagnostics.includedEvidenceIds.includes(e.id),e.id);
assert.ok(p.packet.prompt.includes('E-conflict'));assert.match(p.packet.prompt,/Potential disagreement/);assert.match(p.packet.prompt,/unavailable/);assert.match(p.packet.prompt,/snapshotFingerprint/);assert.match(p.note,/not proof of absence/);
assert.equal(a.sharedPacket.diagnostics.collectedRecords,a.evidence.length);assert.equal(p.diagnostics.excludedRecords,a.evidence.length-kept.length);
`));
test('explicit scoped arrays work; broad, protected, overlap, old-plan and recovery cases keep original packet',()=>run(`
const explicit=[{...a.requirements[0],appliesTo:[{kind:'protocol',query:'Aave',network:'arbitrum'}]}];assert.equal(f.project({requirements:explicit}).diagnostics.mode,'assigned_scope_projection');
for(const overrides of [{enabled:false},{assignmentMode:'full_specialty_review'},{assignmentMode:'overlap_review'},{requirements:[{id:'R1',text:'Compare all markets and investigate APY.'}]},{requirements:[{id:'R1',text:'For Aave on Arbitrum, investigate base USDC supply APY and risks.'}]}]){const p=f.project(overrides);assert.equal(p.diagnostics.mode,'shared_full');assert.equal(p.packet,a.sharedPacket);assert.equal(p.note,'');}
`));
test('dependency closure retains out-of-scope evidence and missing dependencies force full context',()=>run(`
const steps=a.plan.steps.map(s=>({...s,dependsOn:[...s.dependsOn]}));const relevant=steps.find(s=>s.subject.query==='Aave'&&s.subject.network==='arbitrum');const dependency=steps.find(s=>s.subject.query==='Compound'&&s.subject.network==='base');relevant.dependsOn=[dependency.id];
const p=f.project({plan:{...a.plan,steps}});assert.equal(p.diagnostics.mode,'assigned_scope_projection');for(const id of dependency.evidenceIds)assert.ok(p.packet.diagnostics.includedEvidenceIds.includes(id));
relevant.dependsOn=['unknown'];assert.equal(f.project({plan:{...a.plan,steps}}).diagnostics.reason,'dependency_mapping_uncertain');
`));
test('incomplete scopes, missing mappings, foreign or duplicate evidence and planner gaps cannot authorize narrowing',()=>run(`
const cases=[{requirements:[{...a.requirements[0],appliesTo:[{kind:'protocol',query:'Aave',network:'arbitrum'},{kind:'protocol',query:'Aave',network:'base'}]}]},{plan:{...a.plan,omittedSubjects:1}},{plan:{...a.plan,nonLiveCapabilities:['lending.market.read']}},{evidence:[...a.evidence,{...a.evidence[0],id:'foreign',taskId:'foreign'}]},{evidence:[...a.evidence,a.evidence[0]]}];for(const c of cases)assert.equal(f.project(c).packet,a.sharedPacket);
`));
test('packet failure, loss of relevant records or fields, hidden omissions and non-saving projections fall back',()=>run(`
for(const buildPacket of [()=>{throw Error('fixture');},()=>({...a.sharedPacket,diagnostics:{...a.sharedPacket.diagnostics,includedEvidenceIds:[]}}),()=>({...a.sharedPacket,diagnostics:{...a.sharedPacket.diagnostics,omissionSummaryRemaining:1}}),()=>({...a.sharedPacket,prompt:'missing relevant fields'}),()=>a.sharedPacket])assert.equal(f.project({buildPacket}).packet,a.sharedPacket);
`));
test('changing a retained field while keeping all relevant IDs is rejected',()=>run(`
const real=f.project();const modified={...real.packet,prompt:real.packet.prompt.split('\\n').map(line=>line.startsWith('persisted_evidence_id="E1"')?line.replace(/ data=\\{.*\\} data_omitted_fields=/,' data={} data_omitted_fields='):line).join('\\n')};
assert.notEqual(modified.prompt,real.packet.prompt);assert.equal(f.project({buildPacket:()=>modified}).diagnostics.reason,'relevant_data_field_changed');
`));
test('runtime integration preserves lead evidence, pinning, read-only budgets and durable recovery boundaries',()=>{
const source=readFileSync('apps/worker/src/index.ts','utf8');for(const marker of ['value.specialistProjectionPolicy=SPECIALIST_PROJECTION_POLICY','task.attempts===1','collaborationProfile===\'selective_automatic\'','collaborationVersionId===workerAssignment.workerVersionId','researchEvidencePacket:projection.packet.diagnostics','specialistEvidenceProjection:projection.diagnostics','researchEvidencePacket:evidencePacket.diagnostics','requirements:scopedRequirements','creatorKnowledgePrompt(pinnedKnowledge)','remainingModelCalls(task.id))<=1'])assert.ok(source.includes(marker),marker);
});
