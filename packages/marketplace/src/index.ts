import { createHash, randomUUID } from 'node:crypto';
import { getDatabasePool, withTransaction } from '@agent-place/db';
import { getMarketplaceOffer, priceLabel } from '@agent-place/billing';
import {
  validateCapabilityImport,
  validateCreatorWorkerDraft,
  validateWorkflowDraft,
  runtimeEligibilityForImportedOperation,
  type CapabilityImportDraft,
  type CreatorWorkerDraft,
  type CreatorWorkflowDraft,
  type CreatorPublicationStatus,
  type CreatorBuilderIntent,
  type CreatorBuilderOperation,
} from '@agent-place/creator-sdk';

export type DiscoverReadiness = 'available' | 'limited' | 'preview' | 'unavailable';
export type DiscoverAssetType = 'worker' | 'workflow' | 'capability';

export interface DiscoverItem {
  id: string;
  type: DiscoverAssetType;
  assetId: string;
  workerDefinitionId?: string;
  name: string;
  tagline: string;
  description: string;
  creatorName: string;
  isOriginal: boolean;
  category: string;
  networks: string[];
  pricing: { type: 'free' | 'paid'; label?: string; model?: 'free'|'monthly'|'one-time'|'per-invocation'; amountCents?: number };
  visibility: 'public' | 'unlisted';
  authorityDefault?: string;
  sponsored: boolean;
  version: string;
  readiness: DiscoverReadiness;
  readinessReason: string;
  requiredCapabilities: string[];
  lastUpdated: string;
  forkSourceId?: string;
  forkSourceName?: string;
  forkSourceCreator?: string;
  allowsCustomization: boolean;
  jobsCompleted?: number;
  completionRate?: number;
  medianResponse?: string;
  costAccuracy?: number;
}

export interface CreatorAssetRecord {
  id: string;
  type: DiscoverAssetType;
  visibility: CreatorPublicationStatus;
  name: string;
  /** Unreleased Builder session title; never replaces the canonical Worker version. */
  draftDisplayName?: string;
  version: string;
  versionId?: string;
  versionHistory?: Array<{ versionId: string; version: string; releasedAt: string }>;
  createdAt: string;
  updatedAt: string;
  worker?: CreatorWorkerDraft;
  workflow?: CreatorWorkflowDraft;
  capability?: CapabilityImportDraft;
  lineage?: { sourceType: DiscoverAssetType; sourceId: string; sourceVersionId?: string; sourceName: string; sourceCreator: string };
  pricing?: { model: 'free'|'monthly'|'one-time'|'per-invocation'; amountCents: number; label: string };
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function id(prefix: string): string { return `${prefix}_${randomUUID()}`; }
function stableJsonValue(value: unknown): unknown {
  if(Array.isArray(value)) return value.map(stableJsonValue);
  if(value&&typeof value==='object'){
    const row=value as Record<string,unknown>;
    return Object.fromEntries(Object.keys(row).sort().map((key)=>[key,stableJsonValue(row[key])]));
  }
  return value;
}
function stableJson(value: unknown): string { return JSON.stringify(stableJsonValue(value)); }

function slugify(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || 'worker';
  return `${base}-${randomUUID().slice(0, 8)}`;
}
function nextVersion(current?: string): string {
  if (!current) return '0.1.0';
  const match = current.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return '0.1.0';
  return `${match[1]}.${Number(match[2]) + 1}.0`;
}

async function workerReadiness(versionId: string, required: string[]): Promise<{readiness: DiscoverReadiness; reason: string}> {
  if (required.length === 0) return { readiness: 'preview', reason: 'No production capability requirements are mapped yet.' };
  const result = await getDatabasePool().query<{id:string; effect:string; lifecycle_status:string; usable:boolean}>(`
    SELECT c.id,c.effect,c.lifecycle_status,
      EXISTS(SELECT 1 FROM capability_implementation i WHERE i.canonical_capability_id=c.id AND i.enabled=true AND i.health_status IN ('healthy','degraded')) AS usable
    FROM canonical_capability c WHERE c.id=ANY($1::text[])`, [required]);
  const byId = new Map(result.rows.map((row) => [row.id, row]));
  const missing = required.filter((capability) => !byId.has(capability));
  if (missing.length > 0) return { readiness: 'preview', reason: `Required capabilities are not production-registered: ${missing.join(', ')}.` };
  const economic = result.rows.some((row) => row.effect === 'economic-write');
  if (economic) return { readiness: 'limited', reason: 'Financial capabilities remain subject to AgentPlace authority and execution-path readiness.' };
  const unavailable = result.rows.filter((row) => row.lifecycle_status === 'planned' || !row.usable);
  if (unavailable.length > 0) return { readiness: 'limited', reason: `Some required capabilities are not fully production-routable: ${unavailable.map((row) => row.id).join(', ')}.` };
  // An explicit route is required for creator workers. AgentPlace Originals can remain visible with capability readiness.
  const routes = await getDatabasePool().query<{count:string}>(`SELECT count(*)::text AS count FROM worker_capability_route WHERE worker_version_id=$1`, [versionId]);
  if (Number(routes.rows[0]?.count ?? 0) === 0) return { readiness: 'preview', reason: 'Capability routes have not been activated for this Worker version.' };
  return { readiness: 'available', reason: 'Required read/research capabilities have usable production routes.' };
}

async function workerReputation(workerId:string):Promise<{jobsCompleted?:number;completionRate?:number}> {
  const result=await getDatabasePool().query<{attempted:string;completed:string}>(`SELECT count(DISTINCT j.id)::text attempted,count(DISTINCT j.id) FILTER (WHERE j.status='COMPLETED')::text completed FROM job_worker jw JOIN job j ON j.id=jw.job_id WHERE jw.worker_id=$1`,[workerId]);
  const attempted=Number(result.rows[0]?.attempted??0),completed=Number(result.rows[0]?.completed??0);
  if(attempted===0)return {};
  return {jobsCompleted:completed,completionRate:Math.round((completed/attempted)*100)};
}

export async function listDiscoverSupply(): Promise<DiscoverItem[]> {
  const workerRows = await getDatabasePool().query<{
    id:string; version_id:string; name:string; tagline:string; responsibility:string; creator_name:string; origin:string; category:string;
    version:string; default_approval_boundary:string; default_capability_requirements:unknown; updated_at:Date;
    source_id:string|null; source_name:string|null; source_creator:string|null;
  }>(`SELECT d.id,v.id AS version_id,d.name,d.tagline,d.responsibility,d.creator_name,d.origin,d.category,v.version,
    c.default_approval_boundary,c.default_capability_requirements,d.updated_at,
    l.source_id,l.source_name,l.source_creator
    FROM worker_definition d
    JOIN LATERAL (SELECT * FROM worker_version wv WHERE wv.worker_definition_id=d.id AND wv.retired_at IS NULL ORDER BY wv.released_at DESC LIMIT 1) v ON true
    JOIN job_contract c ON c.worker_version_id=v.id
    LEFT JOIN creator_lineage l ON l.child_type='worker' AND l.child_id=d.id
    WHERE d.publication_status='published' AND d.trust_status <> 'quarantined'
    ORDER BY (d.origin='agentplace-original') DESC,d.updated_at DESC,d.name`);

  const workers: DiscoverItem[] = [];
  for (const row of workerRows.rows) {
    const required = strings(row.default_capability_requirements);
    const readiness = await workerReadiness(row.version_id, required);
    // These corrected first-party contracts support bounded public research,
    // not full market/position operation. Even healthy research routes must
    // not promote the advertised financial specialty to full readiness.
    const researchLimits:Record<string,string>={
      'wv-defi-2':'Public DeFi research only; exact lending reserves, positions and execution are not established.',
      'wv-stablecoin-2':'Public stablecoin research only; exact asset identity, balances and execution are not guaranteed.',
      'wv-perps-2':'Grounded public research only; no dedicated live perpetuals market or position connector.',
    };
    const researchLimit=row.origin==='agentplace-original'?researchLimits[row.version_id]:undefined;
    if(researchLimit){
      if(readiness.readiness==='available')readiness.readiness='limited';
      readiness.reason=`${researchLimit} ${readiness.reason}`;
    }
    const offer = await getMarketplaceOffer('worker', row.id);
    const reputation = await workerReputation(row.id);
    workers.push({
      id:`discover-worker-${row.id}`,type:'worker',assetId:row.id,workerDefinitionId:row.id,name:row.name,tagline:row.tagline,description:row.responsibility,
      creatorName:row.creator_name,isOriginal:row.origin==='agentplace-original',category:row.category,networks:[],pricing:{type:offer.pricingModel==='free'?'free':'paid',label:priceLabel(offer.pricingModel,offer.priceCents),model:offer.pricingModel,amountCents:offer.priceCents},visibility:'public',
      authorityDefault:row.default_approval_boundary,sponsored:false,version:row.version,readiness:readiness.readiness,readinessReason:readiness.reason,
      requiredCapabilities:required,lastUpdated:row.updated_at.toISOString(),allowsCustomization:true,...reputation,
      ...(row.source_id?{forkSourceId:row.source_id}:{ } as object),...(row.source_name?{forkSourceName:row.source_name}:{ } as object),...(row.source_creator?{forkSourceCreator:row.source_creator}:{ } as object),
    });
  }

  const listingRows = await getDatabasePool().query<{
    id:string; asset_type:'workflow'|'capability'; asset_id:string; name:string; tagline:string; description:string; creator_name:string; category:string;
    visibility:'public'|'unlisted'; pricing_type:'free'|'paid'; pricing_label:string|null; sponsored:boolean; version:string; authority_default:string|null;
    networks:unknown; metadata:unknown; updated_at:Date;
  }>(`SELECT id,asset_type,asset_id,name,tagline,description,creator_name,category,visibility,pricing_type,pricing_label,sponsored,version,authority_default,networks,metadata,updated_at
    FROM marketplace_listing ml WHERE ml.retired_at IS NULL AND ml.visibility='public' AND ml.asset_type IN ('workflow','capability') AND NOT (ml.asset_type='capability' AND EXISTS(SELECT 1 FROM creator_capability cc WHERE cc.id=ml.asset_id AND cc.trust_status='quarantined')) ORDER BY ml.updated_at DESC`);
  const other:DiscoverItem[] = [];
  for (const row of listingRows.rows) {
    const meta = record(row.metadata);
    const offer = await getMarketplaceOffer(row.asset_type,row.asset_id);
    const status = typeof meta.readiness === 'string' && ['available','limited','preview','unavailable'].includes(meta.readiness) ? meta.readiness as DiscoverReadiness : 'preview';
    other.push({
      id:row.id,type:row.asset_type,assetId:row.asset_id,name:row.name,tagline:row.tagline,description:row.description,creatorName:row.creator_name,isOriginal:false,
      category:row.category,networks:strings(row.networks),pricing:{type:offer.pricingModel==='free'?'free':'paid',label:priceLabel(offer.pricingModel,offer.priceCents),model:offer.pricingModel,amountCents:offer.priceCents},visibility:row.visibility,
      ...(row.authority_default?{authorityDefault:row.authority_default}:{}),sponsored:row.sponsored,version:row.version,readiness:status,
      readinessReason:typeof meta.readinessReason==='string'?meta.readinessReason:'Creator asset is visible but not promoted into trusted AgentPlace routing.',
      requiredCapabilities:strings(meta.requiredCapabilities),lastUpdated:row.updated_at.toISOString(),allowsCustomization:true,
    });
  }
  return [...workers, ...other];
}

export async function createCreatorWorker(ownerUserId: string, creatorName: string, input: CreatorWorkerDraft): Promise<CreatorAssetRecord> {
  const draft = validateCreatorWorkerDraft(input);
  const definitionId = id('cw');
  const versionId = id('cwv');
  await withTransaction(async (client) => {
    await client.query(`INSERT INTO worker_definition(id,slug,origin,creator_user_id,creator_name,name,tagline,responsibility,category,publication_status,trust_status)
      VALUES($1,$2,'custom',$3,$4,$5,$6,$7,$8,'draft','unverified')`, [definitionId,slugify(draft.name),ownerUserId,creatorName,draft.name,draft.tagline,draft.responsibility,draft.category]);
    await client.query(`INSERT INTO worker_version(id,worker_definition_id,version,instructions,default_autonomy,capability_requirements)
      VALUES($1,$2,'0.1.0',$3,'research-recommend',$4::jsonb)`, [versionId,definitionId,JSON.stringify({method:draft.method,expertise:draft.expertise??[],collaborators:draft.collaborators??[],networks:draft.networks}),JSON.stringify(draft.capabilityRequirements)]);
    await client.query(`INSERT INTO job_contract(worker_version_id,mission,responsibilities,anti_jobs,expected_outputs,success_conditions,default_approval_boundary,default_capability_requirements)
      VALUES($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6::jsonb,$7,$8::jsonb)`, [versionId,draft.mission,JSON.stringify(draft.responsibilities),JSON.stringify(draft.antiJobs),JSON.stringify(draft.expectedOutputs),JSON.stringify(draft.successConditions),draft.authorityDefault,JSON.stringify(draft.capabilityRequirements)]);
    for (const capabilityId of draft.capabilityRequirements) {
      await client.query(`INSERT INTO worker_capability_route(worker_version_id,canonical_capability_id,suitability)
        SELECT $1,id,'primary' FROM canonical_capability WHERE id=$2 AND effect='read' ON CONFLICT DO NOTHING`, [versionId,capabilityId]);
    }
    if (draft.lineage) {
      await client.query(`INSERT INTO creator_lineage(child_type,child_id,source_type,source_id,source_version_id,source_name,source_creator)
        VALUES('worker',$1,$2,$3,$4,$5,$6)`, [definitionId,draft.lineage.sourceType,draft.lineage.sourceId,draft.lineage.sourceVersionId??null,draft.lineage.sourceName,draft.lineage.sourceCreator]);
    }
  });
  return {id:definitionId,type:'worker',visibility:'draft',name:draft.name,version:'0.1.0',versionId,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),worker:draft,...(draft.lineage?{lineage:draft.lineage}:{})};
}

