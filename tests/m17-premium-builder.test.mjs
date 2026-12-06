import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const read = (path) => readFileSync(path, 'utf8');
function evaluate(code) {
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', '--input-type=module', '-e', code], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

test('Creator draft deep links survive refresh and are not confused with a new Worker', () => {
  evaluate(`import assert from 'node:assert/strict';
    import {routeSelectionFromPath,pathForState} from './apps/web/src/platform/routing.ts';
    const route=routeSelectionFromPath('/create/worker/cw_123');
    assert.equal(route.activeCreatorSurface,'agent-builder');
    assert.equal(route.activeCreationId,'cw_123');
    assert.equal(pathForState(route),'/create/worker/cw_123');
    assert.equal(routeSelectionFromPath('/create/worker').activeCreationId,null);
  `);
  const builder = read('apps/web/src/components/AgentBuilder.tsx');
  assert.match(builder, /dispatch\(\{ type: 'SET_ACTIVE_CREATION', id: asset\.id \}\)/);
  assert.match(builder, /justCreatedIdRef\.current === assetId/);
  assert.match(builder, /\[state\.activeCreationId, initialAsset\?\.id, state\.user\?\.id\]/);
  assert.match(builder, /if \(!asset\?\.workerDraft\) \{[\s\S]*setSessionReady\(false\)/);
});

test('first Worker route promotion preserves its mounted Builder; other navigation resets it', () => {
  evaluate(`import assert from 'node:assert/strict';
    import {routeSelectionFromPath,pathForState,mainContentKey,advanceBuilderRouteIdentity} from './apps/web/src/platform/routing.ts';
    const fresh=routeSelectionFromPath('/create/worker');
    const saved=routeSelectionFromPath('/create/worker/cw_new');
    assert.equal(pathForState(saved),'/create/worker/cw_new');
    assert.equal(mainContentKey(fresh),mainContentKey(saved));
    assert.notEqual(mainContentKey(routeSelectionFromPath('/conversations/a')),mainContentKey(routeSelectionFromPath('/conversations/b')));
    assert.notEqual(mainContentKey(routeSelectionFromPath('/create/workflow')),mainContentKey(routeSelectionFromPath('/create/workflow/wf_1')));
    const initial={workerId:null,promotionId:null,generation:0};
    const marked={...initial,promotionId:'cw_new'};
    const adopted=advanceBuilderRouteIdentity(marked,'cw_new');
    assert.deepEqual(adopted,{workerId:'cw_new',promotionId:null,generation:0});
    assert.equal(advanceBuilderRouteIdentity(adopted,'cw_new'),adopted);
    const another=advanceBuilderRouteIdentity(adopted,'cw_other');
    assert.equal(another.generation,1);
    const restarted=advanceBuilderRouteIdentity(adopted,null);
    assert.equal(restarted.generation,1);
    assert.equal(advanceBuilderRouteIdentity(initial,'cw_other').generation,1);
    assert.equal(advanceBuilderRouteIdentity(marked,'cw_other').generation,1);
    assert.equal(advanceBuilderRouteIdentity({...restarted,promotionId:'cw_second'},'cw_second').generation,1);
  `);
  const shell=read('apps/web/src/components/Shell.tsx');
  const builder=read('apps/web/src/components/AgentBuilder.tsx');
  assert.equal((shell.match(/MainContent key=\{mainContentKey\(state\)\}/g)??[]).length,2);
  assert.match(shell,/return <AgentBuilderRouteHost \/>/);
  assert.match(shell,/AgentBuilder key=\{nextIdentity.generation\} onDraftCreated=/);
  assert.match(builder,/justCreatedIdRef.current = asset.id;[\s\S]*onDraftCreated\(asset.id\);[\s\S]*dispatch\(\{ type: 'SET_ACTIVE_CREATION', id: asset.id \}\)/);
});

test('Builder reports validated draft changes rather than solely trusting the model description', () => {
  evaluate(`import assert from 'node:assert/strict';
    import {builderDraftChangeSections} from './apps/web/src/platform/builderConversation.ts';
    const before={name:'Untitled Creator Worker',jobContract:'Research',responsibilities:[],antiJobs:['Do not trade'],method:[],networks:['Ethereum'],capabilities:[]};
    const after={...before,name:'PegWatch',method:['Cite sources'],networks:['Ethereum','Arbitrum']};
    assert.deepEqual(builderDraftChangeSections(before,after),['Name','Method / Expertise','Networks']);
    assert.deepEqual(builderDraftChangeSections(after,after),[]);
    assert.deepEqual(builderDraftChangeSections(after,{...after,antiJobs:[]}),['Safety restrictions']);
  `);
  assert.match(read('apps/web/src/components/AgentBuilder.tsx'), /Validated draft changes:/);
});

test('Premium Builder shows a real pending status and keeps actions separate from chat replies', () => {
  const builder = read('apps/web/src/components/AgentBuilder.tsx');
  assert.match(builder, /Agent Builder is working…/);
  assert.match(builder, /role="status" aria-live="polite" aria-atomic="true" aria-label="Agent Builder is working"/);
  const actionReplies=builder.slice(builder.indexOf('function actionButtonsFor('), builder.indexOf('function openReleaseReview('));
  assert.doesNotMatch(actionReplies, /Use privately|Test Worker|Publish publicly|handleLooksRight|handleUsePrivately/);
  assert.match(builder, /function confirmPrivateInstall\(/);
  assert.match(builder, /window\.confirm\('Install this saved Worker privately/);
  assert.match(builder, /function confirmPublicPublish\(/);
  assert.match(builder, /setShowReleasePanel\(true\)/);
  assert.match(builder, /Test Worker|Run sandbox test/);
  assert.match(builder, /explicitActionOnly/);
});

test('My creations uses durable session draft names without renaming released Worker versions', () => {
  const marketplace = read('packages/marketplace/src/index.ts');
  const creator = read('apps/web/src/components/CreatorHome.tsx');
  assert.match(marketplace, /s\.draft_snapshot->>'name' AS builder_draft_name/);
  assert.match(marketplace, /s\.owner_user_id=d\.creator_user_id/);
  assert.match(marketplace, /row\.publication_status==='draft'/);
  assert.match(creator, /asset\.draftDisplayName/);
  assert.match(creator, /In progress/);
});


test('M12 verifies durable Builder continuity without requiring retired wizard action buttons', () => {
  const m12 = read('scripts/verify-milestone-12.mjs');
  const expectedTokens = m12.match(/for \(const token of \[([^\]]+)\]\) \{\n  if \(!agentBuilder.includes\(token\)\)/);
  assert.ok(expectedTokens, 'M12 must continue checking real Builder session APIs');
  assert.doesNotMatch(expectedTokens[1], /Continue editing/);
  assert.match(expectedTokens[1], /fetchCreatorBuilderSession/);
  assert.match(expectedTokens[1], /saveCreatorBuilderSession/);
  assert.match(expectedTokens[1], /processBuilderTurn/);
});
