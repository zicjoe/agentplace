-- M17 Stage 2C-B: private, owner-scoped scenario testing tied to an exact Job/version.
-- Results prove only the checks actually performed; do not confer Worker authority.
CREATE TABLE IF NOT EXISTS creator_scenario_verification (
  id text PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  worker_id text NOT NULL,
  worker_version_id text NOT NULL,
  job_id text NOT NULL UNIQUE REFERENCES job(id) ON DELETE CASCADE,
  scenario text NOT NULL CHECK (char_length(scenario) BETWEEN 1 AND 4000),
  expected text NOT NULL CHECK (char_length(expected) BETWEEN 1 AND 2000),
  checks jsonb NOT NULL DEFAULT '[]'::jsonb,
  require_methodology boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','passed','failed','inconclusive')),
  assessment jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  assessed_at timestamptz
);
CREATE INDEX IF NOT EXISTS creator_scenario_verification_owner_worker_idx
  ON creator_scenario_verification(owner_user_id,worker_id,created_at DESC);