export async function createCreatorWorkflow(ownerUserId:string,input:CreatorWorkflowDraft):Promise<CreatorAssetRecord>{
  const draft=validateWorkflowDraft(input); const definitionId=id('wf'); const versionId=id('wfv');
  await withTransaction(async (client) => {
    await client.query(`INSERT INTO workflow_definition(id,creator_user_id,name,purpose) VALUES($1,$2,$3,$4)`,[definitionId,ownerUserId,draft.name,draft.purpose]);
    await client.query(`INSERT INTO workflow_version(id,workflow_definition_id,version,inputs,steps,conditions,outputs,required_capabilities,safety_boundaries,compatible_workers)
      VALUES($1,$2,'0.1.0',$3::jsonb,$4::jsonb,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb)`,[versionId,definitionId,JSON.stringify(draft.inputs),JSON.stringify(draft.steps),JSON.stringify(draft.conditions),JSON.stringify(draft.outputs),JSON.stringify(draft.requiredCapabilities),JSON.stringify(draft.safetyBoundaries),JSON.stringify(draft.compatibleWorkers)]);
  });
  return {id:definitionId,type:'workflow',visibility:'draft',name:draft.name,version:'0.1.0',versionId,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),workflow:draft};
}

export async function createNewWorkflowVersion(ownerUserId:string,definitionId:string,input:CreatorWorkflowDraft):Promise<CreatorAssetRecord>{
  const draft=validateWorkflowDraft(input);
  const current=await getDatabasePool().query<{version:string}>(`SELECT v.version FROM workflow_definition d JOIN LATERAL(SELECT version FROM workflow_version WHERE workflow_definition_id=d.id AND retired_at IS NULL ORDER BY released_at DESC LIMIT 1)v ON true WHERE d.id=$1 AND d.creator_user_id=$2`,[definitionId,ownerUserId]);
  const row=current.rows[0]; if(!row)throw new Error('CREATOR_WORKFLOW_NOT_FOUND');
  const version=nextVersion(row.version); const versionId=id('wfv');
  await withTransaction(async(client)=>{
    await client.query(`INSERT INTO workflow_version(id,workflow_definition_id,version,inputs,steps,conditions,outputs,required_capabilities,safety_boundaries,compatible_workers)
      VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb)`,[versionId,definitionId,version,JSON.stringify(draft.inputs),JSON.stringify(draft.steps),JSON.stringify(draft.conditions),JSON.stringify(draft.outputs),JSON.stringify(draft.requiredCapabilities),JSON.stringify(draft.safetyBoundaries),JSON.stringify(draft.compatibleWorkers)]);
    await client.query(`UPDATE workflow_definition SET name=$3,purpose=$4,publication_status='draft',updated_at=now() WHERE id=$1 AND creator_user_id=$2`,[definitionId,ownerUserId,draft.name,draft.purpose]);
  });
  return {id:definitionId,type:'workflow',visibility:'draft',name:draft.name,version,versionId,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),workflow:draft};
}

