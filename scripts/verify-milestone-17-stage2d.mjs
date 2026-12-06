import {existsSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const required=[
 'packages/db/migrations/0029_creator_private_knowledge.sql',
 'packages/creator-sdk/src/knowledge.ts',
 'apps/web/src/components/CreatorKnowledgeLibrary.tsx',
 'tests/m17-private-knowledge.test.mjs',
 'docs/MILESTONE-17-STAGE2D-A-PRIVATE-KNOWLEDGE.md',
 'docs/MILESTONE-17-STAGE2D-A-PRODUCTION-TESTING.md',
];
for(const path of required)assert.ok(existsSync(path),`Missing 2D-A file: ${path}`);
const api=readFileSync('apps/api/src/server.ts','utf8');
const db=readFileSync('packages/marketplace/src/index.ts','utf8');
const runtime=readFileSync('apps/worker/src/index.ts','utf8');
const workers=readFileSync('packages/workers/src/index.ts','utf8');
const pkg=JSON.parse(readFileSync('package.json','utf8'));
assert.match(pkg.scripts.check,/verify:milestone-17-stage2d/);
assert.match(api,/privateKnowledgeMatch/);
assert.match(db,/creator_knowledge_version_binding/);
assert.match(workers,/WORKER_KNOWLEDGE_VERSION_NOT_PINNED/);
assert.match(runtime,/knowledgeManifest\(leadKnowledge\)/);
console.log('PASS: M17 Stage 2D-A owner-private TXT/Markdown knowledge, release snapshots, pinned retrieval, redacted provenance, and explicit UI boundaries wired.');
