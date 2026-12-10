-- Durable decision evidence, separate from paid invocation rows.
-- Object keys are fenced task attempt numbers; no prompt or provider body.
ALTER TABLE intelligence_task ADD COLUMN IF NOT EXISTS manager_routing_diagnostics jsonb NOT NULL DEFAULT '{}'::jsonb;
