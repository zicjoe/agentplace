-- One durable record per dispatched gateway invocation. A pending row is not a free call.
CREATE TABLE IF NOT EXISTS model_invocation (
  id text PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  task_id text REFERENCES intelligence_task(id) ON DELETE SET NULL,
  conversation_id text REFERENCES conversation(id) ON DELETE SET NULL,
  job_id text REFERENCES job(id) ON DELETE SET NULL,
  worker_id text,
  operation text NOT NULL,
  service text NOT NULL CHECK (service IN ('api','worker')),
  input_source text NOT NULL,
  task_attempt integer,
  provider text NOT NULL,
  model text NOT NULL,
  reported_model text,
  input_hash text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','failed','incomplete')),
  usage jsonb NOT NULL DEFAULT '{}'::jsonb,
  estimated_cost_usd numeric(18,8),
  estimate_status text NOT NULL DEFAULT 'unknown' CHECK (estimate_status IN ('estimated','partial','unknown')),
  pricing jsonb NOT NULL DEFAULT '{}'::jsonb,
  reconciled_cost_usd numeric(18,8),
  reconciliation_reference text,
  reconciled_at timestamptz,
  error_code text,
  request_id text,
  response_id text,
  http_status integer,
  latency_ms integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CHECK (estimated_cost_usd IS NULL OR estimated_cost_usd >= 0),
  CHECK (reconciled_cost_usd IS NULL OR reconciled_cost_usd >= 0)
);
CREATE INDEX IF NOT EXISTS model_invocation_owner_created_idx ON model_invocation(owner_user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS model_invocation_task_idx ON model_invocation(task_id);
CREATE INDEX IF NOT EXISTS model_invocation_job_idx ON model_invocation(job_id);
CREATE INDEX IF NOT EXISTS model_invocation_created_idx ON model_invocation(created_at DESC);
ALTER TABLE model_run ADD COLUMN IF NOT EXISTS invocation_id text REFERENCES model_invocation(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS model_run_invocation_idx ON model_run(invocation_id) WHERE invocation_id IS NOT NULL;

-- Compatible budget floor: legacy estimates remain usable, but linked rows
-- are never counted as a second invocation. This is not an invoice or debit.
CREATE OR REPLACE VIEW model_cost_observation AS
SELECT i.id,i.owner_user_id,i.task_id,i.job_id,i.worker_id,i.provider,i.model,i.created_at,
       i.estimated_cost_usd,i.reconciled_cost_usd,i.estimate_status,
       COALESCE(i.reconciled_cost_usd,GREATEST(i.estimated_cost_usd,r.estimated_cost_usd)) AS budget_observed_usd
FROM model_invocation i LEFT JOIN model_run r ON r.invocation_id=i.id
UNION ALL
SELECT r.id,r.owner_user_id,r.task_id,r.job_id,r.worker_id,r.provider,r.model,r.created_at,
       r.estimated_cost_usd,NULL::numeric,'legacy'::text,r.estimated_cost_usd
FROM model_run r WHERE r.invocation_id IS NULL;
