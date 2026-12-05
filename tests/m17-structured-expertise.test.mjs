import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const read = (file) => readFileSync(file, 'utf8');
function run(source) {
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', '--input-type=module', '-e', source], {encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
}

test('Stage 2B typed expertise stores rules, exceptions, examples and evidence while keeping old restrictions', () => {
  run(`
    import assert from 'node:assert/strict';
    import {applyCreatorBuilderOperations,validateCreatorWorkerDraft,creatorExpertiseMethodLine} from './packages/creator-sdk/src/index.ts';
    const draft={name:'AEGIS',tagline:'Assess risk',responsibility:'Observe portfolio',category:'Creator',mission:'Observe portfolio',responsibilities:['Study risk'],antiJobs:['No transactions'],expectedOutputs:['Findings'],successConditions:[],method:['Only cite available evidence.'],capabilityRequirements:[],networks:['Ethereum'],authorityDefault:'Research & recommend only · No wallet authority'};
    const op=(type,value='',expertiseKind='rule',entryId='',target='')=>({type,value,values:[],target,workerId:'',workerName:'',roleBased:false,required:false,expertiseKind,entryId});
    let result=applyCreatorBuilderOperations({draft,operations:[
      op('ADD_EXPERTISE_ENTRY','Liquidation below 3% is a critical signal.','rule'),
      op('ADD_EXPERTISE_ENTRY','An illiquid one-pool print is not independently verified.','exception'),
      op('ADD_EXPERTISE_ENTRY','A simulated 2.5% distance triggers a hypothetical alert.','example'),
      op('ADD_EXPERTISE_ENTRY','Require source timestamps and relevant position ID.','evidence'),
    ],allowedReadCapabilities:[],allowedWorkers:[]});
    assert.equal(result.rejectedOperations.length,0);
    assert.equal(result.draft.expertise.length,5);
    assert.deepEqual(result.draft.expertise.map(e=>e.kind),['rule','rule','exception','example','evidence']);
    assert.equal(result.draft.antiJobs[0],'No transactions');
    assert.equal(result.draft.authorityDefault,'Research & recommend only · No wallet authority');
    assert.ok(result.draft.method.includes('[Exception] An illiquid one-pool print is not independently verified.'));
    assert.doesNotThrow(()=>validateCreatorWorkerDraft(result.draft));
    const except=result.draft.expertise.find(e=>e.kind==='exception');
    const update=applyCreatorBuilderOperations({draft:result.draft,operations:[op('UPDATE_EXPERTISE_ENTRY','One illiquid price alone must not count as a market-wide depeg.','exception',except.id)],allowedReadCapabilities:[],allowedWorkers:[]});
    assert.equal(update.rejectedOperations.length,0);
    assert.equal(update.draft.expertise.find(e=>e.id===except.id).revision,2);
    assert.equal(update.draft.expertise.find(e=>e.id===except.id).text,'One illiquid price alone must not count as a market-wide depeg.');
    assert.ok(!update.draft.method.includes(creatorExpertiseMethodLine(except)));
    assert.doesNotThrow(()=>validateCreatorWorkerDraft(update.draft));
    result=update;
    const remove=applyCreatorBuilderOperations({draft:result.draft,operations:[op('REMOVE_EXPERTISE_ENTRY','','rule','', 'nonexistent')],allowedReadCapabilities:[],allowedWorkers:[]});
    assert.equal(remove.rejectedOperations.length,1);
    assert.deepEqual(remove.draft.method,result.draft.method);
  `);
});

test('Stage 2B additive template method cannot silently erase expertise',()=>{
  run(`
    import assert from 'node:assert/strict';
    import {applyCreatorBuilderOperations} from './packages/creator-sdk/src/index.ts';
    const draft={name:'PegWatch',tagline:'Monitor',responsibility:'Monitor',category:'Creator',mission:'Monitor',responsibilities:[],antiJobs:['Never trade'],expectedOutputs:[],successConditions:[],method:['Keep user scoring method.'],capabilityRequirements:[],networks:[],authorityDefault:'Research & recommend only · No wallet authority'};
    const op={type:'SET_METHOD_RULES',value:'',values:['Add citations.'],target:'',workerId:'',workerName:'',roleBased:false,required:false};
    const result=applyCreatorBuilderOperations({draft,operations:[op],allowedReadCapabilities:[],allowedWorkers:[]});
    assert.deepEqual(result.draft.method,['Keep user scoring method.','Add citations.']);
    assert.deepEqual(result.draft.antiJobs,['Never trade']);
    assert.equal(result.draft.expertise.length,2);
  `);
});

