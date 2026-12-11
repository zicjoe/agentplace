-- Operator-only. Read only your own records; redact other owners' data.
-- Separate result sets prevent double-counting model invocations.
BEGIN READ ONLY;
SELECT r.created_at,r.task_id,r.job_id,r.worker_id,r.task_kind,r.invocation_id,
       r.context_manifest->'conversationId' AS conversation_id,
       r.context_manifest->'collaborationSelection' AS selection,
       r.context_manifest->'collaborationAssignment' AS assignment,
       r.context_manifest->'researchExecutionPlan' AS research_plan,
       r.context_manifest->'capabilityFirstExecution' AS capability_first
FROM model_run r
WHERE r.context_manifest ? 'collaborationSelection' OR r.context_manifest ? 'collaborationAssignment'
ORDER BY r.created_at DESC,r.id DESC LIMIT 30;
WITH recent AS (
  SELECT owner_user_id,task_id FROM model_run
  WHERE context_manifest ? 'collaborationSelection' OR context_manifest ? 'collaborationAssignment'
  ORDER BY created_at DESC,id DESC LIMIT 30
)
SELECT i.created_at,i.task_id,i.job_id,i.worker_id,i.id,i.operation,i.provider,i.model,
       i.reported_model,i.status,i.usage,i.latency_ms,i.estimated_cost_usd,i.estimate_status,i.reconciled_cost_usd,i.error_code
FROM model_invocation i
WHERE EXISTS(SELECT 1 FROM recent r WHERE r.owner_user_id=i.owner_user_id AND r.task_id=i.task_id)
ORDER BY i.created_at DESC,i.id DESC;
COMMIT;
