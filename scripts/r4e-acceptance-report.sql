-- Operator-only, read-only. Selects recent completed/returned research manifests,
-- including legacy R4-E manifests, and the invocations of those exact tasks.
-- The two result sets are separate to avoid counting invocations multiple times.
-- Do not publish results from other owners or expose provider credentials.
BEGIN READ ONLY;
SELECT r.created_at,r.task_id,r.job_id,r.invocation_id,r.task_kind,
       r.context_manifest->'conversationId' AS conversation_id,
       r.context_manifest->'intelligenceSubjects' AS subjects,
       r.context_manifest->'capabilityFirstExecution' AS capability_first,
       r.context_manifest->'researchEvidencePacket' AS evidence_packet,
       r.context_manifest->'researchPromptCharacters' AS prompt_characters,
       r.context_manifest->'researchExecutionPlan' AS execution_plan,
       r.context_manifest->'structuredIntelligenceEvidence' AS structured_evidence
FROM model_run r
WHERE r.context_manifest ? 'capabilityFirstExecution'
ORDER BY r.created_at DESC,r.id DESC LIMIT 10;
WITH recent AS (
  SELECT r.owner_user_id,r.task_id FROM model_run r
  WHERE r.context_manifest ? 'capabilityFirstExecution'
  ORDER BY r.created_at DESC,r.id DESC LIMIT 10
)
SELECT i.created_at,i.task_id,i.conversation_id,i.job_id,i.id,i.operation,
       i.provider,i.model,i.reported_model,i.status,i.usage,i.latency_ms,
       i.estimated_cost_usd,i.estimate_status,i.reconciled_cost_usd,i.error_code
FROM model_invocation i
WHERE EXISTS (SELECT 1 FROM recent r WHERE r.owner_user_id=i.owner_user_id AND r.task_id=i.task_id)
ORDER BY i.created_at DESC,i.id DESC;
COMMIT;
