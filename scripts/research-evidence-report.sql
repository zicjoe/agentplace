-- Operator-only, read-only; no model calls. Character counts describe the
-- application-supplied prompt, not provider token counts or search content.
BEGIN READ ONLY;
SELECT r.created_at,r.task_id,r.job_id,r.worker_id,r.task_kind,r.status,r.provider,r.model,
       r.context_manifest->'researchEvidencePacket' AS evidence_packet,
       r.context_manifest->'researchPromptCharacters' AS application_prompt_characters,
       i.usage AS provider_usage,i.estimated_cost_usd,i.estimate_status,i.latency_ms,i.id AS invocation_id
FROM model_run r
LEFT JOIN model_invocation i ON i.id=r.invocation_id AND i.owner_user_id=r.owner_user_id
WHERE r.context_manifest ? 'researchEvidencePacket'
ORDER BY r.created_at DESC LIMIT 30;
COMMIT;
