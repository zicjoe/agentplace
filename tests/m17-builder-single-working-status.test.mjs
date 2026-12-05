import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const builder = readFileSync('apps/web/src/components/AgentBuilder.tsx', 'utf8');

test('scroll proximity and compact fallback work at boundaries', () => {
  const result = spawnSync(process.execPath, [
    '--disable-warning=ExperimentalWarning', '--experimental-strip-types', '--input-type=module', '-e', `
      import assert from 'node:assert/strict';
      import {isBuilderConversationNearBottom,showBuilderScrollAwayStatus} from './apps/web/src/platform/builderScroll.ts';
      assert.equal(isBuilderConversationNearBottom(null), true);
      assert.equal(isBuilderConversationNearBottom({scrollTop:0,scrollHeight:100,clientHeight:100}), true);
      assert.equal(isBuilderConversationNearBottom({scrollTop:651,scrollHeight:1000,clientHeight:300}), false);
      assert.equal(isBuilderConversationNearBottom({scrollTop:652,scrollHeight:1000,clientHeight:300}), true);
      assert.equal(isBuilderConversationNearBottom({scrollTop:900,scrollHeight:1000,clientHeight:300}), true);
      assert.equal(showBuilderScrollAwayStatus(false,false), false);
      assert.equal(showBuilderScrollAwayStatus(true,true), false);
      assert.equal(showBuilderScrollAwayStatus(true,false), true);
    `,
  ], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('the Builder does not display two full working indicators simultaneously', () => {
  assert.match(builder, /showBuilderScrollAwayStatus\(isStreaming, isAtLatest\)/);
  const inlineStart = builder.indexOf('data-builder-pending-reply');
  const fallbackStart = builder.indexOf('data-builder-working-status');
  assert.ok(inlineStart > 0 && fallbackStart > inlineStart);
  assert.equal((builder.match(/role="status" aria-live="polite" aria-atomic="true" aria-label="Agent Builder is working"/g) ?? []).length, 1);
  assert.match(builder, /<span>Working · View latest<\/span>/);
  assert.match(builder, /onClick=\{goToLatestBuilderActivity\}/);
  assert.doesNotMatch(builder, /\{isStreaming && <span aria-hidden="true"[^\n]*>Working<\/span>\}/);
  assert.match(builder, /\{isStreaming \? 'Private Worker draft' : input\.trim\(\)/);
});

test('newly sent and retried work jumps to the latest, but scrolling away is respected', () => {
  assert.match(builder, /function handleBuilderConversationScroll\(\)[\s\S]*followLatestRef\.current = nearLatest/);
  assert.match(builder, /function goToLatestBuilderActivity\(\)[\s\S]*scrollConversationToEnd\(messageScrollRef\.current\)/);
  assert.match(builder, /if \(followLatestRef\.current\) \{[\s\S]*scrollConversationToEnd\(messageScrollRef\.current\)/);
  assert.match(builder, /Sending an instruction is an explicit move to the latest activity/);
  assert.match(builder, /Retrying an older message must also reveal the new pending reply/);
  assert.match(builder, /setIsStreaming\(false\);\s*setProcessingPhase\(null\);/);
  assert.match(builder, /wasProcessingRef\.current && !followLatestRef\.current/);
  assert.match(builder, /setHasUnreadBuilderReply\(true\)/);
  assert.match(builder, /!isStreaming && hasUnreadBuilderReply && !isAtLatest/);
  assert.match(builder, /data-builder-new-reply/);
});
