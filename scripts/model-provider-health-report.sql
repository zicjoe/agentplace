-- Read-only diagnostic: observed outcomes, not current provider credit balance.
-- The live gateway additionally considers provider-wide and model-specific
-- cooldown rules and the optional AI_PROVIDER_HEALTH_RESET_AT server variable.
SELECT provider, model, status, error_code, http_status, count(*) AS invocations,
       max(created_at) AS last_dispatch, max(finished_at) AS last_finished
FROM model_invocation
WHERE created_at >= now() - interval '30 minutes'
GROUP BY provider, model, status, error_code, http_status
ORDER BY last_dispatch DESC;