export async function createCapabilityImport(ownerUserId:string,input:CapabilityImportDraft):Promise<CreatorAssetRecord>{
  const draft=validateCapabilityImport(input); const capabilityId=id('cc'); const versionId=id('ccv');
  const digest=createHash('sha256').update(JSON.stringify(draft)).digest('hex');
  await withTransaction(async(client)=>{
    await client.query(`INSERT INTO creator_capability(id,creator_user_id,name,import_type,endpoint,provider) VALUES($1,$2,$3,$4,$5,$6)`,[capabilityId,ownerUserId,draft.name,draft.importType,draft.endpoint??null,draft.provider??null]);
    await client.query(`INSERT INTO creator_capability_version(id,creator_capability_id,version,source_digest,source_metadata) VALUES($1,$2,$3,$4,$5::jsonb)`,[versionId,capabilityId,draft.version??'0.1.0',digest,JSON.stringify(draft.sourceMetadata??{})]);
    for(const operation of draft.operations){
      await client.query(`INSERT INTO creator_capability_operation(id,creator_capability_version_id,original_operation,canonical_capability_id,classification,description,input_schema,output_schema,runtime_eligibility)
        VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9)`,[id('cco'),versionId,operation.original,operation.canonical??null,operation.classification,operation.description,JSON.stringify(operation.inputSchema??{}),JSON.stringify(operation.outputSchema??{}),runtimeEligibilityForImportedOperation(operation.classification,draft.endpoint)]);
    }
  });
  return {id:capabilityId,type:'capability',visibility:'draft',name:draft.name,version:draft.version??'0.1.0',versionId,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),capability:draft};
}

export async function listCreatorAssets(ownerUserId:string):Promise<CreatorAssetRecord[]>{
  const workers=await getDatabasePool().query<any>(`SELECT d.id,d.name,d.tagline,d.responsibility,d.category,d.publication_status,d.created_at,d.updated_at,v.id AS version_id,v.version,v.instructions,v.capability_requirements,c.*,
    l.source_type,l.source_id,l.source_version_id,l.source_name,l.source_creator,
    s.draft_snapshot->>'name' AS builder_draft_name
    FROM worker_definition d JOIN LATERAL(SELECT * FROM worker_version WHERE worker_definition_id=d.id AND retired_at IS NULL ORDER BY released_at DESC,id DESC LIMIT 1)v ON true
    JOIN job_contract c ON c.worker_version_id=v.id LEFT JOIN creator_lineage l ON l.child_type='worker' AND l.child_id=d.id
    LEFT JOIN creator_builder_session s ON s.worker_definition_id=d.id AND s.owner_user_id=d.creator_user_id
    WHERE d.creator_user_id=$1 ORDER BY d.updated_at DESC`,[ownerUserId]);
  const versionRows=await getDatabasePool().query<{worker_definition_id:string;version_id:string;version:string;released_at:Date}>(`SELECT v.worker_definition_id,v.id AS version_id,v.version,v.released_at
    FROM worker_version v JOIN worker_definition d ON d.id=v.worker_definition_id
    WHERE d.creator_user_id=$1 AND v.retired_at IS NULL ORDER BY v.worker_definition_id,v.released_at DESC,v.id DESC`,[ownerUserId]);
  const versionHistoryByWorker=new Map<string,Array<{versionId:string;version:string;releasedAt:string}>>();
  for(const versionRow of versionRows.rows){
    const history=versionHistoryByWorker.get(versionRow.worker_definition_id)??[];
    history.push({versionId:versionRow.version_id,version:versionRow.version,releasedAt:versionRow.released_at.toISOString()});
    versionHistoryByWorker.set(versionRow.worker_definition_id,history);
  }
  const workerAssets=workers.rows.map((row:any):CreatorAssetRecord=>{const instructions=record(row.instructions); const lineage=row.source_id?{sourceType:row.source_type,sourceId:row.source_id,sourceVersionId:row.source_version_id??undefined,sourceName:row.source_name,sourceCreator:row.source_creator}:undefined; return {
    id:row.id,type:'worker',visibility:row.publication_status,name:row.name,...(row.publication_status==='draft'&&typeof row.builder_draft_name==='string'&&row.builder_draft_name.trim()&&row.builder_draft_name!=='Untitled Creator Worker'?{draftDisplayName:row.builder_draft_name}:{}),version:row.version,versionId:row.version_id,versionHistory:versionHistoryByWorker.get(row.id)??[],createdAt:row.created_at.toISOString(),updatedAt:row.updated_at.toISOString(),
    worker:{name:row.name,tagline:row.tagline,responsibility:row.responsibility,category:row.category,mission:row.mission,responsibilities:strings(row.responsibilities),antiJobs:strings(row.anti_jobs),expectedOutputs:strings(row.expected_outputs),successConditions:strings(row.success_conditions),method:strings(instructions.method),...(Array.isArray(instructions.expertise)&&instructions.expertise.length?{expertise:instructions.expertise as NonNullable<CreatorWorkerDraft['expertise']>}:{}),capabilityRequirements:strings(row.capability_requirements),networks:strings(instructions.networks),authorityDefault:row.default_approval_boundary,collaborators:Array.isArray(instructions.collaborators)?instructions.collaborators as NonNullable<CreatorWorkerDraft['collaborators']>:[],...(lineage?{lineage}:{})},...(lineage?{lineage}:{})};});
  const workflows=await getDatabasePool().query<any>(`SELECT d.*,v.id AS version_id,v.version,v.inputs,v.steps,v.conditions,v.outputs,v.required_capabilities,v.safety_boundaries,v.compatible_workers FROM workflow_definition d JOIN LATERAL(SELECT * FROM workflow_version WHERE workflow_definition_id=d.id AND retired_at IS NULL ORDER BY released_at DESC LIMIT 1)v ON true WHERE d.creator_user_id=$1 ORDER BY d.updated_at DESC`,[ownerUserId]);
  const workflowAssets=workflows.rows.map((row:any):CreatorAssetRecord=>({id:row.id,type:'workflow',visibility:row.publication_status,name:row.name,version:row.version,versionId:row.version_id,createdAt:row.created_at.toISOString(),updatedAt:row.updated_at.toISOString(),workflow:{name:row.name,purpose:row.purpose,inputs:strings(row.inputs),steps:strings(row.steps),conditions:strings(row.conditions),outputs:strings(row.outputs),requiredCapabilities:strings(row.required_capabilities),safetyBoundaries:strings(row.safety_boundaries),compatibleWorkers:strings(row.compatible_workers)}}));
  const capabilities=await getDatabasePool().query<any>(`SELECT c.*,v.id AS version_id,v.version,v.source_metadata,jsonb_agg(jsonb_build_object('original',o.original_operation,'canonical',o.canonical_capability_id,'classification',o.classification,'description',o.description,'inputSchema',o.input_schema,'outputSchema',o.output_schema) ORDER BY o.original_operation) AS operations FROM creator_capability c JOIN LATERAL(SELECT * FROM creator_capability_version WHERE creator_capability_id=c.id AND retired_at IS NULL ORDER BY released_at DESC LIMIT 1)v ON true LEFT JOIN creator_capability_operation o ON o.creator_capability_version_id=v.id WHERE c.creator_user_id=$1 GROUP BY c.id,v.id,v.version,v.source_metadata ORDER BY c.updated_at DESC`,[ownerUserId]);
  const capabilityAssets=capabilities.rows.map((row:any):CreatorAssetRecord=>({id:row.id,type:'capability',visibility:row.publication_status,name:row.name,version:row.version,versionId:row.version_id,createdAt:row.created_at.toISOString(),updatedAt:row.updated_at.toISOString(),capability:{name:row.name,importType:row.import_type,endpoint:row.endpoint??undefined,provider:row.provider??undefined,version:row.version,operations:Array.isArray(row.operations)?row.operations:[],sourceMetadata:record(row.source_metadata)}}));
  const assets=[...workerAssets,...workflowAssets,...capabilityAssets].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  return Promise.all(assets.map(async(asset)=>{const offer=await getMarketplaceOffer(asset.type,asset.id);return {...asset,pricing:{model:offer.pricingModel,amountCents:offer.priceCents,label:priceLabel(offer.pricingModel,offer.priceCents)}};}));
}

