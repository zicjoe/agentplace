-- AgentPlace H.5 exact-task ledger export, read-only. Fill only your authorized owner UUID and exact task IDs.
-- Run in a SQL client. Save the single JSON result cell as a private .json file, not markdown/CSV.
-- Do not commit or share the raw export. The evaluator emits a compact report without task/owner IDs.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '20s';
WITH owner_scope AS (SELECT '<your-owner-uuid>'::uuid AS owner_id),
requested(case_key,task_id) AS (VALUES
    ('r4g-a','<r4g-a-task-id>'),
    ('r4g-b','<r4g-b-task-id>'),
    ('r4g1-a','<r4g1-a-task-id>'),
    ('r4g1-b','<r4g1-b-task-id>'),
    ('r4h2-b','<r4h2-b-task-id>'),
    ('r4h3-b','<r4h3-b-task-id>'),
    ('r4h4-a','<r4h4-a-task-id>'),
    ('r4h41-a','<r4h41-a-task-id>'),
    ('r4h42-a','<r4h42-a-task-id>')
), matched AS (
    SELECT r.case_key, t.id AS task_id, t.owner_user_id, t.status,
           t.created_at, t.completed_at
    FROM requested r
    CROSS JOIN owner_scope o
    JOIN intelligence_task t ON t.id=r.task_id AND t.owner_user_id=o.owner_id
), reports AS (
    SELECT t.case_key, jsonb_build_object(
        'case_key',t.case_key,'task_id',t.task_id,'task_status',t.status,
        'task_created_at',t.created_at,'task_completed_at',t.completed_at,
        'invocation_ledger_scope','all_task_rows_owner_scoped',
        'model_runs',COALESCE((SELECT jsonb_agg(jsonb_build_object('invocation_id',r.invocation_id) ORDER BY r.created_at,r.id)
          FROM model_run r WHERE r.task_id=t.task_id AND r.owner_user_id=t.owner_user_id),'[]'::jsonb),
        'model_invocations',COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id',i.id,'task_id',i.task_id,'operation',i.operation,'provider',i.provider,'model',i.model,
          'status',i.status,'usage',i.usage,'latency_ms',i.latency_ms,
          'estimated_cost_usd_exact',i.estimated_cost_usd::text,'estimate_status',i.estimate_status,
          'pricing',i.pricing,'reconciled_cost_usd_exact',i.reconciled_cost_usd::text
        ) ORDER BY i.created_at,i.id) FROM model_invocation i
          WHERE i.task_id=t.task_id AND i.owner_user_id=t.owner_user_id),'[]'::jsonb)
    ) AS result FROM matched t
)
SELECT jsonb_pretty(jsonb_build_object(
    'report','agentplace-benchmark-economics-r4h5',
    'tasks',COALESCE((SELECT jsonb_agg(result ORDER BY case_key) FROM reports),'[]'::jsonb),
    'missingCaseKeys',COALESCE((SELECT jsonb_agg(r.case_key ORDER BY r.case_key) FROM requested r
      WHERE NOT EXISTS(SELECT 1 FROM matched m WHERE m.case_key=r.case_key)),'[]'::jsonb)
)) AS benchmark_economics_json;
COMMIT;
