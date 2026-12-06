import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

function run(source){
  const result=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',source],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
}

test('2D-A private TXT/Markdown ingestion validates bytes, filenames, encoding, immutable hashes and chunk bounds',()=>run(`
import assert from 'node:assert/strict';
import {normalizeCreatorKnowledge,KNOWLEDGE_LIMITS} from './packages/creator-sdk/src/knowledge.ts';
const good=normalizeCreatorKnowledge({name:'Risk policy.md',content:'# Policy\\nAny AEGIS liquidation_distance <= 3% is CRITICAL.\\n'});
assert.equal(good.format,'md');assert.ok(good.chunks.length>=1);assert.equal(good.chunks[0].sha256.length,64);
assert.equal(good.sha256,normalizeCreatorKnowledge({name:'Different name.md',content:'# Policy\\nAny AEGIS liquidation_distance <= 3% is CRITICAL.\\n'}).sha256);
assert.throws(()=>normalizeCreatorKnowledge({name:'policy.pdf',content:'fake PDF'}),/UNSUPPORTED_KNOWLEDGE_FORMAT/);
assert.throws(()=>normalizeCreatorKnowledge({name:'../private.md',content:'Hello'}),/INVALID_KNOWLEDGE_FILENAME/);
assert.throws(()=>normalizeCreatorKnowledge({name:'hello.txt',content:'\\0bad'}),/INVALID_KNOWLEDGE_TEXT/);
assert.throws(()=>normalizeCreatorKnowledge({name:'bad.md',content:'a'.repeat(KNOWLEDGE_LIMITS.documentBytes+1)}),/KNOWLEDGE_DOCUMENT_TOO_LARGE/);
assert.throws(()=>normalizeCreatorKnowledge({name:'empty.txt',content:'  '}),/EMPTY_KNOWLEDGE_DOCUMENT/);
const long=normalizeCreatorKnowledge({name:'long.txt',content:'Risk research reference. '.repeat(3500)});
assert.ok(long.chunks.length>3);assert.ok(long.chunks.every(x=>x.text.length<=850));
assert.ok(long.chunks.every((x,i)=>x.ordinal===i+1));
`));

test('2D-A deterministic bounded retrieval requires a matching query and never invents citations',()=>run(`
import assert from 'node:assert/strict';
import {normalizeCreatorKnowledge,retrieveCreatorKnowledge,knowledgeManifest,creatorKnowledgePrompt} from './packages/creator-sdk/src/knowledge.ts';
const doc=normalizeCreatorKnowledge({name:'PegWatch risk rules.md',content:'Important stablecoin USDC illiquid pool observations require depth, source timestamps and independent matching venues.'});
const candidates=doc.chunks.map(chunk=>({documentId:'doc_1',documentName:'PegWatch risk rules.md',documentHash:doc.sha256,ordinal:chunk.ordinal,text:chunk.text,sha256:chunk.sha256}));
const found=retrieveCreatorKnowledge('cwv_1','USDC illiquid pool source timestamps',candidates);
assert.equal(found.status,'included');assert.equal(found.documentCount,1);
assert.ok(found.guidance.includes('[K1]'));
assert.match(creatorKnowledgePrompt(found),/LOWER-TRUST SOURCE DATA/);
const manifest=knowledgeManifest(found);
assert.equal(manifest.snippets[0].documentId,'doc_1');assert.equal(manifest.snippets[0].chunkHash,doc.chunks[0].sha256);
assert.ok(!JSON.stringify(manifest).includes('stablecoin'));
assert.equal(retrieveCreatorKnowledge('cwv_1','astronomy elephants',candidates).status,'no_match');
assert.equal(retrieveCreatorKnowledge('cwv_1','USDC',[]).status,'empty');
assert.equal(creatorKnowledgePrompt(retrieveCreatorKnowledge('cwv_1','nothing',[])),'');
`));

test('2D-A version snapshots are explicit, private, owner-scoped and remain separate from installed Worker updates',()=>{
  const files=['packages/db/migrations/0029_creator_private_knowledge.sql','packages/creator-sdk/src/knowledge.ts','apps/web/src/components/CreatorKnowledgeLibrary.tsx'];
  for(const file of files)assert.ok(existsSync(file),file);
  const marketplace=readFileSync('packages/marketplace/src/index.ts','utf8');
  const api=readFileSync('apps/api/src/server.ts','utf8');
  const workers=readFileSync('packages/workers/src/index.ts','utf8');
  const runtime=readFileSync('apps/worker/src/index.ts','utf8');
  const web=readFileSync('apps/web/src/components/CreatorKnowledgeLibrary.tsx','utf8');
  const migration=readFileSync(files[0],'utf8');
  assert.match(marketplace,/creator_knowledge_version_binding\(worker_version_id,document_id,content_sha256\)/);
  assert.match(marketplace,/creator_knowledge_selection s[\s\S]+s.owner_user_id=\$2 AND s.worker_definition_id=\$3/);
  assert.match(marketplace,/creator_user_id=\$2 AND origin='custom'/);
  assert.match(api,/requireIdentity\(req\)/);
  assert.match(api,/privateKnowledgeMatch/);
  assert.match(workers,/creator_user_id=\$1 AND wd.publication_status IN \('private','draft'\)/);
  assert.match(workers,/j.owner_user_id=\$1 AND j.id=\$2 AND jw.worker_id=\$3 AND jw.worker_version_id=\$4/);
  assert.match(workers,/d.content_sha256=b.content_sha256/);
  assert.match(runtime,/creatorKnowledge:knowledgeManifest\(leadKnowledge\)/);
  assert.match(runtime,/creatorKnowledge:creatorKnowledgePrompt\(leadKnowledge\)/);
  assert.match(web,/Release selected knowledge as new version/);
  assert.doesNotMatch(web,/updateInstalledWorkerVersion|installDurableWorker/);
  assert.match(migration,/creator_knowledge_version_binding/);
});

// Guard the lead retrieval path against a temporal dead zone after a clean build.
test('2D-A lead retrieval uses the initialized, routine-normalized research request',()=>{
  const runtime=readFileSync('apps/worker/src/index.ts','utf8');
  const start=runtime.indexOf('async function executeResearch(');
  assert.ok(start>=0);
  const body=runtime.slice(start);
  const raw=body.indexOf('const rawRequest = taskText(task, context);');
  const normalized=body.indexOf("const originalRequest = task.inputSource === 'ROUTINE' ? routineOccurrenceResearchRequest(rawRequest) : rawRequest;");
  const retrieval=body.indexOf('const leadKnowledge=leadAssignment?await getJobPinnedWorkerKnowledge(task.ownerUserId,jobId,route.leadWorkerId,leadAssignment.workerVersionId,originalRequest):undefined;');
  assert.ok(raw>=0 && normalized>raw && retrieval>normalized,'Lead knowledge must use the initialized research request');
});
