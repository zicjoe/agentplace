import { retrieveCreatorKnowledge, creatorKnowledgePrompt, knowledgeManifest, type RetrievedKnowledge, type KnowledgeCandidate } from '@agent-place/creator-sdk/knowledge';
import { randomUUID } from 'node:crypto';
import { getDatabasePool } from '@agent-place/db';
import { parsePinnedWorkerExpertise, assessJobWorkerMethodology, type PinnedWorkerExpertise, type CompletedResearchRunMethodology, type JobWorkerMethodologyResult } from './expertiseRuntime.js';

export type WorkerOrigin = 'agentplace-original' | 'community' | 'custom';
export type UserWorkerStatus = 'working' | 'monitoring' | 'standby' | 'needs-you' | 'paused' | 'limited' | 'blocked' | 'issue' | 'removed';

export interface WorkerCatalogItem {
  id: string;
  slug: string;
  origin: WorkerOrigin;
  trustStatus: string;
  creatorName: string;
  name: string;
  tagline: string;
  responsibility: string;
  category: string;
  versionId: string;
  version: string;
  defaultAutonomy: string;
  jobContract: {
    mission: string;
    responsibilities: string[];
    antiJobs: string[];
    expectedOutputs: string[];
    successConditions: string[];
    defaultApprovalBoundary: string;
    defaultCapabilityRequirements: string[];
  };
}

export interface DurableUserWorker extends WorkerCatalogItem {
  status: UserWorkerStatus;
  latestVersionId: string;
  latestVersion: string;
  updateAvailable: boolean;
  currentFocus?: string;
  currentJobId?: string;
  primaryConversationId?: string;
  addedAt: string;
  updatedAt: string;
}

type CatalogRow = {
  id: string; slug: string; origin: WorkerOrigin; trust_status: string; creator_name: string; name: string; tagline: string; responsibility: string; category: string;
  version_id: string; version: string; default_autonomy: string; mission: string; responsibilities: unknown; anti_jobs: unknown; expected_outputs: unknown;
  success_conditions: unknown; default_approval_boundary: string; default_capability_requirements: unknown;
};

type UserWorkerRow = CatalogRow & {
  latest_version_id: string; latest_version: string;
  status: UserWorkerStatus; current_focus: string | null; current_job_id: string | null; primary_conversation_id: string | null;
  added_at: Date; updated_at: Date;
};

function strings(value: unknown): string[] { return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []; }
function catalog(row: CatalogRow): WorkerCatalogItem {
  return {
    id: row.id, slug: row.slug, origin: row.origin, trustStatus: row.trust_status, creatorName: row.creator_name, name: row.name, tagline: row.tagline,
    responsibility: row.responsibility, category: row.category, versionId: row.version_id, version: row.version, defaultAutonomy: row.default_autonomy,
    jobContract: {
      mission: row.mission, responsibilities: strings(row.responsibilities), antiJobs: strings(row.anti_jobs), expectedOutputs: strings(row.expected_outputs),
      successConditions: strings(row.success_conditions), defaultApprovalBoundary: row.default_approval_boundary,
      defaultCapabilityRequirements: strings(row.default_capability_requirements),
    },
  };
}
function durable(row: UserWorkerRow): DurableUserWorker {
  const out: DurableUserWorker = { ...catalog(row), status: row.status, latestVersionId:row.latest_version_id, latestVersion:row.latest_version, updateAvailable:row.version_id!==row.latest_version_id, addedAt: row.added_at.toISOString(), updatedAt: row.updated_at.toISOString() };
  if (row.current_focus) out.currentFocus = row.current_focus;
  if (row.current_job_id) out.currentJobId = row.current_job_id;
  if (row.primary_conversation_id) out.primaryConversationId = row.primary_conversation_id;
  return out;
}

const catalogSelect = `d.id,d.slug,d.origin,d.trust_status,d.creator_name,d.name,d.tagline,d.responsibility,d.category,
  v.id AS version_id,v.version,v.default_autonomy,c.mission,c.responsibilities,c.anti_jobs,c.expected_outputs,c.success_conditions,
  c.default_approval_boundary,c.default_capability_requirements`;
const latestCatalogFrom = `FROM worker_definition d
  JOIN LATERAL (SELECT * FROM worker_version wv WHERE wv.worker_definition_id=d.id AND wv.retired_at IS NULL ORDER BY wv.released_at DESC LIMIT 1) v ON true
  JOIN job_contract c ON c.worker_version_id=v.id`;
