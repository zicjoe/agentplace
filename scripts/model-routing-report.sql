-- Operator-only: no provider calls, prompts, credentials or mutations.
BEGIN READ ONLY;
SELECT service_name, last_seen_at, metadata->'managerRouting' AS loaded_manager_routing
FROM runtime_heartbeat WHERE runtime_class='worker' ORDER BY last_seen_at DESC LIMIT 5;
SELECT id AS task_id, created_at, status, provider_preference, model_preference,
       manager_routing_diagnostics
FROM intelligence_task WHERE manager_routing_diagnostics <> '{}'::jsonb
ORDER BY created_at DESC LIMIT 10;
SELECT task_id, created_at, provider, model, reported_model, status, error_code,
       estimated_cost_usd, estimate_status, usage
FROM model_invocation WHERE operation='manager-plan' ORDER BY created_at DESC LIMIT 15;
COMMIT;
