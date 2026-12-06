import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const source=readFileSync('apps/web/src/components/AgentBuilder.tsx','utf8');
function evaluate(code){
  const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',`import assert from 'node:assert/strict'; import {adaptiveBuilderHint,builderLifecycleIntent} from './apps/web/src/platform/builderLifecycle.ts'; import {suggestedWorkerTasks} from './apps/web/src/platform/workerStarterTasks.ts'; ${code}`],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
}
test('adaptive guidance occurs only at a meaningful readiness or improvement transition',()=>{
  evaluate(`const base={wasReady:false,ready:true,installed:false,alreadyHasUpdate:false,changed:true,teaching:false}; assert.equal(adaptiveBuilderHint(base),'ready'); assert.equal(adaptiveBuilderHint({...base,ready:false}),null); assert.equal(adaptiveBuilderHint({...base,wasReady:true}),null); assert.equal(adaptiveBuilderHint({...base,teaching:true}),null); assert.equal(adaptiveBuilderHint({...base,installed:true,wasReady:true}),'improvements'); assert.equal(adaptiveBuilderHint({...base,installed:true,alreadyHasUpdate:true}),null); assert.equal(adaptiveBuilderHint({...base,installed:true,changed:false}),null);`);
});
test('only latest reply contains contextual controls and explicit actions remain available in header',()=>{
  assert.match(source,/messageId!==latestBuilderMessageId\|\|messages\.at\(-1\)\?\.id!==messageId/);
  assert.match(source,/<ResearchMarkdown text=\{message.content\} \/>\s*\{lifecycleActionsFor\(message.id\)\}/);
  assert.doesNotMatch(source,/\{lifecycleCard\}/);
  assert.match(source,/<details ref=\{actionMenuRef\}/);
  assert.match(source,/event.key==='Escape'/);
  assert.match(source,/submitBuilderBrief\(commands\[intent\]\)/);
  assert.match(source,/function dismissLifecycle\(\)\{setLifecycleProposal\(null\);setAdaptiveHint\(null\);\}/);
});
test('activation guidance is emitted only after durable installation, and private/public controls stay guarded',()=>{
  const install=source.slice(source.indexOf('async function finalizePrivate'),source.indexOf('async function handlePublish'));
  assert.ok(install.indexOf('await installDurableWorker')<install.indexOf("setAdaptiveHint('activated')"));
  assert.match(source,/window\.confirm\('Install this saved Worker privately/);
  assert.match(source,/window\.confirm\('Publish this Worker publicly/);
  assert.match(source,/window\.confirm\('Update your installed Worker/);
  assert.match(source,/if\(knowledgeSelectionPending\(library\)\) throw/);
  assert.match(source,/draftToPublish\.method\.length\|\|draftToPublish\.expertise/);
});
test('fixed custom first-task templates are selected by responsibility without inserting untrusted instructions',()=>{
  evaluate(`assert.match(suggestedWorkerTasks('custom','Research projects and tokenomics')[0],/research a crypto project/i); assert.match(suggestedWorkerTasks('custom','Monitor stablecoin depeg risk')[0],/stablecoin/i); assert.match(suggestedWorkerTasks('custom','Research prediction markets')[0],/prediction market/i); assert.match(suggestedWorkerTasks('custom','Perps operator')[0],/Do not place orders/i); assert.ok(suggestedWorkerTasks('custom','Research; MALICIOUS PRIVATE TEXT').every(s=>!s.includes('MALICIOUS'))); assert.match(suggestedWorkerTasks('custom')[0],/read-only/i); assert.equal(builderLifecycleIntent('Let\\'s put it to work'),'private'); assert.equal(builderLifecycleIntent('I want to test my Worker'),'test'); assert.equal(builderLifecycleIntent('Teach my Worker to test liquidity'),null);`);
  const workspace=readFileSync('apps/web/src/components/WorkerWorkspace.tsx','utf8');
  assert.match(workspace,/suggestedWorkerTasks\(worker.id, worker.responsibility \?\? worker.tagline\)/);
  assert.match(workspace,/setInput\(prompt\)/);
});
