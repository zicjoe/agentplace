-- Read-only: diagnostics and actual recorded provider usage, no external calls.
BEGIN READ ONLY;
SELECT r.created_at,r.task_id,r.job_id,r.worker_id,r.task_kind,
       r.context_manifest->'capabilityFirstExecution' AS capability_first,
       r.context_manifest->'researchExecutionPlan' AS execution_plan,
       r.context_manifest->'researchEvidencePacket' AS evidence_packet,
       r.context_manifest->'researchPromptCharacters' AS prompt_characters,
       i.usage AS provider_usage,i.estimated_cost_usd,i.estimate_status,i.id AS invocation_id
FROM model_run r
LEFT JOIN model_invocation i ON i.id=r.invocation_id AND i.owner_user_id=r.owner_user_id
WHERE r.context_manifest ? 'capabilityFirstExecution'
ORDER BY r.created_at DESC LIMIT 20;
COMMIT;