export async function publishCreatorAsset(ownerUserId:string,creatorName:string,type:DiscoverAssetType,assetId:string,visibility:'private'|'unlisted'|'published'):Promise<void>{
  const table=type==='worker'?'worker_definition':type==='workflow'?'workflow_definition':'creator_capability';
  const status=visibility;
  const ownerColumn=type==='worker'?'creator_user_id':'creator_user_id';
  const updated=await getDatabasePool().query(`UPDATE ${table} SET publication_status=$3,updated_at=now() WHERE id=$1 AND ${ownerColumn}=$2 RETURNING id`,[assetId,ownerUserId,status]);
  if(!updated.rowCount) throw new Error('CREATOR_ASSET_NOT_FOUND');
  if(visibility==='private'){await getDatabasePool().query(`UPDATE marketplace_listing SET retired_at=now(),updated_at=now() WHERE asset_type=$1 AND asset_id=$2`,[type,assetId]);return;}
  if(type==='worker') return; // Worker Discover is projected directly from canonical Worker tables.
  const assets=await listCreatorAssets(ownerUserId); const asset=assets.find((item)=>item.id===assetId&&item.type===type); if(!asset)throw new Error('CREATOR_ASSET_NOT_FOUND');
  const draft=asset.workflow??asset.capability; const description=asset.workflow?.purpose??`Imported ${asset.capability?.importType.toUpperCase()} capability`; const category=type==='workflow'?'Workflows':'For Builders';
  const metadata=type==='workflow'?{readiness:'preview',readinessReason:'Workflow is published; runtime support depends on its required capabilities.',requiredCapabilities:asset.workflow?.requiredCapabilities??[]}:{readiness:'preview',readinessReason:'Creator-imported capabilities are isolated from trusted production routing.',requiredCapabilities:[]};
  const offer=await getMarketplaceOffer(type,assetId);
  await getDatabasePool().query(`INSERT INTO marketplace_listing(id,asset_type,asset_id,creator_user_id,creator_name,name,tagline,description,category,visibility,pricing_type,pricing_label,version,authority_default,metadata)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)
    ON CONFLICT(asset_type,asset_id) DO UPDATE SET creator_name=EXCLUDED.creator_name,name=EXCLUDED.name,tagline=EXCLUDED.tagline,description=EXCLUDED.description,visibility=EXCLUDED.visibility,version=EXCLUDED.version,metadata=EXCLUDED.metadata,retired_at=NULL,updated_at=now()`,
    [`discover-${type}-${assetId}`,type,assetId,ownerUserId,creatorName,asset.name,type==='workflow'?'Reusable AgentPlace workflow':'Creator-imported capability',description,category,visibility==='published'?'public':'unlisted',offer.pricingModel==='free'?'free':'paid',priceLabel(offer.pricingModel,offer.priceCents),asset.version,type==='workflow'?'No authority granted by workflow':'Imported capability grants no authority',JSON.stringify(metadata)]);
  void draft;
}

export async function forkWorker(ownerUserId:string,creatorName:string,sourceDefinitionId:string):Promise<CreatorAssetRecord>{
  const source=await getDatabasePool().query<any>(`SELECT d.*,v.id AS version_id,v.version,v.instructions,v.capability_requirements,c.* FROM worker_definition d JOIN LATERAL(SELECT * FROM worker_version WHERE worker_definition_id=d.id AND retired_at IS NULL ORDER BY released_at DESC LIMIT 1)v ON true JOIN job_contract c ON c.worker_version_id=v.id WHERE d.id=$1 AND d.publication_status IN ('published','unlisted')`,[sourceDefinitionId]);
  const row=source.rows[0]; if(!row)throw new Error('SOURCE_WORKER_NOT_FOUND'); const instructions=record(row.instructions);
  return createCreatorWorker(ownerUserId,creatorName,{name:`${row.name} Copy`,tagline:row.tagline,responsibility:row.responsibility,category:row.category,mission:row.mission,responsibilities:strings(row.responsibilities),antiJobs:strings(row.anti_jobs),expectedOutputs:strings(row.expected_outputs),successConditions:strings(row.success_conditions),method:strings(instructions.method),...(Array.isArray(instructions.expertise)&&instructions.expertise.length?{expertise:instructions.expertise as NonNullable<CreatorWorkerDraft['expertise']>}:{}),capabilityRequirements:strings(row.capability_requirements),networks:strings(instructions.networks),authorityDefault:'Research & recommend only · No wallet authority',collaborators:[],lineage:{sourceType:'worker',sourceId:row.id,sourceVersionId:row.version_id,sourceName:row.name,sourceCreator:row.creator_name}});
}

export async function createNewWorkerVersion(ownerUserId:string,definitionId:string,input:CreatorWorkerDraft):Promise<CreatorAssetRecord>{
  const draft=validateCreatorWorkerDraft(input); const current=await getDatabasePool().query<{version:string}>(`SELECT v.version FROM worker_definition d JOIN LATERAL(SELECT version FROM worker_version WHERE worker_definition_id=d.id AND retired_at IS NULL ORDER BY released_at DESC LIMIT 1)v ON true WHERE d.id=$1 AND d.creator_user_id=$2`,[definitionId,ownerUserId]);
  const worker=current.rows[0]; if(!worker)throw new Error('CREATOR_WORKER_NOT_FOUND'); const version=nextVersion(worker.version); const versionId=id('cwv');
  await withTransaction(async(client)=>{
    // Serialize selection changes against release snapshot; the existing
    // creator version flow already chooses its version outside the lock.
    await client.query(`SELECT id FROM worker_definition WHERE id=$1 AND creator_user_id=$2 FOR UPDATE`,[definitionId,ownerUserId]);
    await client.query(`INSERT INTO worker_version(id,worker_definition_id,version,instructions,default_autonomy,capability_requirements) VALUES($1,$2,$3,$4,'research-recommend',$5::jsonb)`,[versionId,definitionId,version,JSON.stringify({method:draft.method,expertise:draft.expertise??[],collaborators:draft.collaborators??[],networks:draft.networks}),JSON.stringify(draft.capabilityRequirements)]);
    await client.query(`INSERT INTO job_contract(worker_version_id,mission,responsibilities,anti_jobs,expected_outputs,success_conditions,default_approval_boundary,default_capability_requirements) VALUES($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6::jsonb,$7,$8::jsonb)`,[versionId,draft.mission,JSON.stringify(draft.responsibilities),JSON.stringify(draft.antiJobs),JSON.stringify(draft.expectedOutputs),JSON.stringify(draft.successConditions),draft.authorityDefault,JSON.stringify(draft.capabilityRequirements)]);
    for(const capabilityId of draft.capabilityRequirements)await client.query(`INSERT INTO worker_capability_route(worker_version_id,canonical_capability_id,suitability) SELECT $1,id,'primary' FROM canonical_capability WHERE id=$2 AND effect='read' ON CONFLICT DO NOTHING`,[versionId,capabilityId]);
    // Version-bound read-only reference data: immutable release-time snapshot.
    await client.query(`INSERT INTO creator_knowledge_version_binding(worker_version_id,document_id,content_sha256)
      SELECT $1,s.document_id,d.content_sha256 FROM creator_knowledge_selection s
      JOIN creator_knowledge_document d ON d.id=s.document_id AND d.owner_user_id=s.owner_user_id AND d.worker_definition_id=s.worker_definition_id
      WHERE s.owner_user_id=$2 AND s.worker_definition_id=$3`,[versionId,ownerUserId,definitionId]);
    await client.query(`UPDATE worker_definition SET name=$3,tagline=$4,responsibility=$5,category=$6,publication_status='draft',updated_at=now() WHERE id=$1 AND creator_user_id=$2`,[definitionId,ownerUserId,draft.name,draft.tagline,draft.responsibility,draft.category]);
  });
  const updated=(await listCreatorAssets(ownerUserId)).find((item)=>item.type==='worker'&&item.id===definitionId);
  if(!updated)throw new Error('CREATOR_WORKER_NOT_FOUND_AFTER_VERSION_CREATE');
  return {...updated,visibility:'draft'};
}


