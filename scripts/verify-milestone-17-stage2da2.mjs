import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const source=readFileSync('apps/web/src/components/AgentBuilder.tsx','utf8');
for(const phrase of ['lifecycleActionsFor(message.id)','adaptiveBuilderHint','data-builder-adaptive-hint','data-builder-lifecycle-review','<details ref={actionMenuRef}','Review improvements','Give an assignment','window.confirm','knowledgeSelectionPending(library)'])assert.ok(source.includes(phrase),`Missing adaptive Builder contract: ${phrase}`);
assert.doesNotMatch(source,/\{lifecycleCard\}|scrollIntoView/);
assert.ok(existsSync('tests/m17-adaptive-builder.test.mjs'));
assert.ok(existsSync('docs/MILESTONE-17-STAGE2D-A2-ADAPTIVE-BUILDER.md'));
assert.ok(JSON.parse(readFileSync('package.json','utf8')).scripts.check.includes('verify:milestone-17-stage2da2'));
console.log('PASS: M17 Stage 2D-A.2 adaptive reply actions, explicit lifecycle review and persistent access.');
