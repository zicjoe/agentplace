-- Durable non-model research audit. Atomic publication with task/Job completion.
-- Do not create synthetic model_run/model_invocation rows for deterministic work.
ALTER TABLE intelligence_task ADD COLUMN IF NOT EXISTS deterministic_research_result jsonb;