export interface CreatorBuilderMessageRecord {
  id: string;
  role: 'user' | 'builder';
  content: string;
}

export interface CreatorBuilderSessionRecord {
  workerId: string;
  step: string;
  teachMode: boolean;
  testJobId?: string;
  draft: CreatorWorkerDraft;
  messages: CreatorBuilderMessageRecord[];
  updatedAt: string;
  activeRevisionNo?: number;
}

export interface SaveCreatorBuilderSessionInput {
  step: string;
  teachMode: boolean;
  testJobId?: string;
  draft: CreatorWorkerDraft;
  messages: CreatorBuilderMessageRecord[];
  /** Optional optimistic concurrency token obtained from the last saved session. */
  expectedRevisionNo?: number;
}

const CREATOR_BUILDER_STEPS = new Set([
  'idle','initial-response','collaborators-added','teach-prompt','teach-response','testing','runtime-test-launched','editing','private-saved','public-saved'
]);

function validateBuilderStep(value: string): string {
  if (!CREATOR_BUILDER_STEPS.has(value)) throw new Error('INVALID_CREATOR_BUILDER_STEP');
  return value;
}

function validateBuilderMessages(messages: CreatorBuilderMessageRecord[]): CreatorBuilderMessageRecord[] {
  if (!Array.isArray(messages) || messages.length > 500) throw new Error('INVALID_CREATOR_BUILDER_MESSAGES');
  return messages.map((message) => {
    if (!message || (message.role !== 'user' && message.role !== 'builder')) throw new Error('INVALID_CREATOR_BUILDER_MESSAGE_ROLE');
    const content = typeof message.content === 'string' ? message.content.trim() : '';
    if (!content || content.length > 12000) throw new Error('INVALID_CREATOR_BUILDER_MESSAGE_CONTENT');
    const messageId = typeof message.id === 'string' && message.id.length > 0 && message.id.length <= 160 ? message.id : id('cbm');
    return { id: messageId, role: message.role, content };
  });
}

export async function getCreatorBuilderSession(ownerUserId: string, workerId: string): Promise<CreatorBuilderSessionRecord | null> {
  const session = await getDatabasePool().query<{id:string;step:string;teach_mode:boolean;test_job_id:string|null;draft_snapshot:unknown;active_revision_no:number|null;updated_at:Date}>(`
    SELECT s.id,s.step,s.teach_mode,s.test_job_id,s.draft_snapshot,s.active_revision_no,s.updated_at
    FROM creator_builder_session s
    JOIN worker_definition d ON d.id=s.worker_definition_id
    WHERE s.owner_user_id=$1 AND s.worker_definition_id=$2 AND d.creator_user_id=$1
    LIMIT 1`, [ownerUserId, workerId]);
  const row = session.rows[0];
  if (!row) return null;
  const draft = validateCreatorWorkerDraft(row.draft_snapshot as CreatorWorkerDraft);
  const messages = await getDatabasePool().query<{id:string;role:'user'|'builder';content:string}>(`
    SELECT id,role,content FROM creator_builder_message WHERE session_id=$1 ORDER BY ordinal ASC`, [row.id]);
  return {
    workerId,
    step: validateBuilderStep(row.step),
    teachMode: row.teach_mode,
    ...(row.test_job_id ? { testJobId: row.test_job_id } : {}),
    draft,
    messages: messages.rows,
    updatedAt: row.updated_at.toISOString(),
    ...(row.active_revision_no===null?{}:{activeRevisionNo:row.active_revision_no}),
  };
}

export interface CreatorExpertiseHistoryItem {
  revisionNo: number;
  parentRevisionNo: number | null;
  sourceTurnId?: string;
  createdAt: string;
  counts: { rules: number; exceptions: number; examples: number; evidence: number };
}

/** Version history comes from the existing immutable, owner-scoped Builder revisions. */
export async function listCreatorExpertiseHistory(ownerUserId:string,workerId:string):Promise<CreatorExpertiseHistoryItem[]> {
  const result=await getDatabasePool().query<{revision_no:number;parent_revision_no:number|null;source_turn_id:string|null;draft_snapshot:unknown;created_at:Date}>(`
    SELECT r.revision_no,r.parent_revision_no,r.source_turn_id,r.draft_snapshot,r.created_at
    FROM creator_builder_revision r
    JOIN creator_builder_session s ON s.id=r.session_id
    JOIN worker_definition d ON d.id=s.worker_definition_id
    WHERE s.owner_user_id=$1 AND s.worker_definition_id=$2 AND d.creator_user_id=$1
    ORDER BY r.revision_no DESC LIMIT 20`,[ownerUserId,workerId]);
  return result.rows.map((row)=>{
    const draft=row.draft_snapshot as Partial<CreatorWorkerDraft>|null;
    const entries=Array.isArray(draft?.expertise)?draft.expertise:(Array.isArray(draft?.method)?draft.method.map((text)=>({kind:/^\[Exception\]/i.test(text)?'exception':/^\[Example\]/i.test(text)?'example':/^\[Evidence\]/i.test(text)?'evidence':'rule'})):[]);
    return {revisionNo:row.revision_no,parentRevisionNo:row.parent_revision_no,
      ...(row.source_turn_id?{sourceTurnId:row.source_turn_id}:{}),createdAt:row.created_at.toISOString(),
      counts:{rules:entries.filter((entry)=>entry.kind==='rule').length,exceptions:entries.filter((entry)=>entry.kind==='exception').length,
        examples:entries.filter((entry)=>entry.kind==='example').length,evidence:entries.filter((entry)=>entry.kind==='evidence').length}};
  });
}

export async function saveCreatorBuilderSession(ownerUserId: string, workerId: string, input: SaveCreatorBuilderSessionInput): Promise<CreatorBuilderSessionRecord> {
  const draft = validateCreatorWorkerDraft(input.draft);
  const step = validateBuilderStep(input.step);
  const messages = validateBuilderMessages(input.messages);
  const testJobId = input.testJobId && input.testJobId.length <= 160 ? input.testJobId : null;
  const sessionId = `cbs_${createHash('sha256').update(`${ownerUserId}:${workerId}`).digest('hex').slice(0,32)}`;
  await withTransaction(async (client) => {
    const owner = await client.query(`SELECT id FROM worker_definition WHERE id=$1 AND creator_user_id=$2`, [workerId, ownerUserId]);
    if (!owner.rowCount) throw new Error('CREATOR_WORKER_NOT_FOUND');
    const currentSession=await client.query<{id:string;active_revision_no:number|null}>(
      `SELECT id,active_revision_no FROM creator_builder_session WHERE owner_user_id=$1 AND worker_definition_id=$2 FOR UPDATE`,[ownerUserId,workerId]);
    if(input.expectedRevisionNo!==undefined && currentSession.rows[0]?.active_revision_no!==input.expectedRevisionNo){
      throw new Error('CREATOR_BUILDER_STALE_DRAFT');
    }
    const savedSession = await client.query<{id:string}>(`INSERT INTO creator_builder_session(id,owner_user_id,worker_definition_id,step,teach_mode,test_job_id,draft_snapshot)
      VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)
      ON CONFLICT(owner_user_id,worker_definition_id) DO UPDATE SET step=EXCLUDED.step,teach_mode=EXCLUDED.teach_mode,test_job_id=EXCLUDED.test_job_id,draft_snapshot=EXCLUDED.draft_snapshot,updated_at=now()
      RETURNING id`,
      [sessionId, ownerUserId, workerId, step, Boolean(input.teachMode), testJobId, JSON.stringify(draft)]);
    const actualSessionId = savedSession.rows[0]?.id;
    if (!actualSessionId) throw new Error('CREATOR_BUILDER_SESSION_SAVE_FAILED');
    const activeResult=await client.query<{active_revision_no:number|null}>(`SELECT active_revision_no FROM creator_builder_session WHERE id=$1 FOR UPDATE`,[actualSessionId]);
    let activeRevision=activeResult.rows[0]?.active_revision_no??null;
    if(activeRevision===null){
      const maxRevision=await client.query<{max:number|null}>(`SELECT MAX(revision_no)::int AS max FROM creator_builder_revision WHERE session_id=$1`,[actualSessionId]);
      const revisionNo=(maxRevision.rows[0]?.max??-1)+1;
      await client.query(`INSERT INTO creator_builder_revision(id,session_id,revision_no,parent_revision_no,draft_snapshot) VALUES($1,$2,$3,NULL,$4::jsonb)`,[id('cbr'),actualSessionId,revisionNo,JSON.stringify(draft)]);
      activeRevision=revisionNo;
      await client.query(`UPDATE creator_builder_session SET active_revision_no=$2 WHERE id=$1`,[actualSessionId,activeRevision]);
    }else{
      const activeDraft=await client.query<{draft_snapshot:unknown}>(`SELECT draft_snapshot FROM creator_builder_revision WHERE session_id=$1 AND revision_no=$2`,[actualSessionId,activeRevision]);
      const snapshot=activeDraft.rows[0]?.draft_snapshot;
      if(snapshot&&stableJson(snapshot)!==stableJson(draft)){
        const maxRevision=await client.query<{max:number|null}>(`SELECT MAX(revision_no)::int AS max FROM creator_builder_revision WHERE session_id=$1`,[actualSessionId]);
        const revisionNo=(maxRevision.rows[0]?.max??-1)+1;
        await client.query(`INSERT INTO creator_builder_revision(id,session_id,revision_no,parent_revision_no,draft_snapshot) VALUES($1,$2,$3,$4,$5::jsonb)`,[id('cbr'),actualSessionId,revisionNo,activeRevision,JSON.stringify(draft)]);
        activeRevision=revisionNo;
        await client.query(`UPDATE creator_builder_session SET active_revision_no=$2 WHERE id=$1`,[actualSessionId,activeRevision]);
      }
    }
    await client.query(`DELETE FROM creator_builder_message WHERE session_id=$1`, [actualSessionId]);
    for (let ordinal = 0; ordinal < messages.length; ordinal += 1) {
      const message = messages[ordinal]!;
      await client.query(`INSERT INTO creator_builder_message(id,session_id,ordinal,role,content) VALUES($1,$2,$3,$4,$5)`,
        [message.id, actualSessionId, ordinal, message.role, message.content]);
    }
  });
  const saved = await getCreatorBuilderSession(ownerUserId, workerId);
  if (!saved) throw new Error('CREATOR_BUILDER_SESSION_SAVE_FAILED');
  return saved;
}