const catalogSql = `SELECT ${catalogSelect} ${latestCatalogFrom}`;
const installedFrom = `FROM user_worker uw
  JOIN worker_definition d ON d.id=uw.worker_definition_id
  JOIN worker_version v ON v.id=uw.worker_version_id AND v.worker_definition_id=d.id
  JOIN job_contract c ON c.worker_version_id=v.id
  JOIN LATERAL (SELECT latest.id,latest.version FROM worker_version latest WHERE latest.worker_definition_id=d.id AND latest.retired_at IS NULL ORDER BY latest.released_at DESC,latest.id DESC LIMIT 1) lv ON true`;
const installedSelect = `${catalogSelect}, lv.id AS latest_version_id, lv.version AS latest_version`;

export async function listWorkerCatalog(): Promise<WorkerCatalogItem[]> {
  const result = await getDatabasePool().query<CatalogRow>(`${catalogSql} WHERE d.publication_status='published' AND d.trust_status <> 'quarantined' ORDER BY (d.origin='agentplace-original') DESC,d.name`);
  return result.rows.map(catalog);
}

export async function getWorkerCatalogVersions(versionIds:string[]):Promise<WorkerCatalogItem[]> {
  if(versionIds.length===0)return [];
  const result=await getDatabasePool().query<CatalogRow>(`SELECT ${catalogSelect} FROM worker_version v JOIN worker_definition d ON d.id=v.worker_definition_id JOIN job_contract c ON c.worker_version_id=v.id WHERE v.id=ANY($1::text[]) AND d.trust_status<>'quarantined'`,[versionIds]);
  return result.rows.map(catalog);
}

export async function listUserWorkers(ownerUserId: string, includeRemoved = false): Promise<DurableUserWorker[]> {
  const result = await getDatabasePool().query<UserWorkerRow>(`SELECT ${installedSelect}, uw.status,uw.current_focus,uw.current_job_id,uw.primary_conversation_id,uw.added_at,uw.updated_at ${installedFrom}
    WHERE uw.owner_user_id=$1 AND ($2::boolean OR uw.status <> 'removed')
    ORDER BY uw.added_at DESC`, [ownerUserId, includeRemoved]);
  return result.rows.map((row) => durable({ ...row, status: row.status, current_focus: row.current_focus, current_job_id: row.current_job_id, primary_conversation_id: row.primary_conversation_id, added_at: row.added_at, updated_at: row.updated_at }));
}

export async function getUserWorker(ownerUserId: string, workerId: string): Promise<DurableUserWorker | null> {
  const result = await getDatabasePool().query<UserWorkerRow>(`SELECT ${installedSelect}, uw.status,uw.current_focus,uw.current_job_id,uw.primary_conversation_id,uw.added_at,uw.updated_at ${installedFrom}
    WHERE uw.owner_user_id=$1 AND uw.id=$2`, [ownerUserId, workerId]);
  return result.rows[0] ? durable(result.rows[0]) : null;
}

export async function installWorker(ownerUserId: string, definitionId: string): Promise<DurableUserWorker> {
  const before = await getUserWorker(ownerUserId, definitionId);
  const lookup = await getDatabasePool().query<{version_id:string}>(`SELECT v.id AS version_id FROM worker_definition d
    JOIN LATERAL (SELECT id FROM worker_version WHERE worker_definition_id=d.id AND retired_at IS NULL ORDER BY released_at DESC LIMIT 1) v ON true
    WHERE d.id=$1 AND d.trust_status <> 'quarantined' AND (d.publication_status='published' OR (d.creator_user_id=$2 AND d.publication_status IN ('draft','private','unlisted','published')))`, [definitionId, ownerUserId]);
  const versionId = lookup.rows[0]?.version_id;
  if (!versionId) throw new Error('WORKER_DEFINITION_NOT_FOUND');
  await getDatabasePool().query(`INSERT INTO user_worker(owner_user_id,id,worker_definition_id,worker_version_id,status)
    VALUES($1,$2,$2,$3,'standby')
    ON CONFLICT(owner_user_id,worker_definition_id) DO UPDATE SET status=CASE WHEN user_worker.status='removed' THEN 'standby' ELSE user_worker.status END, removed_at=NULL, updated_at=now()`, [ownerUserId, definitionId, versionId]);
  const worker = await getUserWorker(ownerUserId, definitionId);
  if (!worker) throw new Error('WORKER_INSTALL_FAILED');
  if (!before || before.status === 'removed') {
    await recordWorkerEvent(ownerUserId, `evt_${randomUUID()}`, definitionId, 'worker.added', `${worker.name} added to your workforce`, 'Standing by · No financial authority', 'standby');
  }
  return worker;
}

