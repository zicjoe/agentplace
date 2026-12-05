# AgentPlace M17 Stage 2C-B — Version-Pinned Scenario Test Studio

Status: **review candidate**. This release must pass `pnpm check`, the Railway migration and independent production acceptance before it is marked accepted.

## Goal

Let creators run **real, read-only research Jobs** against specific released Worker versions and compare the completed answer to explicitly chosen, machine-checkable observations. Keep the flow inside the existing **Create → My Creations → Worker → Review & Test** workspace. Do not treat a fluent answer, a model self-rating, or the existence of a saved rule as proof of compliance.

## Product behavior

- **One evolving Worker:** testing does not create a second Worker or silently change its draft; ordinary Builder chat remains available. When the creator asks to test through conversation, Agent Builder can propose a scenario in the existing Review & Test area without automatically executing it.
- **Scenario:** private synthetic situation (1–4,000 characters). **Expected behavior:** for creator's human review (1–2,000 characters); intentionally **not sent to the tested Worker**, to avoid coaching it toward the correct answer.
- **Literal checks:** up to 8 `contains`/`excludes` conditions, each at most 120 characters; case-insensitive Unicode-normalized substring matches. Explicitly limited to textual observations, not inference validity or financial policy enforcement.
- **Provenance requirement:** creator may require a completed model-run manifest proving the pinned methodology was supplied; this is enabled by default. If absent/unverifiable, test remains **Inconclusive**.
- **Version pin:** API creates the test Job using an explicit Worker version override. Assessment compares `job_worker` role and pinned version against the originally stored test version. New draft revisions do not retroactively change old tests.
- **Persistent history:** owner-scoped PostgreSQL table retains the scenario, expected human-review behavior, checks, exact version, Job reference, verdict and check outcomes. The Job's complete response stays in the existing owner-scoped Job conversation.
- **Result:** `Passed` = every selected literal check matched with required provenance. `Failed` = one or more checks mismatched. `Inconclusive` = missing completed lead answer, wrong version, missing required methodology supply, or no literal checks. **All three results mean `complianceProven:false`**; a creator should inspect the actual Job.
- **No permission escalation:** no installation, Routine activation, financial execution, signing or publication. Creator must explicitly launch the bounded test; it may use service credits.

## Technical change

- Migration `0027_creator_scenario_verification.sql` creates `creator_scenario_verification` with owner scoping and one-to-one Job reference.
- `packages/creator-sdk/src/scenarioCompliance.ts` implements bounded validation and deterministic literal assessment. No LLM self-grading.
- Owner-scoped endpoints:
  - `GET /api/v1/creator/workers/:workerId/scenario-tests` — history (last 25).
  - `POST /api/v1/creator/workers/:workerId/scenario-tests` — run an explicit read-only Job pinned to the latest saved Worker version.
  - `POST /api/v1/creator/workers/:workerId/scenario-tests/:testId/evaluate` — inspect only a completed Job's actual lead response, pinned version and methodology provenance; persist one verdict.
- Frontend: the same Builder's **Review & Test → Scenario Test Studio** provides setup, actual Job link, evaluation and saved results. It does not replace the pre-existing basic sandbox test.

## Important limitations

- Text-match evaluation can produce false positives (a negated phrase may still contain the words) and false negatives (equivalent wording differs). `Passed` is a **literal-check result**, never a general methodology-compliance certificate.
- No automatic formal validation of numerical rules, economic risk or exception ordering is claimed here. Next iteration needs typed structured scenario outcomes, deterministic domain assertions, richer user-facing diff/history and explicit human verification, rather than assuming AI output text is authoritative.
- No file/knowledge imports in this release.
- A failed Job with no completed lead answer yields Inconclusive; retries require a new explicit test Job rather than reusing the same run.

## Production deployment

1. From a clean source checkout, apply the full replacement ZIP and run `pnpm check`.
2. **Before the updated API can use Scenario Test Studio**, configure Railway API pre-deploy to run `pnpm migrate` (if not already configured); verify migration `0027` completes. Do not run the production migration from a laptop.
3. Push the verified commit to the deployment branch and confirm Vercel and Railway health.
4. In PegWatch Builder, open **Review & Test → Scenario Test Studio**, create one synthetic test with a required literal phrase such as `illiquid`, optionally require methodology provenance, and run the test. After it completes, select **Evaluate completed Job**.
5. Confirm Job lead **PegWatch**, exact pinned version, methodology **Supplied**, and that results link to the actual Job. The test should not install/publish or grant authority.
6. Change PegWatch's draft after the test and confirm the previous test keeps its original `workerVersionId`.
7. Verify failed/missing-evidence scenarios show **Failed/Inconclusive** rather than an invented Pass.

## Automated acceptance

`node --test tests/m17-scenario-compliance.test.mjs` validates bounded input, version and provenance gating, strict literal rules, and no false compliance claim. `node scripts/verify-milestone-17-stage2cb.mjs` is wired into `pnpm check`. Full workspace typechecking, tests, and production verification remain separate required gates.