test('Stage 2B entry capacity and malformed records fail closed, not truncate',()=>{
  run(`
    import assert from 'node:assert/strict';
    import {applyCreatorBuilderOperations,validateCreatorWorkerDraft} from './packages/creator-sdk/src/index.ts';
    const draft={name:'Long Worker',tagline:'Long',responsibility:'Long',category:'Creator',mission:'Long',responsibilities:[],antiJobs:['Never trade'],expectedOutputs:[],successConditions:[],method:Array.from({length:64},(_,i)=>'Rule '+i),capabilityRequirements:[],networks:[],authorityDefault:'Research & recommend only · No wallet authority'};
    const op=(value)=>({type:'ADD_EXPERTISE_ENTRY',value,values:[],target:'',workerId:'',workerName:'',roleBased:false,required:false,expertiseKind:'example',entryId:''});
    const result=applyCreatorBuilderOperations({draft,operations:[op('Extra example')],allowedReadCapabilities:[],allowedWorkers:[]});
    assert.equal(result.rejectedOperations.length,1);
    assert.equal(result.draft.method.length,64);
    assert.equal(result.draft.expertise,undefined);
    assert.deepEqual(result.draft.antiJobs,['Never trade']);
    const invalid={...draft,expertise:[{id:'invalid',kind:'rule',text:'Rule 0',source:'conversation',revision:1}]};
    assert.throws(()=>validateCreatorWorkerDraft(invalid),/INVALID_CREATOR_EXPERTISE/);
    const huge=applyCreatorBuilderOperations({draft:{...draft,method:[]},operations:[op('x'.repeat(1001))],allowedReadCapabilities:[],allowedWorkers:[]});
    assert.equal(huge.rejectedOperations.length,1);
    assert.equal(huge.draft.method.length,0);
    const oversizedSet=applyCreatorBuilderOperations({draft:{...draft,method:['Keep existing rule']},operations:[{type:'SET_METHOD_RULES',value:'',values:['x'.repeat(1001)],target:'',workerId:'',workerName:'',roleBased:false,required:false}],allowedReadCapabilities:[],allowedWorkers:[]});
    assert.equal(oversizedSet.rejectedOperations.length,1);
    assert.deepEqual(oversizedSet.draft.method,['Keep existing rule']);
    const excessiveSet=applyCreatorBuilderOperations({draft:{...draft,method:['Keep existing rule']},operations:[{type:'SET_METHOD_RULES',value:'',values:Array.from({length:65},(_,i)=>'New rule '+i),target:'',workerId:'',workerName:'',roleBased:false,required:false}],allowedReadCapabilities:[],allowedWorkers:[]});
    assert.equal(excessiveSet.rejectedOperations.length,1);
    assert.deepEqual(excessiveSet.draft.method,['Keep existing rule']);
  `);
});

test('Stage 2B persists typed entries via the same versioned draft and released Worker instructions',()=>{
  const marketplace=read('packages/marketplace/src/index.ts');
  const api=read('apps/api/src/server.ts');
  const creatorApi=read('apps/web/src/platform/creatorApi.ts');
  const builder=read('apps/web/src/components/AgentBuilder.tsx');
  assert.match(marketplace,/expertise:draft.expertise\?\?\[\]/);
  assert.match(marketplace,/creator_builder_revision/);
  assert.match(marketplace,/listCreatorExpertiseHistory/);
  assert.match(marketplace,/s\.owner_user_id=\$1 AND s\.worker_definition_id=\$2 AND d\.creator_user_id=\$1/);
  assert.match(api,/expertise-history\$/);
  assert.match(api,/ADD_EXPERTISE_ENTRY/);
  assert.match(api,/activeRevisionNo:recorded\.activeRevisionNo/);
  assert.match(creatorApi,/expertise:draft\.expertise/);
  assert.match(creatorApi,/fetchCreatorExpertiseHistory/);
  assert.match(builder,/Draft history/);
  assert.match(builder,/not deterministic financial controls/);
});

test('Stage 2B guards stale drafts during interpretation and autosave',()=>{
  const marketplace=read('packages/marketplace/src/index.ts');
  const api=read('apps/api/src/server.ts');
  const builder=read('apps/web/src/components/AgentBuilder.tsx');
  assert.match(marketplace,/currentSession\.rows\[0\]\?\.active_revision_no!==input\.expectedRevisionNo/);
  assert.match(marketplace,/stableJson\(currentSnapshot\.rows\[0\]\.draft_snapshot\)!==stableJson\(beforeDraft\)/);
  assert.match(api,/error:'builder_stale_draft'/);
  assert.match(api,/409/);
  assert.match(builder,/activeRevisionNoRef\.current/);
  assert.match(builder,/expectedRevisionNo/);
});
