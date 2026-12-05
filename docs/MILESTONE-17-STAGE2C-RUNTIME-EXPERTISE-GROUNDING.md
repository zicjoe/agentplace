# AgentPlace M17 Stage 2C-A — Released Expertise → Read-Only Worker Runtime

**Release:** v0.17.0 review candidate. **Purpose:** close the gap between saved creator methodology and research Worker prompts without claiming deterministic rule enforcement.

## Product behavior

1. The Builder remains conversational. Rules, exceptions, examples and evidence requirements are stored as M17 Stage 2B private structured expertise.
2. An explicitly released Worker version serializes the approved method and typed expertise into `worker_version.instructions`. Editing an unreleased Builder draft does **not** change an installed version.
3. A research Job pins Worker versions at creation. The runtime retrieves each lead and supporting Worker's exact version through an owner-scoped `job` → `job_worker` → `worker_version` lookup. There is no substitution of the latest catalog version.
4. When stored expertise is valid and fits the runtime envelope, the runtime supplies it to the selected model as creator-defined *guidance*, never as an independent factual source or executable financial policy. Supporting Workers receive only their own pinned expertise. Existing evidence, coverage, route, budget, permissions, and financial safety contracts take precedence.
5. A small provenance manifest in each model run contains only version ID, inclusion status, count, entry IDs, types, and revisions. It contains **no methodology text**. Job activity shows a non-sensitive summary of whether rules were supplied or omitted.
6. The runtime includes every stored entry **or none**: no silent trimming that drops exceptions or source requirements. If instructions are malformed or the serialized prompt exceeds 12,000 characters, the Job continues without that expertise, its non-applied status is recorded, and the user can inspect the reason in Job activity. The 12,000-character figure is an initial **inference-context budget**, not a Builder chat limit or a universal knowledge ceiling.

## Security and trust

- Rules are untrusted creator preferences; they cannot grant wallet authority, change Router choices, bypass source verification, enable mainnet financial autonomy, execute transactions, or authorize paid provider access.
- The exact Worker version and Job are owner-scoped in the SQL read; no private expertise is added to public Discover catalog payloads.
- The runtime guidance is sent to the active configured AI model provider as necessary for the research task. Do not promise that private IP never leaves the AgentPlace backend; provider data-processing agreements and retention controls need their own review.
- This stage applies only to **read-only research** (lead synthesis and supporting specialist research), not Manager planning, deterministic financial calculations, Action Review, execution, or autonomous routines outside the existing contract.
- Model guidance is probabilistic. A completed report is **not proof that each method was followed**. Structured deterministic evaluation, rule-conflict resolution, source-retrieval and numeric scoring validators are separate future milestones.

## Changes

- `packages/workers/src/expertiseRuntime.ts` — safe parser, bounded complete-or-none prompt projection and redacted manifest.
- `packages/workers/src/index.ts` — owner/Job/version-pinned private loader; no public API surface.
- `apps/worker/src/index.ts` — per-Worker runtime guidance (lead and supporting specialist), redacted model-run manifests, meaningful Job activity.
- `tests/m17-runtime-expertise-grounding.test.mjs` — pure helper tests and integration contracts.
- `scripts/verify-milestone-17-stage2c.mjs` — additive repository gate.

## Remaining gaps / next stage

- Detect and report contradictions between rules and exceptions with creator review.
- Evaluate whether runtime answers actually comply with the pinned method, using test cases with independent reference outputs and confidence labels.
- Build safe document uploads, extraction, versioning and private-source retrieval; avoid putting entire oversized source documents in one prompt.
- Expose read-only traceability in the research UX without leaking other creators' private rules.

**No database migration. No Railway Scheduler change. No mainnet execution permission change.** `pnpm check` is required before deployment.
