# M17 Stage 2C-A — Methodology Observability and Model-Run Truth Correction

**Release:** AgentPlace v0.17.0, review candidate. **Scope:** one focused correction to the Stage 2C-A research methodology provenance. It is not the next compliance-testing milestone.

## Production issue

A completed PegWatch Job displayed creation and completion events but no visible methodology status. Stage 2C-A had two blind spots: (a) activity events were emitted **before** the model invocation, which could suggest that guidance was sent even if the invocation failed; (b) an empty or missing pinned methodology could result in **no event**. The generic Job Activity view does not prove creator methodology was supplied.

## Correction

1. A new read-only, owner-scoped route `GET /api/v1/jobs/:jobId/creator-methodology` checks that the requester owns the Job before reading its pinned `job_worker` version assignments and their completed `model_run` records.
2. The proof requires the **actual completed research model run**, a `creatorExpertise` manifest for that worker, the exact pinned version, the status `included`, and matching structured entry IDs/types/revisions/count. Reports, model responses, pre-call status events, current draft content, and other Workers' manifests are not proof.
3. Job Workspace → **Activity** now has a visible **Worker methodology** panel with one status per assigned Worker: **Supplied to model**, **Not supplied**, **Pending**, or **Not verifiable**. It displays the pinned version, a count, and a reason. It never includes rule text, example text, entry IDs, or private methodological instructions.
4. If there is no completed research run, a completed Job is **Not verifiable**, while an unfinished Job is **Pending**. If a completed run has a matching `empty`, `invalid`, or `too_large` manifest, the panel says **Not supplied** and explains why. Historical Jobs without model-run proof stay **Not verifiable**; no fabricated backfill or retroactive claim.
5. New Worker activity events are written **after** the model call is completed and its manifest is durably recorded. They also report non-supply when the pinned methodology is empty/invalid/oversized. Event-writing failure is nonfatal, since the persisted model-run manifest remains the authoritative provenance. A Job Activity card is available even when older activity entries are missing from the ordinary feed.
6. Under the existing version-release and installation boundaries, newly edited Builder drafts cannot silently change already pinned Jobs or installed Workers.

## Security and interpretation

- Job access is authenticated and owner-scoped. A marketplace customer may see a worker name, pinned version, and redacted counts/status, **not** the creator's proprietary rules or prompts.
- A completion manifest verifies *supply to a successful model request* (as recorded), **not** rule compliance, correctness of a research answer, determinism, or financial permission.
- Neither mainnet autonomy, financial permissions, routing, payment, deployment Scheduler, nor the database schema is changed.
- An empty or mismatched historical record must be described as **not verifiable**, not automatically as a product defect or confirmed failure to send guidance.

## Changed components

- `packages/workers/src/expertiseRuntime.ts`: pure proof classification and redacted status contract.
- `packages/workers/src/index.ts`: owner-scoped Job + pinned version + completed model-run projection.
- `apps/api/src/server.ts`: authenticated GET route.
- `apps/web/src/platform/workApi.ts`, `apps/web/src/components/JobWorkspace.tsx`: dedicated Job Activity method-status panel.
- `apps/worker/src/index.ts`: post-model-call events; truthful not-supplied states.
- `tests/m17-runtime-expertise-observability.test.mjs`: matching-version/entry, privacy, safety and routing regression cases.
- `tests/m17-runtime-expertise-grounding.test.mjs`: aligns older assertion with new truthful event wording.
- `scripts/verify-milestone-17-stage2c.mjs`: checks the new contract.

## Verification gates

Run `pnpm check` on the complete local workspace. Do not deploy on failure. The focused tests are not a substitute for a full build and production acceptance.

### Production acceptance (no unnecessary AI spending)

1. Deploy the API/Worker and frontend together; verify health and unchanged deployment posture. No migration is required.
2. Open the **existing** completed PegWatch research Job from December 5, 2026, approximately 11:18 local time. Open **Job Workspace → Activity → Worker methodology**. Tap Refresh if needed. **Do not submit a new research request yet.**
3. Record which state is displayed and the pinned version ID:
   - **Supplied to model:** the matching complete research model-run manifest establishes that that pinned version's methodology was supplied; go to step 5.
   - **Not supplied:** see reason (e.g. pinned version had no rules, invalid, too large). If an unreleased Builder draft contains rules, confirm the installed Worker's version is older before considering any upgrade.
   - **Not verifiable:** a historical Job/replayed result or a missing or inconsistent manifest cannot prove supply; do not guess and do not label it a confirmed success.
4. If the old Job is unverified or omitted and you decide to test anew, explicitly release the intended Worker version, update/install it through the existing user controls, and run **one** synthetic read-only research Job. Confirm the new Job is **Supplied to model**. Never activate financial authority or a Routine to perform this test.
5. Confirm both the known PegWatch methodology and the historical version remain unaffected by later unpublished draft changes. No private rule text should appear in the status panel, Discover or public API.
6. Only after a real completed-run provenance result is verified should Stage 2C-A be considered accepted. Separate methodology compliance testing and private knowledge imports follow in later releases.
