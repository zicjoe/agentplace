-- M17 Stage 2C-C additive creator-owned scenario facts, outcome contracts and suite names.
-- Existing scenario tests keep their exact historical checks and pinned Worker versions.
-- Worker-observed decisions are NOT proof of true semantics, economics or safety.
ALTER TABLE creator_scenario_verification
  ADD COLUMN IF NOT EXISTS facts jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS assertions jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS suite_name text NOT NULL DEFAULT '';
ALTER TABLE creator_scenario_verification
  ADD CONSTRAINT creator_scenario_suite_name_length CHECK (char_length(suite_name) <= 80);
CREATE INDEX IF NOT EXISTS creator_scenario_verification_suite_idx
  ON creator_scenario_verification(owner_user_id,worker_id,suite_name,created_at DESC);