export async function updateInstalledWorkerVersion(ownerUserId:string,workerId:string):Promise<DurableUserWorker|null>{
  const latest=await getDatabasePool().query<{version_id:string}>(`SELECT v.id AS version_id FROM user_worker uw JOIN worker_definition d ON d.id=uw.worker_definition_id JOIN LATERAL(SELECT id FROM worker_version WHERE worker_definition_id=d.id AND retired_at IS NULL ORDER BY released_at DESC,id DESC LIMIT 1)v ON true WHERE uw.owner_user_id=$1 AND uw.id=$2 AND uw.status<>'removed' AND d.trust_status<>'quarantined'`,[ownerUserId,workerId]);
  const versionId=latest.rows[0]?.version_id;if(!versionId)return null;
  await getDatabasePool().query(`UPDATE user_worker SET worker_version_id=$3,updated_at=now() WHERE owner_user_id=$1 AND id=$2`,[ownerUserId,workerId,versionId]);
  return getUserWorker(ownerUserId,workerId);
}

export async function updateUserWorker(ownerUserId: string, workerId: string, patch: {status?: UserWorkerStatus; currentFocus?: string | null; currentJobId?: string | null; primaryConversationId?: string | null}): Promise<DurableUserWorker | null> {
  const existing = await getUserWorker(ownerUserId, workerId);
  if (!existing) return null;
  const status = patch.status ?? existing.status;
  const removedAt = status === 'removed' ? new Date().toISOString() : null;
  await getDatabasePool().query(`UPDATE user_worker SET status=$3,current_focus=$4,current_job_id=$5,primary_conversation_id=$6,removed_at=$7,updated_at=now()
    WHERE owner_user_id=$1 AND id=$2`, [ownerUserId, workerId, status, patch.currentFocus ?? existing.currentFocus ?? null, patch.currentJobId ?? existing.currentJobId ?? null, patch.primaryConversationId ?? existing.primaryConversationId ?? null, removedAt]);
  if (patch.status && patch.status !== existing.status) {
    const eventType = patch.status === 'paused' ? 'worker.paused' : patch.status === 'removed' ? 'worker.removed' : 'worker.status.changed';
    await recordWorkerEvent(ownerUserId, `evt-${eventType}-${workerId}-${Date.now()}`, workerId, eventType, `${existing.name} ${patch.status === 'paused' ? 'paused' : patch.status === 'removed' ? 'removed from workforce' : 'status changed'}`, `Status: ${patch.status}`, patch.status);
  }
  return getUserWorker(ownerUserId, workerId);
}

async function recordWorkerEvent(ownerUserId: string, id: string, workerId: string, eventType: string, title: string, summary: string, status: string): Promise<void> {
  await getDatabasePool().query(`INSERT INTO domain_event(id,owner_user_id,event_type,object_type,object_id,title,summary,status,worker_id,origin_type)
    VALUES($1,$2,$3,'worker',$4,$5,$6,$7,$4,'user') ON CONFLICT(id) DO NOTHING`, [id, ownerUserId, eventType, workerId, title, summary, status]);
}

export const moduleManifest = { name: 'workers', layer: 'controlled-runtime', milestone: 3, status: 'production-foundation' } as const;

/**
 * Read the exact immutable Worker version attached to this owner-scoped Job.
 * Never substitute a current Builder draft, a public catalog item, or a newer release.
 * Private method text remains server-side and is not added to catalog responses.
 */
export async function getJobPinnedWorkerExpertise(ownerUserId:string,jobId:string,workerId:string,workerVersionId:string):Promise<PinnedWorkerExpertise>{
  const result=await getDatabasePool().query<{instructions:string|null}>(`SELECT v.instructions
    FROM job j
    JOIN job_worker jw ON jw.job_id=j.id AND jw.owner_user_id=j.owner_user_id
    JOIN worker_version v ON v.id=jw.worker_version_id AND v.worker_definition_id=jw.worker_id
    WHERE j.owner_user_id=$1 AND j.id=$2 AND jw.worker_id=$3 AND jw.worker_version_id=$4`,
    [ownerUserId,jobId,workerId,workerVersionId]);
  if(result.rows.length!==1)throw new Error('WORKER_EXPERTISE_VERSION_NOT_PINNED');
  return parsePinnedWorkerExpertise(workerVersionId,result.rows[0]!.instructions);
}

export {creatorGuidancePrompt, expertiseRuntimeManifest} from './expertiseRuntime.js';

/**
 * Owner-scoped, read-only proof of which pinned Worker methodology actually
 * appeared in a COMPLETED research model-run manifest. No private rule text or
 * entry IDs are returned to the hirer. Historical Jobs remain unverified when
 * no trustworthy model-run manifest exists; we never fabricate an event.
 */
