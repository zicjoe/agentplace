-- AgentPlace R4-H.4.2 operator export for psql. No writes or model calls.
-- Required: \set owner_id '<your owner_user_id>'
-- Optional: \set search 'Aave' (or conversation/task/Job ID; '' = latest)
-- Optional: \set max_tasks 3 (clamped to 1..20)
-- Use only with an authorized production connection. Review output before sharing.
\if :{?owner_id}
\else
  \echo 'Set owner_id to your own app_user UUID, then run this file again.'
\endif
\if :{?owner_id}
\if :{?search}
\else
  \set search ''
\endif
\if :{?max_tasks}
\else
  \set max_tasks 3
\endif
\set ON_ERROR_STOP on
\set QUIET on
\pset pager off
\pset format unaligned
\pset tuples_only on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '20s';
WITH task_matches AS (
    SELECT r.task_id, r.created_at AS seen_at
    FROM model_run r
    WHERE r.owner_user_id = :'owner_id'::uuid
      AND r.task_id IS NOT NULL
      AND (r.task_kind = 'research-web'
           OR r.context_manifest ? 'researchExecutionPlan'
           OR r.context_manifest ? 'collaborationSelection'
           OR r.context_manifest ? 'collaborationAssignment')
      AND strpos(lower(concat_ws(' ', r.task_id, r.job_id,
          r.context_manifest->>'conversationId',
          r.context_manifest->>'intelligenceSubjects',
          r.context_manifest->>'researchRequirements',
          r.worker_id)), lower(:'search')) > 0
    UNION ALL
    SELECT d.task_id, d.updated_at AS seen_at
    FROM route_decision d
    WHERE d.owner_user_id = :'owner_id'::uuid
      AND strpos(lower(concat_ws(' ', d.task_id, d.job_id, d.conversation_id,
          d.goal, d.lead_worker_id, d.supporting_worker_ids, d.candidate_workers)), lower(:'search')) > 0
), recent_tasks AS (
    SELECT task_id, max(seen_at) AS latest_at FROM task_matches
    GROUP BY task_id
    ORDER BY latest_at DESC, task_id DESC
    LIMIT least(20, greatest(1, :'max_tasks'::integer))
), task_reports AS (
    SELECT t.latest_at, t.task_id,
        jsonb_build_object(
            'task_id', t.task_id,
            'invocation_ledger_scope', 'all_task_rows_owner_scoped',
            'task_created_at', (SELECT a.created_at FROM intelligence_task a WHERE a.owner_user_id = :'owner_id'::uuid AND a.id = t.task_id),
            'task_completed_at', (SELECT a.completed_at FROM intelligence_task a WHERE a.owner_user_id = :'owner_id'::uuid AND a.id = t.task_id),
            'latest_at', t.latest_at,
            'deterministic_research_result', (SELECT a.deterministic_research_result FROM intelligence_task a WHERE a.owner_user_id = :'owner_id'::uuid AND a.id = t.task_id),
            'task_status', (SELECT a.status FROM intelligence_task a
                WHERE a.owner_user_id = :'owner_id'::uuid AND a.id = t.task_id),
            'route_decision', (SELECT jsonb_build_object(
                'id', d.id, 'conversation_id', d.conversation_id, 'job_id', d.job_id,
                'status', d.status, 'deployment_environment', d.deployment_environment,
                'requested_networks', d.requested_networks, 'lead_worker_id', d.lead_worker_id,
                'supporting_worker_ids', d.supporting_worker_ids, 'candidate_workers', d.candidate_workers,
                'required_capabilities', d.required_capabilities, 'optional_capabilities', d.optional_capabilities,
                'capability_routes', d.capability_routes, 'unavailable_capabilities', d.unavailable_capabilities,
                'routing_explanation', d.routing_explanation)
                FROM route_decision d WHERE d.owner_user_id = :'owner_id'::uuid AND d.task_id = t.task_id),
            'job_worker_versions', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'worker_id', w.worker_id, 'worker_version_id', w.worker_version_id, 'role', w.role)
                ORDER BY w.role, w.worker_id)
                FROM job_worker w JOIN route_decision d ON d.job_id = w.job_id AND d.owner_user_id = w.owner_user_id
                WHERE d.owner_user_id = :'owner_id'::uuid AND d.task_id = t.task_id), '[]'::jsonb),
            'orchestration_steps', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'id', o.id, 'kind', o.kind, 'worker_id', o.worker_id, 'status', o.status,
                'last_error_code', o.last_error_code, 'started_at', o.started_at, 'finished_at', o.finished_at)
                ORDER BY o.created_at, o.id)
                FROM job_orchestration_step o JOIN route_decision d ON d.job_id = o.job_id AND d.owner_user_id = o.owner_user_id
                WHERE d.owner_user_id = :'owner_id'::uuid AND d.task_id = t.task_id
                  AND left(o.id, length(t.task_id) + 1) = t.task_id || ':'), '[]'::jsonb),
            'model_runs', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                    'created_at', r.created_at, 'job_id', r.job_id,
                    'worker_id', r.worker_id, 'task_kind', r.task_kind,
                    'invocation_id', r.invocation_id, 'status', r.status,
                    'error_code', r.error_code,
                    'context_manifest', COALESCE((
                        SELECT jsonb_object_agg(e.key, e.value)
                        FROM jsonb_each(r.context_manifest) e
                        WHERE e.key IN (
                            'conversationId','jobId','scope','workerId','routeId','routeStatus',
                            'contextProfile','requirementInputDiagnostics','managerRouting','capabilityDiscovery','capabilityIds',
                            'userCharacters','systemCharacters','recentMessageCount',
                            'intelligenceSubjects','researchRequirements','requirementCompleteness','requirementContextOptimization','requestedCapabilities',
                            'researchExecutionPlan','researchEvidencePacket','researchPromptCharacters',
                            'capabilityFirstExecution','structuredIntelligenceEvidence',
                            'selectedCapabilityRoutes','unavailableRequestedCapabilities',
                            'collaborationSelection','collaborationAssignment','specialistEvidenceProjection','researchCoverageVerification','deterministicFastPath','canonicalTvlPlanning','canonicalTvlIntent'
                        )
                    ), '{}'::jsonb)
                ) ORDER BY r.created_at, r.id)
                FROM model_run r
                WHERE r.owner_user_id = :'owner_id'::uuid AND r.task_id = t.task_id
            ), '[]'::jsonb),
            'model_invocations', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                    'id', i.id, 'task_id', i.task_id, 'created_at', i.created_at, 'finished_at', i.finished_at,
                    'conversation_id', i.conversation_id, 'job_id', i.job_id,
                    'worker_id', i.worker_id, 'operation', i.operation,
                    'task_attempt', i.task_attempt, 'provider', i.provider,
                    'model', i.model, 'reported_model', i.reported_model,
                    'status', i.status, 'usage', i.usage, 'latency_ms', i.latency_ms,
                    'http_status', i.http_status, 'error_code', i.error_code,
                    'estimated_cost_usd', i.estimated_cost_usd,
                    'estimated_cost_usd_exact', i.estimated_cost_usd::text,
                    'estimate_status', i.estimate_status,
                    'pricing', i.pricing,
                    'reconciled_cost_usd', i.reconciled_cost_usd,
                    'reconciled_cost_usd_exact', i.reconciled_cost_usd::text
                ) ORDER BY i.created_at, i.id)
                FROM model_invocation i
                WHERE i.owner_user_id = :'owner_id'::uuid AND i.task_id = t.task_id
            ), '[]'::jsonb)
        ) AS report
    FROM recent_tasks t
)
SELECT jsonb_pretty(jsonb_build_object(
    'report', 'agentplace-production-research-diagnostics-r4h42',
    'deterministic_research_migration_applied', EXISTS(SELECT 1 FROM schema_migration WHERE filename='0033_deterministic_research_result.sql'),
    'compatibility_migration_applied', EXISTS(SELECT 1 FROM schema_migration WHERE filename='0032_first_party_research_compatibility.sql'),
    'first_party_worker_compatibility', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'worker_id', d.id, 'name', d.name, 'version_id', v.id, 'version', v.version,
        'installed_for_owner', EXISTS(SELECT 1 FROM user_worker u WHERE u.owner_user_id=:'owner_id'::uuid
            AND u.worker_version_id=v.id AND u.status<>'removed' AND u.removed_at IS NULL),
        'declared_requirements', v.capability_requirements,
        'contract_requirements', jc.default_capability_requirements,
        'registered_routes', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'capability_id', c.id, 'suitability', w.suitability, 'effect', c.effect,
            'lifecycle', c.lifecycle_status,
            'registered_enabled_implementation_count', (SELECT count(*) FROM capability_implementation i WHERE i.canonical_capability_id=c.id AND i.enabled))
            ORDER BY c.id) FROM worker_capability_route w JOIN canonical_capability c ON c.id=w.canonical_capability_id
            WHERE w.worker_version_id=v.id), '[]'::jsonb),
        'declared_without_route', COALESCE((SELECT jsonb_agg(req.id ORDER BY req.id)
            FROM jsonb_array_elements_text(v.capability_requirements) req(id)
            WHERE NOT EXISTS(SELECT 1 FROM worker_capability_route w WHERE w.worker_version_id=v.id AND w.canonical_capability_id=req.id)), '[]'::jsonb))
        ORDER BY d.id, v.released_at, v.id)
        FROM worker_definition d JOIN worker_version v ON v.worker_definition_id=d.id
        JOIN job_contract jc ON jc.worker_version_id=v.id
        WHERE d.origin='agentplace-original' AND v.retired_at IS NULL), '[]'::jsonb),
    'generated_at', now(),
    'search', :'search',
    'task_count', count(*),
    'tasks', COALESCE(jsonb_agg(report ORDER BY latest_at DESC, task_id DESC), '[]'::jsonb)
)) FROM task_reports;
COMMIT;
\pset tuples_only off
\pset format aligned
\unset QUIET
\endif
