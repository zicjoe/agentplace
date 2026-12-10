-- Operator-only, read-only; run in the production PostgreSQL connection.
BEGIN READ ONLY;
SELECT provider, model, reported_model, operation, input_source, status, estimate_status,
       count(*) AS invocations,
       sum((usage->>'inputTokens')::bigint) AS reported_input_tokens,
       sum((usage->>'outputTokens')::bigint) AS reported_output_tokens,
       sum((usage->>'cachedInputTokens')::bigint) AS reported_cached_tokens,
       sum((usage->>'reasoningTokens')::bigint) AS reported_reasoning_tokens,
       sum((usage->>'webSearchCalls')::bigint) AS observed_search_calls,
       sum(estimated_cost_usd) AS known_estimated_usd,
       sum(reconciled_cost_usd) AS matched_actual_usd,
       count(*) FILTER (WHERE estimate_status <> 'estimated') AS incomplete_estimates,
       count(*) FILTER (WHERE reconciled_cost_usd IS NULL) AS unreconciled_calls
FROM model_invocation WHERE created_at >= now()-interval '24 hours'
GROUP BY provider,model,reported_model,operation,input_source,status,estimate_status
ORDER BY invocations DESC;

SELECT id,task_id,job_id,worker_id,operation,service,input_source,task_attempt,provider,model,reported_model,status,
       usage,estimated_cost_usd,estimate_status,pricing,reconciled_cost_usd,error_code,request_id,response_id,http_status,latency_ms,created_at,finished_at
FROM model_invocation ORDER BY created_at DESC LIMIT 50;

-- Legacy model runs are not retroactively accurate provider invoices.
SELECT count(*) AS unlinked_legacy_model_runs FROM model_run WHERE invocation_id IS NULL;
COMMIT;
