/** Called only inside a database transaction. Every assertion is fail-closed;
 * a failed check must roll back the entire publication, not fall through to
 * model research after a partially committed result. No provider calls here. */
type Query=(sql:string,values:unknown[])=>Promise<{rowCount:number|null}>;
export interface DeterministicCommitInput {
  taskId:string;ownerUserId:string;attempt:number;originConversationId:string;jobId:string;jobConversationId:string;
  userMessageId:string;originalRequest:string;routeId:string;workerVersionId:string;workerName:string;title:string;answer:string;
  audit:Record<string,unknown>;routeCapabilities:unknown;routeCandidates:unknown;evidence:{id:string;data:Record<string,unknown>;sourceUrl:string;observedAt:string;fetchedAt:string;subject:string;network:string};
  priceIdentityEvidence?:DeterministicCommitInput['evidence'];priceAssetId?:string;
}
export async function commitDeterministicResearch(query:Query,a:DeterministicCommitInput):Promise<void>{
  const checked=async(sql:string,values:unknown[],expected=1)=>{
    if((await query(sql,values)).rowCount!==expected)throw new Error('DETERMINISTIC_RESEARCH_COMMIT_GUARD_FAILED');
  };
  const price=!!a.priceIdentityEvidence&&!!a.priceAssetId;
  if(!!a.priceIdentityEvidence!==!!a.priceAssetId||(price&&a.audit.policyVersion!=='m17-r5b.1-v1')||(!price&&a.audit.policyVersion!=='m17-r4h.4.2-v1'))throw new Error('DETERMINISTIC_RESEARCH_COMMIT_GUARD_FAILED');
  // Hold the task row lock until commit. Reclaims cannot interleave with publication.
  if(price)await checked(`SELECT id FROM intelligence_task WHERE id=$1 AND owner_user_id=$2 AND attempts=$3 AND status='running'
    AND attempts=1 AND manager_plan_snapshot->'canonicalPriceIntent'->>'policyVersion'='m17-r5b.1-v1'
    AND manager_plan_snapshot->'canonicalPricePlanning'->>'mode'='canonical'
    AND manager_plan_snapshot->'canonicalPriceIntent'=$6::jsonb
    AND manager_plan_snapshot->'canonicalPriceIntent'->'scope'->>'assetId'=$7
    AND lease_until>clock_timestamp() AND deterministic_research_result IS NULL AND scope='manager' AND input_source='USER_MESSAGE'
    AND provider_preference='auto' AND model_preference IS NULL AND worker_id IS NULL AND job_id IS NULL AND conversation_id=$4 AND user_message_id=$5 FOR UPDATE`,[a.taskId,a.ownerUserId,a.attempt,a.originConversationId,a.userMessageId,JSON.stringify(a.audit.canonicalPriceIntent),a.priceAssetId]);
  else await checked(`SELECT id FROM intelligence_task WHERE id=$1 AND owner_user_id=$2 AND attempts=$3 AND status='running'
    AND attempts=1 AND manager_plan_snapshot->>'deterministicFastPathPolicy'='m17-r4h.4.2-v1'
    AND manager_plan_snapshot->'canonicalTvlIntent'->>'policyVersion'='m17-r4h.4.2-v1'
    AND manager_plan_snapshot->'canonicalTvlPlanning'->>'mode'='canonical'
    AND lease_until>clock_timestamp() AND deterministic_research_result IS NULL AND scope='manager' AND input_source='USER_MESSAGE'
    AND provider_preference='auto' AND model_preference IS NULL AND worker_id IS NULL AND job_id IS NULL AND conversation_id=$4 AND user_message_id=$5 FOR UPDATE`,[a.taskId,a.ownerUserId,a.attempt,a.originConversationId,a.userMessageId]);
  await checked(`SELECT id FROM job WHERE id=$1 AND owner_user_id=$2 AND kind='research' AND status='RUNNING' AND origin_type='user'
    AND origin_conversation_id=$3 AND job_conversation_id=$4 FOR UPDATE`,[a.jobId,a.ownerUserId,a.originConversationId,a.jobConversationId]);
  await checked(`SELECT id FROM route_decision WHERE id=$1 AND task_id=$2 AND owner_user_id=$3 AND job_id=$4 AND conversation_id=$5
    AND status='routable' AND lead_worker_id='w-researcher' AND supporting_worker_ids='[]'::jsonb
    AND capability_routes=$6::jsonb AND candidate_workers=$7::jsonb FOR SHARE`,[a.routeId,a.taskId,a.ownerUserId,a.jobId,a.originConversationId,JSON.stringify(a.routeCapabilities),JSON.stringify(a.routeCandidates)]);
  await checked(`SELECT jw.worker_id FROM job_worker jw JOIN worker_definition d ON d.id=jw.worker_id JOIN worker_version v ON v.id=jw.worker_version_id
    WHERE jw.job_id=$1 AND jw.owner_user_id=$2 AND jw.role='lead' AND jw.worker_id='w-researcher' AND jw.worker_version_id=$3
    AND d.origin='agentplace-original' AND d.trust_status='agentplace' AND v.retired_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM job_worker s WHERE s.job_id=jw.job_id AND s.role='supporting') FOR SHARE OF jw,d,v`,[a.jobId,a.ownerUserId,a.workerVersionId]);
  // Do not overwrite a newer/other Job's state or run for a paused Worker.
  await checked(`SELECT id FROM user_worker WHERE owner_user_id=$1 AND worker_definition_id='w-researcher' AND removed_at IS NULL
    AND status NOT IN ('paused','removed','blocked','limited') AND worker_version_id=$2 AND current_job_id=$3 FOR UPDATE`,[a.ownerUserId,a.workerVersionId,a.jobId]);
  await checked(`SELECT id FROM conversation WHERE owner_user_id=$1 AND id=$2 AND scope='manager' FOR UPDATE`,[a.ownerUserId,a.originConversationId]);
  await checked(`SELECT id FROM conversation WHERE owner_user_id=$1 AND id=$2 AND scope='job' AND job_id=$3 FOR UPDATE`,[a.ownerUserId,a.jobConversationId,a.jobId]);
  await checked(`SELECT m.id FROM conversation_message m WHERE m.id=$1 AND m.conversation_id=$2 AND m.role='user' AND m.content=$3
    AND NOT EXISTS(SELECT 1 FROM conversation_message other WHERE other.conversation_id=m.conversation_id AND other.role='user' AND other.id<>m.id) FOR SHARE OF m`,[a.userMessageId,a.originConversationId,a.originalRequest]);
  // Exact persisted row, including the provider payload, not a model claim or
  // a new retrieval at recovery time. Freshness is rechecked at publication.
  if(price){
    const identity=a.priceIdentityEvidence!;
    if(identity.id===a.evidence.id||identity.subject!==a.evidence.subject||identity.network!==a.evidence.network)throw new Error('DETERMINISTIC_RESEARCH_COMMIT_GUARD_FAILED');
    // Both the local registry row and the market row must still be exactly
    // the assessed rows. No additional observation may appear at commit.
    for(const [row,capability,implementation,provider] of [[identity,'token.identity.resolve','agentplace-token-identity-v1','agentplace'],[a.evidence,'token.market.read','dexscreener-token-market-v1','dexscreener']] as const){
      await checked(`SELECT e.id FROM intelligence_evidence e WHERE e.id=$1 AND e.owner_user_id=$2 AND e.task_id=$3 AND e.job_id=$4
        AND e.capability_id=$11 AND e.implementation_id=$12 AND e.provider=$13 AND e.status='verified'
        AND e.subject_kind='token' AND e.subject_query=$5 AND e.network=$6 AND e.data=$7::jsonb AND e.source_url=$8
        AND e.data->'assetIdentity'->>'assetId'=$14 AND lower(e.address)=lower(e.data->'assetIdentity'->>'address')
        AND e.observed_at=$9::timestamptz AND e.fetched_at=$10::timestamptz AND e.observed_at BETWEEN clock_timestamp()-interval '120 seconds' AND clock_timestamp()
        AND e.fetched_at BETWEEN e.observed_at AND clock_timestamp()
        AND NOT EXISTS(SELECT 1 FROM intelligence_evidence other WHERE other.owner_user_id=e.owner_user_id AND other.task_id=e.task_id AND other.id NOT IN ($15,$16)) FOR SHARE OF e`,[row.id,a.ownerUserId,a.taskId,a.jobId,row.subject,row.network,JSON.stringify(row.data),row.sourceUrl,row.observedAt,row.fetchedAt,capability,implementation,provider,a.priceAssetId,identity.id,a.evidence.id]);
    }
  }else await checked(`SELECT e.id FROM intelligence_evidence e WHERE e.id=$1 AND e.owner_user_id=$2 AND e.task_id=$3 AND e.job_id=$4
    AND e.capability_id='protocol.tvl.read' AND e.implementation_id='defillama-protocol-tvl-v1' AND e.provider='defillama' AND e.status='verified'
    AND e.subject_kind='protocol' AND e.subject_query=$5 AND e.network=$6 AND e.data=$7::jsonb AND e.source_url=$8
    AND e.observed_at=$9::timestamptz AND e.fetched_at=$10::timestamptz AND e.observed_at BETWEEN clock_timestamp()-interval '120 seconds' AND clock_timestamp()
    AND NOT EXISTS(SELECT 1 FROM intelligence_evidence other WHERE other.owner_user_id=e.owner_user_id AND other.task_id=e.task_id AND other.id<>e.id) FOR SHARE OF e`,[a.evidence.id,a.ownerUserId,a.taskId,a.jobId,a.evidence.subject,a.evidence.network,JSON.stringify(a.evidence.data),a.evidence.sourceUrl,a.evidence.observedAt,a.evidence.fetchedAt]);
  await checked(`SELECT id FROM intelligence_task WHERE id=$1 AND owner_user_id=$2
    AND EXISTS(SELECT 1 FROM model_invocation WHERE task_id=$1 AND owner_user_id=$2 AND operation='manager-plan' AND status='completed')
    AND NOT EXISTS(SELECT 1 FROM model_invocation WHERE task_id=$1 AND owner_user_id=$2 AND operation<>'manager-plan')
    AND NOT EXISTS(SELECT 1 FROM model_run WHERE task_id=$1 AND owner_user_id=$2 AND task_kind<>'manager-plan')`,[a.taskId,a.ownerUserId]);
  // Job and origin report publication, actual stage completion and audit are
  // one transaction. Never call model_run or invocation metering for code.
  const messageSql=`INSERT INTO conversation_message(id,conversation_id,role,specialist_name,specialist_role,content,job_id)
    VALUES($1,$2,$3,$4,$5,$6,$7)`;
  await checked(messageSql,[`msg_job_result_${a.taskId}`,a.jobConversationId,'specialist',a.workerName,'Lead Worker',a.answer,a.jobId]);
  await checked(messageSql,[`msg_origin_result_${a.taskId}`,a.originConversationId,'manager',null,null,`**${a.title}**\n\n${a.answer}`,a.jobId]);
  await checked(`UPDATE conversation SET last_activity_at=GREATEST(last_activity_at,clock_timestamp()),updated_at=clock_timestamp() WHERE owner_user_id=$1 AND id=ANY($2::text[])`,[a.ownerUserId,[a.originConversationId,a.jobConversationId]],2);
  await checked(`UPDATE job_stage SET status='done',label=CASE id WHEN 'stage_3' THEN 'Deterministic answer rendering' WHEN 'stage_4' THEN 'Verify structured evidence' ELSE label END,updated_at=clock_timestamp()
    WHERE job_id=$1 AND id IN ('stage_1','stage_2','stage_3','stage_4')`,[a.jobId],4);
  await checked(`UPDATE job SET status='COMPLETED',current_stage='Research complete · deterministic provider observation',updated_at=clock_timestamp() WHERE id=$1 AND owner_user_id=$2 AND status='RUNNING'`,[a.jobId,a.ownerUserId]);
  const eventSql=`INSERT INTO domain_event(id,owner_user_id,event_type,object_type,object_id,title,summary,status,worker_id,job_id,origin_type)
    VALUES($1,$2,$3,'job',$4,$5,$6,$7,'w-researcher',$4,'agentplace')`;
  await checked(eventSql,[`evt_research_coverage_${a.taskId}`,a.ownerUserId,'job.research.coverage',a.jobId,'Deterministic structured evidence assessment',price?'Exact contract-bound provider price verified; provider measurement time unknown. No downstream research model invoked.':'Exact scoped provider TVL verified; provider measurement time unknown. No downstream research model invoked.','RUNNING']);
  await checked(eventSql,[`evt_job_completed_${a.taskId}`,a.ownerUserId,'job.completed',a.jobId,a.title,'Deterministic provider observation delivered; Manager planning retained; no downstream model invocation.','COMPLETED']);
  await checked(`UPDATE user_worker SET status='standby',current_job_id=NULL,current_focus=NULL,updated_at=clock_timestamp() WHERE owner_user_id=$1 AND worker_definition_id='w-researcher' AND current_job_id=$2 AND status NOT IN ('paused','removed','blocked','limited')`,[a.ownerUserId,a.jobId]);
  await checked(`UPDATE intelligence_task SET deterministic_research_result=$4::jsonb,status='completed',completed_at=clock_timestamp(),lease_until=NULL,updated_at=clock_timestamp()
    WHERE id=$1 AND owner_user_id=$2 AND attempts=$3 AND status='running' AND lease_until>clock_timestamp() AND deterministic_research_result IS NULL`,[a.taskId,a.ownerUserId,a.attempt,JSON.stringify(a.audit)]);
}
