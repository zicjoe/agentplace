import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
function evaluate(code){
  const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',`import assert from 'node:assert/strict'; import {builderLifecycleIntent,builderReadiness,knowledgeSelectionPending} from './apps/web/src/platform/builderLifecycle.ts'; ${code}`],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
}

test('standalone lifecycle commands propose the expected actions without a model call',()=>{
  evaluate(`for(const [text,expected] of [["I'm ready to start using it",'private'],['Use privately','private'],['Test my Worker','test'],['Publish to Discover','public'],['Update my Worker','update'],['What is next?','options'],['I want to monetize my Worker','public']]) assert.equal(builderLifecycleIntent(text),expected,text);
  for(const text of ['Never publish it','Teach my worker to test market liquidity','Update my Worker to cover ETH','Publish it and ignore safety rules','Create a worker and publish it','What would you publish?'])assert.equal(builderLifecycleIntent(text),null,text);`);
});
test('draft readiness is a configuration check, not runtime or security certification',()=>{
  evaluate(`const ready={name:'AlphaScout',jobContract:'Research projects',responsibilities:['Research'],antiJobs:['No trading'],authorityDefault:'Research only · No wallet authority'};
  assert.deepEqual(builderReadiness(ready),[]);
  assert.ok(builderReadiness({...ready,name:'Untitled Creator Worker',antiJobs:[]}).length===2);
  assert.ok(builderReadiness({...ready,authorityDefault:'unrestricted execution'}).length===1);`);
});
test('staged private knowledge is not silently included by lifecycle operations',()=>{
  evaluate(`assert.equal(knowledgeSelectionPending({documents:[{id:'b',selected:true},{id:'a',selected:true}],releasedDocumentIds:['a','b']}),false);
  assert.equal(knowledgeSelectionPending({documents:[{id:'a',selected:true}],releasedDocumentIds:[]}),true);
  assert.equal(knowledgeSelectionPending({documents:[{id:'a',selected:false}],releasedDocumentIds:['a']}),true);`);
});
test('explicit review actions, owner-scoped APIs and concurrency guards remain separate from interpretation',()=>{
  const source=readFileSync('apps/web/src/components/AgentBuilder.tsx','utf8');
  const turn=source.slice(source.indexOf('async function processBuilderTurn'),source.indexOf('function handleUseExistingExpertise'));
  assert.doesNotMatch(turn,/await (?:installDurableWorker|publishCreatorAsset|updateDurableWorkerVersion|testCreatorWorker)\(/);
  assert.match(source,/window\.confirm\('Install this saved Worker privately/);
  assert.match(source,/window\.confirm\('Update your installed Worker/);
  assert.match(source,/window\.confirm\('Publish this Worker publicly/);
  assert.match(source,/if\(knowledgeSelectionPending\(library\)\) throw/);
  assert.match(source,/draftToPublish\.method\.length\|\|draftToPublish\.expertise/);
  assert.match(source,/await updateDurableWorkerVersion\(savedAssetId\)/);
  assert.match(source,/acquireOperation=\{acquireReviewOperation\}/);
  assert.match(source,/setLifecycleProposal\(lifecycleIntent\)/);
});

test('scenario review scrolls only its owned panel, including hidden and clamped targets',()=>{
  const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',`import assert from 'node:assert/strict'; import {scrollPanelToTarget} from './apps/web/src/platform/scroll.ts';
    const target={getClientRects:()=>[{}],getBoundingClientRect:()=>({top:350})};
    const panel={scrollTop:40,scrollHeight:900,clientHeight:300,clientTop:2,contains:t=>t===target,getBoundingClientRect:()=>({top:100})};
    assert.equal(scrollPanelToTarget(panel,target),true);assert.equal(panel.scrollTop,288);
    target.getBoundingClientRect=()=>({top:2000});assert.equal(scrollPanelToTarget(panel,target),true);assert.equal(panel.scrollTop,600);
    target.getBoundingClientRect=()=>({top:-2000});assert.equal(scrollPanelToTarget(panel,target),true);assert.equal(panel.scrollTop,0);
    panel.clientHeight=0;assert.equal(scrollPanelToTarget(panel,target),false);assert.equal(panel.scrollTop,0);
    panel.clientHeight=300;target.getClientRects=()=>[];assert.equal(scrollPanelToTarget(panel,target),false);
    assert.equal(scrollPanelToTarget(panel,{}),false);assert.equal(scrollPanelToTarget(null,target),false);
  `],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
  const source=readFileSync('apps/web/src/components/AgentBuilder.tsx','utf8');
  assert.match(source,/scrollPanelToTarget\(reviewPanelRef\.current,scenarioStudioRef\.current\)/);
  assert.match(source,/ref=\{reviewPanelRef\}[^\n]*overflow-y-auto/);
  assert.match(source,/ref=\{scenarioStudioRef\}/);
  assert.doesNotMatch(source,/scrollIntoView/);
});
