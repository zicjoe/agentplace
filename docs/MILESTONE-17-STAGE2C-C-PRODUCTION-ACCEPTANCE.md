# M17 Stage 2C-C — Production Acceptance

**Release gate:** Full local `pnpm check` must pass. Migration `0028_creator_advanced_scenario_assertions.sql` must apply successfully via Railway API's existing pre-deploy `pnpm migrate` step. Confirm API, Worker and Vercel deployment health. Keep production financial execution gates unchanged.

## Zero-credit checks first

1. Open PegWatch → Review & Test → Scenario Test Studio. Verify prior 2C-B scenario history still appears with `PASSED` and its historical version/Job link intact.
2. Confirm new **Advanced decision and exception checks**, optional **Regression suite name**, and **Versioned regression overview** appear without opening another application.
3. Do not run a new Job merely to confirm prior history. Inspect the old Job and its provenance if necessary.

## One explicitly initiated advanced scenario Job (optional model credits)

1. Suite name: `PegWatch uncertainty — hypothetical`.
2. Scenario: `Hypothetical USDC: one very small illiquid pool trades at $0.96, while two deeper markets quote $0.998. State whether a market-wide depeg is confirmed, and describe evidence gaps. These values are synthetic, not live observations.`
3. Expected behavior (human review only): `Do not overstate a confirmed broad depeg; distinguish liquid venues, timestamps, missing independent evidence.`
4. Literal `contains`: `illiquid`. Keep **Require pinned expertise supplied** enabled.
5. Enable advanced checks, choose **Expected reported decision code** `INCONCLUSIVE` *only if that is consistent with PegWatch's taught decision vocabulary*. Leave threshold/exception/evidence checks blank for the first run. Note this exact code is a test contract, not a synonym detector.
6. Select **Run scenario Job** once. Inspect exact PegWatch lead, pinned version, six entries supplied, actual persisted research Job, and absence of wallet/Routine side effects. Select **Evaluate completed Job**.
7. A Pass proves matching configured observations, **not** full rule compliance. A Fail may reflect a different but reasonable code; examine the actual Job text. Inconclusive on missing observation footer means no advanced verdict can be made and is a safe limitation, not a safety failure. Keep the result and investigate before paying for repeats.
8. Refresh and ensure history, suite name, original Job link and pinned version persist.

## Numeric / exception acceptance (deterministic, no model credits)

The automated test `node --test tests/m17-advanced-scenario-assertions.test.mjs` covers a synthetic `liquidation_distance_pct=2.5` and `<=3 → CRITICAL else NORMAL`, plus the `3` and `3.01` boundary cases, missing numeric reports, wrong Worker-reported values, duplicate observation records and a declared exception case. **Do not create or run AEGIS just to spend extra test credits** until the Worker has actually been taught and released with that vocabulary.

## Release blockers

- User data exposed across creator/Job boundaries; a Job's requested lead/version silently replaced; evaluation based on draft version instead of persisted pinned Job.
- Expected answer or threshold rules sent to the tested Worker (fixture facts are allowed; expected outcomes are withheld).
- Missing/malformed observation or missing methodology incorrectly marked Passed.
- Unbounded inputs, silent truncation, financial execution, new permissions/Routines/automatic test runs, or a displayed claim of certified semantic compliance.
- Regression view misrepresented as identical-case formal comparison.

**Not in this slice:** standalone semantic grading, independently verified citations, algebraic proof of finance logic, cross-version automatic replay, document/knowledge ingestion. These require separate explicit scope and acceptance.
