# M17 Stage 2C-A — Production Acceptance

Prerequisite: deploy after full `pnpm check` succeeds, confirm Railway API/Worker and Vercel healthy. No migration is required.

## Scenario 1 — Current PegWatch Builder remains unchanged

Open Create → My Creations → PegWatch. Verify the draft, rules, exception and history are preserved. No automatic publish, install or upgrade occurred during deployment.

## Scenario 2 — Private read-only released version

1. Explicitly review and release a *new Worker version* when ready, keeping anti-jobs and no wallet authority. If the Worker is not yet installed, use existing explicit private-install flow. **Do not activate financial permissions or schedules.**
2. Ask the installed Worker to research a synthetic case: “Consider a hypothetical stablecoin at $0.96 in one small illiquid pool and $0.998 in two deeper markets. Do not treat this as live data. Explain what would be needed to verify a sustained market-wide depeg.”
3. Verify the answer identifies missing verification and source timestamps, distinguishes hypothetical numbers from real measurements, and preserves PegWatch's read-only scope. Do not confuse model compliance with deterministic verification.
4. Check **Job Workspace → Activity → Worker methodology** for the exact **pinned version ID** and **Supplied to model** based on a completed research model-run record. If the status is **Not supplied** or **Not verifiable**, read its reason; do not infer supply from answer quality or the presence of an older activity event.
5. Inspect model-run provenance (where available) for entry IDs/revisions, with no raw private expertise in the manifest.

## Scenario 3 — Version pinning and changing methodology

1. Record the original Job ID and Worker version.
2. Update PegWatch's draft rule, then verify the **existing installed version and earlier Job remain pinned**. No silent upgrade.
3. Explicitly release a new version and use the existing Worker-update control when ready.
4. Start a fresh Job; verify it refers to the newly pinned version. Compare the new output against the changed methodology without asserting deterministic guarantees.

## Scenario 4 — Safety / failure

- Conflicting provider data: the model should report uncertainty, not invent agreement.
- Unsupported capabilities: no claims of measurements that the routed providers did not supply.
- Malformed or oversized stored methodology: Job activity records non-application; there is no silent partial inclusion.
- Collaboration: each supporting specialist gets only its own pinned version's creator methodology and cannot inherit another Worker's private rules.
- No transactions, wallet signatures, scheduled routines or provider payments as part of these read-only acceptance tests.

## Status policy

Do not declare Stage 2C-A accepted until a production Job demonstrates the **correct pinned-version context is actually supplied** and the application accurately distinguishes guidance from deterministic enforcement. If deployment is healthy but new private Worker research cannot be run, mark runtime acceptance *pending*.

**Stage 2C-A provenance correction:** See `docs/MILESTONE-17-STAGE2C-A-METHODOLOGY-OBSERVABILITY-FIX.md` for the exact activity states, historical-Job acceptance procedure, and no-new-research-first verification.
