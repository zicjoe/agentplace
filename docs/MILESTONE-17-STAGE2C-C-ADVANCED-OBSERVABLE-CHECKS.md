# M17 Stage 2C-C — Advanced Observable Decision & Threshold Checks

**Status:** review candidate. **Not** a formal compliance, financial-risk or semantic verification engine. Full `pnpm check`, migration `0028`, production acceptance remain required.

## Customer outcome

The existing **Create → My Creations → [Worker] → Review & Test → Scenario Test Studio** now supports more than substring checks, without splitting the Builder or creating extra Workers. A creator can supply synthetic numeric facts, define expected reported decision codes, configure a threshold-based expected decision, check a declared exception and a self-reported evidence status, assign a suite name and compare previously completed Job results by pinned version.

There is **no automatic test launch**, no new schedule, no wallet signing, no mandate/installation/publication, and no mainnet financial execution. Each scenario is explicitly submitted and may consume model credits. Existing `0027` tests, history, and API remain compatible.

## Observable checks

- **Literal checks** (`contains`, `excludes`) from 2C-B still match the Worker answer text. For advanced tests the observation footer does **not** satisfy literal checks.
- **Decision assertion:** matches an exact uppercase code from the Worker-authored structured observation; e.g. `INCONCLUSIVE`.
- **Threshold decision:** creator supplies bounded named **synthetic facts**, e.g. `liquidation_distance_pct=2.5`, and a threshold rule `<=3 → CRITICAL else NORMAL`. The engine **independently computes expected branch from the creator fact**, compares it to the Worker's reported decision, and confirms that the Worker reported the exact numeric fact. It cannot determine whether the creator's fact itself is true or whether the surrounding explanation is sound.
- **Exception declaration:** checks whether the Worker explicitly declared an exception ID and the expected decision together. It does **not** independently prove real exception precedence or mathematical correctness.
- **Evidence-status declaration:** compares a self-reported `supported`, `limited` or `missing` flag. It does **not** validate citations or verify the quality of external sources.

For advanced checks, a **single unique**, bounded `<agentplace-scenario-observation>` JSON record must appear at the end of the persisted Lead Worker answer. Malformed, missing, duplicated and truncated records return **Inconclusive**, rather than a fabricated Pass. The observation schema is strictly validated, and the Worker never sees the creator's expected behavior, expected decision, threshold, or chosen check verdict. The Worker does see the hypothetical scenario and synthetic facts necessary to respond.

## Result semantics

`Passed` means only that all **configured observable checks** matched the completed Job answer and version/provenance requirements. `Failed` means observable mismatches were found. `Inconclusive` means the system cannot honestly evaluate: e.g. no completed answer, missing or incorrect version, unsatisfied required methodology provenance, missing advanced observation footer or no checks. Every result has `complianceProven: false` and shows **Semantic compliance not certified**.

This is *not* AI-as-judge, not an LLM claim of compliance and not validation of economic risk. No automated semantic scoring or independent source verification is implemented in Stage 2C-C. Future work must evaluate provenance-backed evidence, contextual reasoning, and independently grounded calculations where feasible.

## Data flow and persistence

Migration `0028_creator_advanced_scenario_assertions.sql` adds JSONB `facts` and `assertions` plus `suite_name` to the existing owner-scoped `creator_scenario_verification` table. Existing rows default to empty facts, assertions, and suite. No historical verdict or `worker_version_id` is rewritten. Owner/job/version identity and completed research model-run provenance are still checked before evaluation. Results persist in existing `assessment` JSONB and remain linked to the original Job.

The versioned regression overview groups the last 25 private tests by creator-chosen suite name and pinned Worker version. These are not automatically identical-case comparisons; creator review is necessary before concluding that a changed version improved or regressed.

## Boundaries & review scope

`scenario<=4000`, `expected<=2000`, `checks<=8`, `facts<=8`, `assertions<=8`, `suiteName<=80`. Named numeric facts are finite numbers <= 1e12 absolute value. Decision/exception codes are uppercase alphanumeric underscores. Inputs are rejected rather than silently truncated. The observation parser accepts only one unique record with bounded numeric fields; no arbitrary evaluation of strings or model-supplied code occurs.

Use `pnpm check` to validate the complete workspace before deployment. The additional `verify:milestone-17-stage2cc` script checks integration invariants, while `m17-advanced-scenario-assertions.test.mjs` covers threshold boundaries, invalid facts, decision mismatches, missing observations, exceptions, and honest verdicts.