export interface CreatorWorkflowBuilderMessageRecord {
  id: string;
  role: 'user' | 'studio';
  content: string;
}

export interface SaveCreatorWorkflowBuilderSessionInput {
  step: string;
  draft: CreatorWorkflowDraft;
  messages: CreatorWorkflowBuilderMessageRecord[];
}

export interface CreatorWorkflowBuilderSessionRecord {
  workflowId: string;
  step: string;
  draft: CreatorWorkflowDraft;
  messages: CreatorWorkflowBuilderMessageRecord[];
  updatedAt: string;
}

const CREATOR_WORKFLOW_BUILDER_STEPS = new Set(['idle','draft-formed','tested','saved']);

function validateWorkflowBuilderStep(value: string): string {
  if (!CREATOR_WORKFLOW_BUILDER_STEPS.has(value)) throw new Error('INVALID_CREATOR_WORKFLOW_BUILDER_STEP');
  return value;
}

function validateWorkflowBuilderMessages(messages: CreatorWorkflowBuilderMessageRecord[]): CreatorWorkflowBuilderMessageRecord[] {
  if (!Array.isArray(messages) || messages.length > 500) throw new Error('INVALID_CREATOR_WORKFLOW_BUILDER_MESSAGES');
  return messages.map((message) => {
    if (!message || (message.role !== 'user' && message.role !== 'studio')) throw new Error('INVALID_CREATOR_WORKFLOW_BUILDER_MESSAGE_ROLE');
    const content = typeof message.content === 'string' ? message.content.trim() : '';
    if (!content || content.length > 12000) throw new Error('INVALID_CREATOR_WORKFLOW_BUILDER_MESSAGE_CONTENT');
    const messageId = typeof message.id === 'string' && message.id.length > 0 && message.id.length <= 160 ? message.id : id('cwm');
    return { id: messageId, role: message.role, content };
  });
}

