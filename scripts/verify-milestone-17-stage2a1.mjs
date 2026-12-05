import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
const read = (file) => readFileSync(file, 'utf8');
for (const path of [
  'tests/m17-premium-builder.test.mjs',
  'docs/MILESTONE-17-STAGE2A1-PREMIUM-BUILDER.md',
  'docs/MILESTONE-17-STAGE2A1-PRODUCTION-TESTING.md',
]) assert.ok(existsSync(path), `Missing premium Builder artifact: ${path}`);
const builder = read('apps/web/src/components/AgentBuilder.tsx');
const routes = read('apps/web/src/platform/routing.ts');
assert.match(builder, /dispatch\(\{ type: 'SET_ACTIVE_CREATION', id: asset\.id \}\)/);
assert.match(routes, /activeCreationId: id/);
assert.match(builder, /Agent Builder is working…/);
assert.match(builder, /data-builder-working-status/);
assert.match(builder, /data-builder-pending-reply/);
assert.match(builder, /\[messages, isStreaming, processingPhase, showTemplateLibrary\]/);
assert.match(builder, /setProcessingPhase\('interpreting'\)/);
assert.ok(existsSync('tests/m17-builder-visible-processing.test.mjs'));
assert.ok(existsSync('docs/MILESTONE-17-STAGE2A1-BUILDER-WORKING-INDICATOR-FIX.md'));
assert.match(builder, /Review & test/);
assert.match(builder, /function confirmPrivateInstall/);
assert.match(builder, /function confirmPublicPublish/);
assert.match(builder, /builderDraftChangeSections/);
assert.match(read('packages/marketplace/src/index.ts'), /s\.draft_snapshot->>'name'/);
assert.match(read('apps/web/src/components/CreatorHome.tsx'), /draftDisplayName/);
assert.match(builder, /explicitActionOnly/);
assert.match(builder, /await saveCreatorBuilderSession\(assetId/);
assert.match(read('.env.example'), /MAINNET_EXECUTION_ENABLED=false/);
assert.match(read('.env.example'), /MAINNET_AUTONOMY_ENABLED=false/);
const scripts = JSON.parse(read('package.json')).scripts;
assert.ok(scripts.check.includes('verify:milestone-17-stage2a1'));
console.log('PASS: M17 Stage 2A.1 premium Builder, owner-scoped resume, safe review and honest feedback checks.');
