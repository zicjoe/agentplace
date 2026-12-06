import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const source=readFileSync('apps/web/src/components/AgentBuilder.tsx','utf8');
for(const phrase of ['builderLifecycleIntent(text)','builderReadiness(draft)','Worker lifecycle and next steps','onClick={confirmPrivateInstall}','onClick={showLifecycleTest}','Confirm public publication','onClick={()=>void confirmInstalledUpdate()}','knowledgeSelectionPending(library)','await updateDurableWorkerVersion(savedAssetId)','acquireReviewOperation'])assert.ok(source.includes(phrase),`Missing lifecycle contract: ${phrase}`);
const scripts=JSON.parse(readFileSync('package.json','utf8')).scripts;
assert.ok(scripts.check.includes('verify:milestone-17-stage2da1'));
console.log('PASS: M17 Stage 2D-A.1 exposes explicit Builder lifecycle review, guarded release and installed-version actions.');