export async function getCreatorWorkflowBuilderSession(ownerUserId: string, workflowId: string): Promise<CreatorWorkflowBuilderSessionRecord | null> {
  const session = await getDatabasePool().query<{id:string;step:string;draft_snapshot:unknown;updated_at:Date}>(`
    SELECT s.id,s.step,s.draft_snapshot,s.updated_at
    FROM creator_workflow_builder_session s
    JOIN workflow_definition d ON d.id=s.workflow_definition_id
    WHERE s.owner_user_id=$1 AND s.workflow_definition_id=$2 AND d.creator_user_id=$1
    LIMIT 1`, [ownerUserId, workflowId]);
  const row = session.rows[0];
  if (!row) return null;
  const draft = validateWorkflowDraft(row.draft_snapshot as CreatorWorkflowDraft);
  const messages = await getDatabasePool().query<{id:string;role:'user'|'studio';content:string}>(`
    SELECT id,role,content FROM creator_workflow_builder_message WHERE session_id=$1 ORDER BY ordinal ASC`, [row.id]);
  return {
    workflowId,
    step: validateWorkflowBuilderStep(row.step),
    draft,
    messages: messages.rows,
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function saveCreatorWorkflowBuilderSession(ownerUserId: string, workflowId: string, input: SaveCreatorWorkflowBuilderSessionInput): Promise<CreatorWorkflowBuilderSessionRecord> {
  const draft = validateWorkflowDraft(input.draft);
  const step = validateWorkflowBuilderStep(input.step);
  const messages = validateWorkflowBuilderMessages(input.messages);
  const sessionId = `cwbs_${createHash('sha256').update(`${ownerUserId}:${workflowId}`).digest('hex').slice(0,32)}`;
  await withTransaction(async (client) => {
    const owner = await client.query(`SELECT id FROM workflow_definition WHERE id=$1 AND creator_user_id=$2`, [workflowId, ownerUserId]);
    if (!owner.rowCount) throw new Error('CREATOR_WORKFLOW_NOT_FOUND');
    const savedSession = await client.query<{id:string}>(`INSERT INTO creator_workflow_builder_session(id,owner_user_id,workflow_definition_id,step,draft_snapshot)
      VALUES($1,$2,$3,$4,$5::jsonb)
      ON CONFLICT(owner_user_id,workflow_definition_id) DO UPDATE SET step=EXCLUDED.step,draft_snapshot=EXCLUDED.draft_snapshot,updated_at=now()
      RETURNING id`, [sessionId, ownerUserId, workflowId, step, JSON.stringify(draft)]);
    const actualSessionId = savedSession.rows[0]?.id;
    if (!actualSessionId) throw new Error('CREATOR_WORKFLOW_BUILDER_SESSION_SAVE_FAILED');
    await client.query(`DELETE FROM creator_workflow_builder_message WHERE session_id=$1`, [actualSessionId]);
    for (let ordinal = 0; ordinal < messages.length; ordinal += 1) {
      const message = messages[ordinal]!;
      await client.query(`INSERT INTO creator_workflow_builder_message(id,session_id,ordinal,role,content) VALUES($1,$2,$3,$4,$5)`,
        [message.id, actualSessionId, ordinal, message.role, message.content]);
    }
  });
  const saved = await getCreatorWorkflowBuilderSession(ownerUserId, workflowId);
  if (!saved) throw new Error('CREATOR_WORKFLOW_BUILDER_SESSION_SAVE_FAILED');
  return saved;
}


export interface RecordCreatorBuilderTurnInput {
  sourceMessage: string;
  intent: CreatorBuilderIntent;
  provider?: string;
  model?: string;
  inputHash?: string;
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd: number;
  beforeDraft: CreatorWorkerDraft;
  afterDraft: CreatorWorkerDraft;
  appliedOperations: CreatorBuilderOperation[];
  rejectedOperations: Array<{operation: CreatorBuilderOperation; reason: string}>;
}

export interface CreatorBuilderTurnRecord {
  turnId: string;
  activeRevisionNo?: number;
}

function builderSessionId(ownerUserId: string, workerId: string): string {
  return `cbs_${createHash('sha256').update(`${ownerUserId}:${workerId}`).digest('hex').slice(0,32)}`;
}

export async function recordCreatorBuilderTurn(ownerUserId: string, workerId: string, input: RecordCreatorBuilderTurnInput): Promise<CreatorBuilderTurnRecord> {
  const beforeDraft=validateCreatorWorkerDraft(input.beforeDraft);
  const afterDraft=validateCreatorWorkerDraft(input.afterDraft);
  const sourceMessage=input.sourceMessage.trim();
  if(!sourceMessage||sourceMessage.length>8000)throw new Error('INVALID_CREATOR_BUILDER_SOURCE_MESSAGE');
  const sessionId=builderSessionId(ownerUserId,workerId);
  let result:CreatorBuilderTurnRecord={turnId:''};
  await withTransaction(async(client)=>{
    const owner=await client.query(`SELECT id FROM worker_definition WHERE id=$1 AND creator_user_id=$2`,[workerId,ownerUserId]);
    if(!owner.rowCount)throw new Error('CREATOR_WORKER_NOT_FOUND');
    await client.query(`INSERT INTO creator_builder_session(id,owner_user_id,worker_definition_id,step,teach_mode,draft_snapshot)
      VALUES($1,$2,$3,'editing',false,$4::jsonb) ON CONFLICT(owner_user_id,worker_definition_id) DO NOTHING`,
      [sessionId,ownerUserId,workerId,JSON.stringify(beforeDraft)]);
    const session=await client.query<{id:string;active_revision_no:number|null}>(`SELECT id,active_revision_no FROM creator_builder_session WHERE owner_user_id=$1 AND worker_definition_id=$2 FOR UPDATE`,[ownerUserId,workerId]);
    const row=session.rows[0];
    if(!row)throw new Error('CREATOR_BUILDER_SESSION_NOT_FOUND');
    // A long model call cannot overwrite another tab's newer saved expertise.
    const currentSnapshot=await client.query<{draft_snapshot:unknown}>(
      `SELECT draft_snapshot FROM creator_builder_session WHERE id=$1`,[row.id]);
    if(currentSnapshot.rows[0]?.draft_snapshot && stableJson(currentSnapshot.rows[0].draft_snapshot)!==stableJson(beforeDraft)){
      throw new Error('CREATOR_BUILDER_STALE_DRAFT');
    }
    let activeRevision=row.active_revision_no;
    if(activeRevision===null){
      const maxRevision=await client.query<{max:number|null}>(`SELECT MAX(revision_no)::int AS max FROM creator_builder_revision WHERE session_id=$1`,[row.id]);
      const initialRevision=(maxRevision.rows[0]?.max??-1)+1;
      await client.query(`INSERT INTO creator_builder_revision(id,session_id,revision_no,parent_revision_no,draft_snapshot) VALUES($1,$2,$3,NULL,$4::jsonb)`,
        [id('cbr'),row.id,initialRevision,JSON.stringify(beforeDraft)]);
      activeRevision=initialRevision;
      await client.query(`UPDATE creator_builder_session SET active_revision_no=$2 WHERE id=$1`,[row.id,activeRevision]);
    }else{
      const activeDraft=await client.query<{draft_snapshot:unknown}>(`SELECT draft_snapshot FROM creator_builder_revision WHERE session_id=$1 AND revision_no=$2`,[row.id,activeRevision]);
      if(activeDraft.rows[0]?.draft_snapshot&&stableJson(activeDraft.rows[0].draft_snapshot)!==stableJson(beforeDraft)){
        const maxRevision=await client.query<{max:number|null}>(`SELECT MAX(revision_no)::int AS max FROM creator_builder_revision WHERE session_id=$1`,[row.id]);
        const beforeRevision=(maxRevision.rows[0]?.max??-1)+1;
        await client.query(`INSERT INTO creator_builder_revision(id,session_id,revision_no,parent_revision_no,draft_snapshot) VALUES($1,$2,$3,$4,$5::jsonb)`,
          [id('cbr'),row.id,beforeRevision,activeRevision,JSON.stringify(beforeDraft)]);
        activeRevision=beforeRevision;
        await client.query(`UPDATE creator_builder_session SET active_revision_no=$2 WHERE id=$1`,[row.id,activeRevision]);
      }
    }
    const turnOrdinalResult=await client.query<{next:number}>(`SELECT COALESCE(MAX(ordinal),-1)::int+1 AS next FROM creator_builder_turn WHERE session_id=$1`,[row.id]);
    const turnOrdinal=turnOrdinalResult.rows[0]?.next??0;
    const turnId=id('cbt');
    await client.query(`INSERT INTO creator_builder_turn(id,session_id,ordinal,source_message,intent,provider,model,input_hash,input_tokens,output_tokens,estimated_cost_usd,applied_operations,rejected_operations)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb)`,[
      turnId,row.id,turnOrdinal,sourceMessage,input.intent,input.provider??null,input.model??null,input.inputHash??null,input.inputTokens??null,input.outputTokens??null,input.estimatedCostUsd,JSON.stringify(input.appliedOperations),JSON.stringify(input.rejectedOperations),
    ]);
    const changed=stableJson(beforeDraft)!==stableJson(afterDraft);
    if(changed){
      const maxRevision=await client.query<{max:number|null}>(`SELECT MAX(revision_no)::int AS max FROM creator_builder_revision WHERE session_id=$1`,[row.id]);
      const revisionNo=(maxRevision.rows[0]?.max??-1)+1;
      await client.query(`INSERT INTO creator_builder_revision(id,session_id,revision_no,parent_revision_no,draft_snapshot,source_turn_id) VALUES($1,$2,$3,$4,$5::jsonb,$6)`,
        [id('cbr'),row.id,revisionNo,activeRevision,JSON.stringify(afterDraft),turnId]);
      activeRevision=revisionNo;
    }
    await client.query(`UPDATE creator_builder_session SET draft_snapshot=$2::jsonb,active_revision_no=$3,updated_at=now() WHERE id=$1`,
      [row.id,JSON.stringify(afterDraft),activeRevision]);
    result={turnId,...(activeRevision===null?{}:{activeRevisionNo:activeRevision})};
  });
  return result;
}

export async function undoCreatorBuilderDraft(ownerUserId: string, workerId: string, sourceMessage: string): Promise<{draft: CreatorWorkerDraft; turnId: string; activeRevisionNo: number}> {
  let output:{draft:CreatorWorkerDraft;turnId:string;activeRevisionNo:number}|undefined;
  await withTransaction(async(client)=>{
    const session=await client.query<{id:string;active_revision_no:number|null;draft_snapshot:unknown}>(`SELECT s.id,s.active_revision_no,s.draft_snapshot FROM creator_builder_session s JOIN worker_definition d ON d.id=s.worker_definition_id WHERE s.owner_user_id=$1 AND s.worker_definition_id=$2 AND d.creator_user_id=$1 FOR UPDATE`,[ownerUserId,workerId]);
    const row=session.rows[0];
    if(!row)throw new Error('CREATOR_BUILDER_SESSION_NOT_FOUND');
    if(row.active_revision_no===null)throw new Error('CREATOR_BUILDER_NOTHING_TO_UNDO');
    const current=await client.query<{parent_revision_no:number|null}>(`SELECT parent_revision_no FROM creator_builder_revision WHERE session_id=$1 AND revision_no=$2`,[row.id,row.active_revision_no]);
    const parentRevision=current.rows[0]?.parent_revision_no;
    if(parentRevision===null||parentRevision===undefined)throw new Error('CREATOR_BUILDER_NOTHING_TO_UNDO');
    const parent=await client.query<{draft_snapshot:unknown}>(`SELECT draft_snapshot FROM creator_builder_revision WHERE session_id=$1 AND revision_no=$2`,[row.id,parentRevision]);
    const draft=validateCreatorWorkerDraft(parent.rows[0]?.draft_snapshot as CreatorWorkerDraft);
    const turnOrdinalResult=await client.query<{next:number}>(`SELECT COALESCE(MAX(ordinal),-1)::int+1 AS next FROM creator_builder_turn WHERE session_id=$1`,[row.id]);
    const turnId=id('cbt');
    await client.query(`INSERT INTO creator_builder_turn(id,session_id,ordinal,source_message,intent,estimated_cost_usd,applied_operations,rejected_operations) VALUES($1,$2,$3,$4,'UNDO',0,'[]'::jsonb,'[]'::jsonb)`,
      [turnId,row.id,turnOrdinalResult.rows[0]?.next??0,sourceMessage.trim().slice(0,8000)]);
    await client.query(`UPDATE creator_builder_session SET draft_snapshot=$2::jsonb,active_revision_no=$3,updated_at=now() WHERE id=$1`,[row.id,JSON.stringify(draft),parentRevision]);
    output={draft,turnId,activeRevisionNo:parentRevision};
  });
  if(!output)throw new Error('CREATOR_BUILDER_UNDO_FAILED');
  return output;
}

export const moduleManifest={name:'marketplace',layer:'controlled-runtime',milestone:12,status:'production-discover-creator-supply'} as const;

/** M17 Stage 2D-A: private creator knowledge. No public catalog reads. */
export interface PrivateKnowledgeDocument {
  id:string;filename:string;format:'txt'|'md';sha256:string;byteLength:number;
  chunkCount:number;selected:boolean;released:boolean;createdAt:string;
}
async function requireCreatorWorker(ownerUserId:string,workerId:string):Promise<void>{
  const found=await getDatabasePool().query<{id:string}>(`SELECT id FROM worker_definition WHERE id=$1 AND creator_user_id=$2 AND origin='custom'`,[workerId,ownerUserId]);
  if(found.rows.length!==1)throw new Error('CREATOR_WORKER_NOT_FOUND');
}
export async function listPrivateKnowledge(ownerUserId:string,workerId:string):Promise<{documents:PrivateKnowledgeDocument[];latestVersionId:string|null;releasedDocumentIds:string[]}>{
  await requireCreatorWorker(ownerUserId,workerId);
  const latest=await getDatabasePool().query<{id:string}>(`SELECT id FROM worker_version WHERE worker_definition_id=$1 AND retired_at IS NULL ORDER BY released_at DESC,id DESC LIMIT 1`,[workerId]);
  const versionId=latest.rows[0]?.id??null;
  const result=await getDatabasePool().query<{
    id:string;filename:string;format:'txt'|'md';content_sha256:string;byte_length:number;created_at:Date;chunk_count:string;selected:boolean;released:boolean;
  }>(`SELECT d.id,d.filename,d.format,d.content_sha256,d.byte_length,d.created_at,
    (SELECT COUNT(*)::text FROM creator_knowledge_chunk ch WHERE ch.document_id=d.id) AS chunk_count,
    EXISTS(SELECT 1 FROM creator_knowledge_selection s WHERE s.owner_user_id=d.owner_user_id AND s.worker_definition_id=d.worker_definition_id AND s.document_id=d.id) AS selected,
    EXISTS(SELECT 1 FROM creator_knowledge_version_binding b WHERE b.worker_version_id=$3 AND b.document_id=d.id AND b.content_sha256=d.content_sha256) AS released
    FROM creator_knowledge_document d WHERE d.owner_user_id=$1 AND d.worker_definition_id=$2 ORDER BY d.created_at DESC,d.id DESC`,[ownerUserId,workerId,versionId]);
  const documents=result.rows.map(row=>({id:row.id,filename:row.filename,format:row.format,sha256:row.content_sha256,byteLength:row.byte_length,chunkCount:Number(row.chunk_count),selected:row.selected,released:row.released,createdAt:row.created_at.toISOString()}));
  return {documents,latestVersionId:versionId,releasedDocumentIds:documents.filter(doc=>doc.released).map(doc=>doc.id)};
}
export async function uploadPrivateKnowledge(ownerUserId:string,workerId:string,input:{name:string;content:string}):Promise<PrivateKnowledgeDocument>{
  const {normalizeCreatorKnowledge,KNOWLEDGE_LIMITS}=await import('@agent-place/creator-sdk/knowledge');
  const normalized=normalizeCreatorKnowledge(input);
  return withTransaction(async(client)=>{
    const owner=await client.query<{id:string}>(`SELECT id FROM worker_definition WHERE id=$1 AND creator_user_id=$2 AND origin='custom' FOR UPDATE`,[workerId,ownerUserId]);
    if(!owner.rows.length)throw new Error('CREATOR_WORKER_NOT_FOUND');
    const existing=await client.query<{id:string}>(`SELECT id FROM creator_knowledge_document WHERE owner_user_id=$1 AND worker_definition_id=$2 AND content_sha256=$3`,[ownerUserId,workerId,normalized.sha256]);
    if(existing.rows.length)throw new Error('KNOWLEDGE_DOCUMENT_ALREADY_EXISTS');
    const count=await client.query<{count:string}>(`SELECT COUNT(*)::text AS count FROM creator_knowledge_document WHERE owner_user_id=$1 AND worker_definition_id=$2`,[ownerUserId,workerId]);
    if(Number(count.rows[0]?.count??0)>=KNOWLEDGE_LIMITS.documentsPerWorker)throw new Error('KNOWLEDGE_DOCUMENT_LIMIT_REACHED');
    const docId=`ckd_${randomUUID()}`;
    await client.query(`INSERT INTO creator_knowledge_document(id,owner_user_id,worker_definition_id,filename,format,content_sha256,byte_length) VALUES($1,$2,$3,$4,$5,$6,$7)`,[docId,ownerUserId,workerId,normalized.name,normalized.format,normalized.sha256,normalized.byteLength]);
    for(const chunk of normalized.chunks){
      await client.query(`INSERT INTO creator_knowledge_chunk(document_id,ordinal,content,content_sha256) VALUES($1,$2,$3,$4)`,[docId,chunk.ordinal,chunk.text,chunk.sha256]);
    }
    return {id:docId,filename:normalized.name,format:normalized.format,sha256:normalized.sha256,byteLength:normalized.byteLength,chunkCount:normalized.chunks.length,selected:false,released:false,createdAt:new Date().toISOString()};
  });
}
export async function selectPrivateKnowledge(ownerUserId:string,workerId:string,documentIds:string[]):Promise<void>{
  const {KNOWLEDGE_LIMITS}=await import('@agent-place/creator-sdk/knowledge');
  if(!Array.isArray(documentIds)||documentIds.length>KNOWLEDGE_LIMITS.selectedPerRelease||new Set(documentIds).size!==documentIds.length||documentIds.some(id=>typeof id!=='string'||!/^ckd_[0-9a-f-]{36}$/.test(id)))throw new Error('INVALID_KNOWLEDGE_SELECTION');
  await withTransaction(async(client)=>{
    const owner=await client.query<{id:string}>(`SELECT id FROM worker_definition WHERE id=$1 AND creator_user_id=$2 AND origin='custom' FOR UPDATE`,[workerId,ownerUserId]);
    if(!owner.rows.length)throw new Error('CREATOR_WORKER_NOT_FOUND');
    if(documentIds.length){
      const found=await client.query<{id:string}>(`SELECT id FROM creator_knowledge_document WHERE owner_user_id=$1 AND worker_definition_id=$2 AND id=ANY($3::text[])`,[ownerUserId,workerId,documentIds]);
      if(found.rows.length!==documentIds.length)throw new Error('KNOWLEDGE_DOCUMENT_NOT_OWNED');
    }
    await client.query(`DELETE FROM creator_knowledge_selection WHERE owner_user_id=$1 AND worker_definition_id=$2`,[ownerUserId,workerId]);
    for(const documentId of documentIds){
      await client.query(`INSERT INTO creator_knowledge_selection(owner_user_id,worker_definition_id,document_id) VALUES($1,$2,$3)`,[ownerUserId,workerId,documentId]);
    }
  });
}

/** Owner-only bounded preview; never included in catalog, logs, or public Job APIs. */
export async function previewPrivateKnowledge(ownerUserId:string,workerId:string,documentId:string):Promise<{documentId:string;preview:string;truncated:boolean}>{
  await requireCreatorWorker(ownerUserId,workerId);
  const found=await getDatabasePool().query<{id:string}>(`SELECT id FROM creator_knowledge_document WHERE id=$1 AND owner_user_id=$2 AND worker_definition_id=$3`,[documentId,ownerUserId,workerId]);
  if(!found.rows.length)throw new Error('KNOWLEDGE_DOCUMENT_NOT_FOUND');
  const chunks=await getDatabasePool().query<{content:string}>(`SELECT content FROM creator_knowledge_chunk WHERE document_id=$1 ORDER BY ordinal ASC LIMIT 8`,[documentId]);
  const preview=chunks.rows.map(row=>row.content).join('\n…\n').slice(0,5000);
  return {documentId,preview,truncated:chunks.rows.length>=8||preview.length>=5000};
}