export async function getJobMethodologyProvenance(ownerUserId:string,jobId:string):Promise<JobWorkerMethodologyResult[]> {
  const pins=await getDatabasePool().query<{
    worker_id:string;worker_version_id:string;role:string;worker_name:string;instructions:unknown;job_status:string;
  }>(`SELECT jw.worker_id,jw.worker_version_id,jw.role,d.name AS worker_name,v.instructions,j.status AS job_status
    FROM job j
    JOIN job_worker jw ON jw.job_id=j.id AND jw.owner_user_id=j.owner_user_id
    JOIN worker_version v ON v.id=jw.worker_version_id AND v.worker_definition_id=jw.worker_id
    JOIN worker_definition d ON d.id=jw.worker_id
    WHERE j.owner_user_id=$1 AND j.id=$2
    ORDER BY CASE WHEN jw.role='lead' THEN 0 ELSE 1 END,jw.worker_id`,[ownerUserId,jobId]);
  if(pins.rows.length===0)return [];
  const runs=await getDatabasePool().query<{
    id:string;worker_id:string;task_kind:string;context_manifest:unknown;
  }>(`SELECT id,worker_id,task_kind,context_manifest FROM model_run
    WHERE owner_user_id=$1 AND job_id=$2 AND status='completed'
      AND task_kind IN ('research-web','specialist-web-research')
    ORDER BY created_at DESC,id DESC`,[ownerUserId,jobId]);
  const completed:CompletedResearchRunMethodology[]=runs.rows.map(row=>({
    id:row.id,workerId:row.worker_id,taskKind:row.task_kind,contextManifest:row.context_manifest,
  }));
  return pins.rows.map(row=>assessJobWorkerMethodology({
    workerId:row.worker_id,workerName:row.worker_name,workerVersionId:row.worker_version_id,
    role:row.role==='lead'?'lead':'supporting',instructions:row.instructions,
  },completed,['COMPLETED','FAILED_FINAL','BLOCKED'].includes(row.job_status)));
}
export type {JobWorkerMethodologyResult} from './expertiseRuntime.js';


/** Owner-only, release-pinned knowledge. An untrusted upload never becomes global
 * instructions or executes under a public marketplace Worker on behalf of a hirer.
 * Each row must match Job owner + lead/support identity + immutable version + hash.
 */
export async function getJobPinnedWorkerKnowledge(ownerUserId:string,jobId:string,workerId:string,workerVersionId:string,query:string):Promise<RetrievedKnowledge>{
  const exists=await getDatabasePool().query<{id:string}>(`SELECT jw.worker_version_id AS id
    FROM job j JOIN job_worker jw ON jw.job_id=j.id AND jw.owner_user_id=j.owner_user_id
    JOIN worker_version v ON v.id=jw.worker_version_id AND v.worker_definition_id=jw.worker_id
    WHERE j.owner_user_id=$1 AND j.id=$2 AND jw.worker_id=$3 AND jw.worker_version_id=$4`,[ownerUserId,jobId,workerId,workerVersionId]);
  if(exists.rows.length!==1)throw new Error('WORKER_KNOWLEDGE_VERSION_NOT_PINNED');
  const results=await getDatabasePool().query<{
    document_id:string;filename:string;content_sha256:string;ordinal:number;content:string;chunk_sha256:string;
  }>(`SELECT d.id AS document_id,d.filename,d.content_sha256,ch.ordinal,ch.content,ch.content_sha256 AS chunk_sha256
    FROM creator_knowledge_version_binding b
    JOIN worker_version v ON v.id=b.worker_version_id AND v.worker_definition_id=$3
    JOIN worker_definition wd ON wd.id=v.worker_definition_id AND wd.creator_user_id=$1 AND wd.publication_status IN ('private','draft')
    JOIN creator_knowledge_document d ON d.id=b.document_id AND d.worker_definition_id=wd.id AND d.owner_user_id=$1 AND d.content_sha256=b.content_sha256
    JOIN creator_knowledge_chunk ch ON ch.document_id=d.id
    WHERE b.worker_version_id=$2
    ORDER BY d.id,ch.ordinal`,[ownerUserId,workerVersionId,workerId]);
  const candidates:KnowledgeCandidate[]=results.rows.map(row=>({documentId:row.document_id,documentName:row.filename,documentHash:row.content_sha256,ordinal:row.ordinal,text:row.content,sha256:row.chunk_sha256}));
  return retrieveCreatorKnowledge(workerVersionId,query,candidates);
}
export {creatorKnowledgePrompt,knowledgeManifest};
