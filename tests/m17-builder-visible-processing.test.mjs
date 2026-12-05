import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

const builder = readFileSync('apps/web/src/components/AgentBuilder.tsx', 'utf8');

test('Builder processing labels are based on real network phases, not fabricated token progress', () => {
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import {builderProcessingDetail} from './apps/web/src/platform/builderProcessing.ts';
    assert.match(builderProcessingDetail('creating-draft'), /private Worker draft/);
    assert.match(builderProcessingDetail('saving-instruction'), /Saving your instruction/);
    assert.match(builderProcessingDetail('interpreting'), /Interpreting your instruction/);
    assert.match(builderProcessingDetail(null), /Processing your instruction/);
  `], {encoding:'utf8'});
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('Builder shows one primary pending reply and a scroll-away-only fallback', () => {
  assert.match(builder, /data-builder-working-status/);
  assert.match(builder, /data-builder-pending-reply/);
  assert.match(builder, /role="status" aria-live="polite" aria-atomic="true" aria-label="Agent Builder is working"/);
  assert.match(builder, /Agent Builder is working…/);
  assert.match(builder, /showBuilderScrollAwayStatus\(isStreaming, isAtLatest\)/);
  assert.match(builder, /onScroll=\{handleBuilderConversationScroll\}/);
  assert.match(builder, /onClick=\{goToLatestBuilderActivity\}/);
  assert.match(builder, /useLayoutEffect\(\(\) => \{/);
  assert.match(builder, /\[messages, isStreaming, processingPhase, showTemplateLibrary\]/);
  assert.match(builder, /aria-label=\{isStreaming \? 'Agent Builder processing instruction' : 'Send Builder instruction'\}/);
  assert.match(builder, /motion-safe:animate-spin/);
  assert.equal((builder.match(/role="status" aria-live="polite" aria-atomic="true" aria-label="Agent Builder is working"/g) ?? []).length, 1,
    'Only the inline message should announce processing to screen readers');
  const fallbackStart = builder.indexOf('data-builder-working-status');
  const fallbackSection = builder.slice(fallbackStart, builder.indexOf('{(messages.length > 0 || savedAssetId)', fallbackStart));
  assert.doesNotMatch(fallbackSection, /builderProcessingDetail\(/, 'Avoid a second full processing message beside the composer');
});

test('Creating, saving and interpreting each update visible status from the real API path', () => {
  const fn=builder.slice(builder.indexOf('async function processBuilderTurn('), builder.indexOf('function handleUseExistingExpertise('));
  assert.match(fn, /if \(pendingTurnRef\.current\) return;/);
  assert.match(fn, /pendingTurnRef\.current = true;/);
  assert.match(fn, /setIsStreaming\(true\)/);
  assert.match(fn, /setProcessingPhase\(savedAssetId \? 'saving-instruction' : 'creating-draft'\)/);
  assert.match(fn, /await ensureSavedWorker\(baseDraft\)/);
  assert.match(fn, /setProcessingPhase\('saving-instruction'\);[\s\S]{0,220}await saveCreatorBuilderSession/);
  assert.match(fn, /setProcessingPhase\('interpreting'\);\s*const result:CreatorBuilderTurnResult=await interpretCreatorBuilderTurn/);
  assert.match(fn, /finally \{\s*pendingTurnRef\.current = false;\s*setIsStreaming\(false\);\s*setProcessingPhase\(null\)/);
  assert.match(fn, /Your existing draft was not changed/);
});
