import { WEB_RUNTIME_SETTINGS } from './runtime';
import type { ActivityEvent, Job, JobProgressStage, Worker, WorkerStatus } from '../state/types';

interface ApiWorker {
  id: string;
  name: string;
  tagline: string;
  responsibility: string;
  origin: 'agentplace-original' | 'community' | 'custom';
  status: WorkerStatus | 'removed';
  currentFocus?: string;
  currentJobId?: string;
  primaryConversationId?: string;
  versionId: string;
  version: string;
  latestVersionId: string;
  latestVersion: string;
  updateAvailable: boolean;
  jobContract: { defaultApprovalBoundary: string; antiJobs: string[] };
}

export interface WorkerCatalogItem {
  id: string;
  name: string;
  tagline: string;
  responsibility: string;
  origin: 'agentplace-original' | 'community' | 'custom';
  creatorName: string;
  category: string;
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

interface ApiJobStage { id: string; label: string; status: JobProgressStage['status']; ordinal: number; }
interface ApiJob {
  id: string; title: string; goal: string;
  status: 'PLANNED'|'RUNNING'|'PREPARING'|'AWAITING_APPROVAL'|'AUTHORIZED'|'SUBMITTED'|'CONFIRMING'|'SETTLING'|'VERIFYING'|'COMPLETED'|'RECOVERING'|'PAUSED'|'BLOCKED'|'FAILED_RECOVERABLE'|'FAILED_FINAL'|'REQUIRES_USER';
  environment: 'mainnet'|'testnet'; kind: 'research'|'operational'|'financial'; originType: 'user'|'worker'|'routine'|'agentplace';
  leadWorkerId: string; leadWorkerName: string; supportingWorkerIds: string[]; supportingWorkerNames: string[];
  orchestrationSteps?: Array<{id:string;kind:'provider-evidence'|'specialist-research'|'lead-synthesis';workerId?:string;purpose:string;dependsOn:string[];status:'pending'|'running'|'completed'|'failed'|'skipped';lastErrorCode?:string;sources:Array<{url:string;title:string;provider:string}>}>;
  originWorkerId?: string; originConversationId?: string; jobConversationId?: string; originRoutineId?: string; routineRunId?: string; currentStage: string; stages: ApiJobStage[];
  createdAt: string; updatedAt: string;
}
interface ApiActivity { id:string; eventType:ActivityEvent['eventType']; title:string; summary:string; effect?:string; workerName?:string; workerId?:string; jobId?:string; actionId?:string; receiptId?:string; routineId?:string; timestamp:string; status:string; }

function endpoint(path: string): string { return `${WEB_RUNTIME_SETTINGS.apiBaseUrl}${path}`; }
async function request<T>(path:string, init?:RequestInit):Promise<T> {
  const response=await fetch(endpoint(path),{...init,credentials:'include',headers:{'content-type':'application/json',accept:'application/json',...(init?.headers??{})}});
  if(!response.ok){ const payload=await response.json().catch(()=>null) as {message?:string}|null; throw new Error(payload?.message||`AgentPlace API request failed (${response.status})`); }
  return await response.json() as T;
}

function fromWorker(value:ApiWorker):Worker {
  const out:Worker = {
    id:value.id,name:value.name,tagline:value.tagline,status:value.status==='removed'?'paused':value.status,isOriginal:value.origin==='agentplace-original',
    responsibility:value.responsibility,authoritySummary:value.jobContract.defaultApprovalBoundary || 'No financial authority',
    version:value.version,versionId:value.versionId,latestVersion:value.latestVersion,latestVersionId:value.latestVersionId,updateAvailable:value.updateAvailable,
  };
  if (value.currentFocus) out.currentFocus=value.currentFocus;
  if (value.currentJobId) out.currentJobId=value.currentJobId;
  return out;
}
function toApiStatus(status:Job['status']):ApiJob['status'] {
  switch(status){
    case 'completed': return 'COMPLETED'; case 'failed': return 'FAILED_FINAL'; case 'blocked': return 'BLOCKED'; case 'needs-approval': return 'AWAITING_APPROVAL';
    case 'executing': return 'SUBMITTED'; case 'settling': return 'SETTLING'; case 'verifying': return 'VERIFYING'; case 'recovering': return 'RECOVERING';
    case 'needs-you': return 'REQUIRES_USER'; case 'rejected': return 'BLOCKED'; case 'unknown': return 'CONFIRMING'; default: return 'RUNNING';
  }
}
function fromApiStatus(status:ApiJob['status']):Job['status'] {
  switch(status){
    case 'COMPLETED': return 'completed'; case 'FAILED_FINAL': case 'FAILED_RECOVERABLE': return 'failed'; case 'BLOCKED': return 'blocked'; case 'AWAITING_APPROVAL': return 'needs-approval';
    case 'AUTHORIZED': case 'SUBMITTED': return 'executing'; case 'SETTLING': return 'settling'; case 'VERIFYING': return 'verifying'; case 'RECOVERING': return 'recovering';
    case 'REQUIRES_USER': return 'needs-you'; case 'CONFIRMING': return 'unknown'; case 'PLANNED': return 'planning'; default: return 'working';
  }
}
function fromJob(value:ApiJob):Job {
  const out:Job = { id:value.id,title:value.title,goal:value.goal,status:fromApiStatus(value.status),leadWorkerId:value.leadWorkerId,leadWorkerName:value.leadWorkerName,
    supportingWorkerIds:value.supportingWorkerIds,supportingWorkerNames:value.supportingWorkerNames,currentStage:value.currentStage,
    stages:value.stages.map(({id,label,status})=>({id,label,status})),
    ...(value.orchestrationSteps?{orchestrationSteps:value.orchestrationSteps.map(item=>({id:item.id,kind:item.kind,
      ...(item.workerId?{workerId:item.workerId}:{}),purpose:item.purpose,dependsOn:item.dependsOn,status:item.status,
      ...(item.lastErrorCode?{lastErrorCode:item.lastErrorCode}:{}),sourceCount:item.sources?.length??0}))}:{}),kind:value.kind==='operational'?'research':value.kind,environment:value.environment,
    createdAt:new Date(value.createdAt),updatedAt:new Date(value.updatedAt) };
  if (value.originWorkerId) out.originWorkerId=value.originWorkerId;
  if (value.originConversationId) out.originConversationId=value.originConversationId;
  if (value.originRoutineId) out.routineId=value.originRoutineId;
  return out;
}


export async function fetchWorkerCatalog():Promise<WorkerCatalogItem[]> {
  const data=await request<{workers:WorkerCatalogItem[]}>('/api/v1/worker-catalog');
  return data.workers;
}

export async function fetchWorkState():Promise<{workers:Worker[];jobs:Job[];activity:ActivityEvent[]}> {
  const [workers,jobs,activity]=await Promise.all([
    request<{workers:ApiWorker[]}>('/api/v1/workers'), request<{jobs:ApiJob[]}>('/api/v1/jobs'), request<{activity:ApiActivity[]}>('/api/v1/activity'),
  ]);
  return {workers:workers.workers.map(fromWorker),jobs:jobs.jobs.map(fromJob),activity:activity.activity.map(e=>({...e,timestamp:new Date(e.timestamp)}))};
}

export async function installDurableWorker(definitionId:string):Promise<Worker> {
  const data=await request<{worker:ApiWorker}>('/api/v1/workers',{method:'POST',body:JSON.stringify({definitionId})}); return fromWorker(data.worker);
}

export async function updateDurableWorkerVersion(workerId:string):Promise<Worker> {
  const data=await request<{worker:ApiWorker}>(`/api/v1/workers/${encodeURIComponent(workerId)}/update-version`,{method:'POST'});
  return fromWorker(data.worker);
}

export async function updateDurableWorkerStatus(
  workerId:string,
  status:'standby'|'paused'|'removed',
):Promise<Worker> {
  const data=await request<{worker:ApiWorker}>(`/api/v1/workers/${encodeURIComponent(workerId)}`,{
    method:'PATCH',
    body:JSON.stringify({status}),
  });
  return fromWorker(data.worker);
}

export async function createDurableJob(job:Job, environment:'mainnet'|'testnet'):Promise<Job> {
  const data=await request<{job:ApiJob}>('/api/v1/jobs',{method:'POST',body:JSON.stringify({job:{
    id:job.id,title:job.title,goal:job.goal,status:'PLANNED',environment,kind:job.kind??'research',originType:job.originWorkerId?'worker':'user',leadWorkerId:job.leadWorkerId,
    supportingWorkerIds:job.supportingWorkerIds,originWorkerId:job.originWorkerId,originConversationId:job.originConversationId,currentStage:'Planned',
    stages:job.stages.map((stage,index)=>({id:stage.id,label:stage.label,status:'pending',ordinal:index})),createdAt:job.createdAt.toISOString(),updatedAt:job.updatedAt.toISOString(),
  }})}); return fromJob(data.job);
}

/** Redacted owner-scoped proof from completed research model-run manifests. */
export interface JobWorkerMethodologyProvenance {
  workerId:string;
  workerName:string;
  workerVersionId:string;
  role:'lead'|'supporting';
  state:'supplied'|'not_supplied'|'unverified'|'pending';
  reason:'completed_model_run'|'no_expertise_in_pinned_version'|'invalid_expertise'|'expertise_over_context_budget'|'missing_completed_research_run'|'missing_or_legacy_model_manifest'|'model_manifest_version_mismatch'|'research_not_yet_completed';
  entryCount:number;
  verifiedModelRunId?:string;
}
export async function fetchJobMethodologyProvenance(jobId:string):Promise<JobWorkerMethodologyProvenance[]> {
  const data=await request<{jobId:string;workers:JobWorkerMethodologyProvenance[]}>(`/api/v1/jobs/${encodeURIComponent(jobId)}/creator-methodology`);
  return data.workers;
}

export interface JobEvidenceSource { id:string; url:string; title:string; provider:string; retrievedAt:string; }
export async function fetchJobEvidence(jobId:string):Promise<JobEvidenceSource[]> {
  const data=await request<{sources:JobEvidenceSource[]}>(`/api/v1/jobs/${encodeURIComponent(jobId)}/evidence`);
  return data.sources;
}


export interface JobIntelligenceEvidence {
  id:string; jobId:string; taskId:string; capabilityId:string; implementationId:string; provider:string;
  subjectKind:'token'|'wallet'|'protocol'|'stablecoin'; subjectQuery:string; network?:string; address?:string;
  status:'verified'|'partial'|'unavailable'|'error'; summary:string; data:Record<string,unknown>; sourceUrl?:string;
  observedAt:string; fetchedAt:string; freshnessSeconds?:number; providerConfidence?:number; derivationVersion?:string; limitations:string[];
}
export async function fetchJobIntelligenceEvidence(jobId:string):Promise<JobIntelligenceEvidence[]> {
  const data=await request<{evidence:JobIntelligenceEvidence[]}>(`/api/v1/jobs/${encodeURIComponent(jobId)}/intelligence-evidence`);
  return data.evidence;
}

export interface RouteCandidateImplementation {
  implementationId:string;
  provider:string;
  name:string;
  healthStatus:'healthy'|'degraded'|'unavailable'|'unknown';
  trustStatus:string;
  priority:number;
  invocationKind:string;
  eligible:boolean;
  selected:boolean;
  fallbackRank?:number;
  reason:string;
}

export interface JobRouteCapability {
  capabilityId:string;
  capabilityName:string;
  required:boolean;
  effect:'read'|'write'|'economic-write';
  lifecycleStatus:string;
  status:'routable'|'unavailable'|'blocked';
  reason:string;
  selectedImplementationId?:string;
  selectedProvider?:string;
  candidates:RouteCandidateImplementation[];
  compatibleWorkerIds:string[];
}

export interface JobRouteDecision {
  id:string;
  taskId:string;
  conversationId:string;
  jobId?:string;
  status:'routable'|'partially-routable'|'blocked';
  intentDomain:string;
  goal:string;
  deploymentEnvironment:string;
  requestedNetworks:string[];
  leadWorkerId:string;
  leadWorkerName:string;
  supportingWorkerIds:string[];
  supportingWorkerNames:string[];
  requiredCapabilities:string[];
  optionalCapabilities:string[];
  capabilityRoutes:JobRouteCapability[];
  unavailableCapabilities:string[];
  routingExplanation:string;
  createdAt:string;
  updatedAt:string;
}

export async function fetchJobRoute(jobId:string):Promise<JobRouteDecision|null> {
  const data=await request<{route:JobRouteDecision|null}>(`/api/v1/jobs/${encodeURIComponent(jobId)}/route`);
  return data.route;
}

