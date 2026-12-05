# M17 Stage 2C-A — Direct Private Worker Routing & Exact Version Pinning

Status: review candidate. Requires full `pnpm check`, deployment, and real Job provenance acceptance.

## Incident

A creator installed PegWatch privately and submitted a direct Worker research request. The Job Workspace identified **Crypto Researcher** (`wv-researcher-1`) as lead with **0 structured expertise entries**, although PegWatch had methodology in its released configuration.

## Source-level finding

`listWorkerCatalog()` deliberately exposes published Workers only. Existing `routeTask()` forced the lead ID for Worker conversations but supplied `forcedWorkerVersionIds` only for selected Manager Workers or existing Job assignments. Because PegWatch was private, the Router never saw PegWatch in the catalog and `pickTeam()` could fall back to the public Crypto Researcher. This incident is a routing/version-binding defect; the model's plausible stablecoin answer was not proof that PegWatch had run.

## Correction

1. Resolve the Worker using `getUserWorker(ownerUserId, conversation.workerId)`; only the owner-installed version can be routed.
2. Reject missing, mismatched, paused, removed, limited, blocked, or quarantined Worker bindings without creating a Job or substituting another lead.
3. Pass `forcedWorkerVersionIds` and `forcedLeadWorkerId` together to the Router. Force an empty supporting team for direct single-Worker conversations.
4. After routing, verify the actual lead matches the requested installed Worker; do not create a mismatched Job.
5. Include `workerVersionOverrides` on the new Job so the same exact release is pinned even if a creator updates the Worker while routing is in progress.
6. Keep the current Job methodology provenance: actual completed model-run records, private text hidden, guidance not deterministic enforcement.

No database migration. No changes to financial execution, the Agent Account, wallet mandates, scheduled Routines, or Railway Scheduler.

## Full verification

`pnpm check`

## Production acceptance

1. Deploy API/Worker/Vercel and verify healthy services.
2. Open **My Workers → PegWatch → Give work** (the **actual Worker conversation**, not Agent Builder or Manager).
3. Submit a synthetic research request; don't misrepresent fabricated prices as live observations.
4. Open the resulting **new** Job Workspace. Lead must be PegWatch, never Crypto Researcher. `originType` should be `worker` and the Job lead version should equal PegWatch's installed release.
5. Open **Activity → Worker Methodology**. A pinned PegWatch version with structured expertise should report `Supplied` with nonzero entries. If it reports `Not supplied`, verify that the installed version contains the new entries rather than assuming the Builder draft is live.
6. Confirm historical Crypto Researcher Jobs are **unchanged** and still honestly identify their original lead.
7. Test paused/uninstalled Worker behavior: no replacement Worker Job is created.

## Boundaries and known limitation

This fixes **direct Worker conversations**. Manager-initiated explicit multi-Worker requests, permissioned collaborator installation, and deterministic compliance testing remain separate acceptance surfaces.
