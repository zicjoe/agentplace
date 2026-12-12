# M17-R4-H.4 — Deterministic Intelligence Fast Path

Status: review candidate; offline checks are not production acceptance.

## Scope and rationale

R4-G.1 recorded an exact DeFiLlama provider snapshot for Aave V3 on Arbitrum and rendered the answer deterministically after a model invocation with zero provider-reported web searches. The initial H.4 implementation moves sufficiency assessment ahead of that downstream invocation. The Manager planning call, Router, read-only retrieval, provider provenance, eligibility, budget and lease checks remain. Do not describe this as a fully model-free task or as a measured cost saving.

`deterministicTvlFastPath` in `packages/intelligence/src/coverageVerification.ts` reuses the typed coverage verifier. It recognizes the existing exact TVL question grammar and an explicit allowlist of full, narrow requirement forms (including both recorded production A forms). Unknown qualifiers, even if they contain TVL/source keywords, fall back. This is deliberately not general semantic sufficiency. The first release permits exactly one planned TVL step and one included, eligible, verified observation, no other steps/observations, known plan gaps, unavailable required capabilities or calculations. Existing source/implementation/scope/fingerprint/exact version/freshness guards apply; no selection from conflicting or multiple snapshots. The provider measurement time remains unknown. Retrieval time is not market-data age. No claim of independent corroboration or withdrawable liquidity.

`apps/worker/src/index.ts` adds a new policy marker to new Manager snapshots; old/recovered plans retain existing behavior. The branch runs before specialist collection and lead research. Only first-attempt, fresh, single-user-message Manager tasks with Auto provider and no explicit model, prior Job, bound Worker, explicit collaboration or private creator context are considered. Requires a routable read-only plan containing only allowed TVL/web read capabilities, one pinned installed built-in Crypto Researcher release `wv-researcher-1`, no proposed or actual supporting Workers, and Router selective automatic context. Uninstalled or changed Worker version uses fallback. Existing cost/call ceilings are not relaxed. Arithmetic fast paths, broader protocol requests and direct Worker or Routine contexts are deferred.

## Durable result and recovery

Migration `0033_deterministic_research_result.sql` adds nullable `intelligence_task.deterministic_research_result` JSONB. It is a non-model execution audit, not a billing record. In `deterministicResearchCommit.ts`, the commit callback runs inside the existing DB transaction helper. It checks the current owner/task attempt and lease, new plan marker, user message and conversation ownership, Job/route/Worker version and current eligibility state, the exact persisted evidence payload and retrieval time, and ledger records (a completed Manager call and no prior downstream invocation/run). The runtime checks marketplace eligibility before the transaction. The callback locks relevant rows and requires expected row counts. It writes both report messages, conversation activity, stage labels/status, Job events, Worker release, Job completion, and task completion plus audit atomically. The Job report hash covers the exact report text, not the title-prefixed origin message. Deterministic work creates no synthetic model_run or model_invocation; the Manager ledger remains authoritative for its own usage. The branch returns before ordinary research completion. Existing Job source evidence is already persisted before this transaction.

If the transaction fails, the database transaction helper rolls back publication; no partial deterministic completion is intended. The existing task retry policy applies; a reclaimed pre-commit task is not fast-path eligible and may incur ordinary retrieval/model expense. A committed task and Job are both completed, preventing normal queue reclaim. Live database/crash behavior is not yet verified. There is no new recovery framework or global concurrency-safe budget reservation. Deployment between active investigations is recommended. The initial Manager call and structured provider retrieval may still have costs; only downstream lead-model call avoidance is intended.

## Diagnostics and acceptance

After local `pnpm check`, apply migration 0033 through the approved production migration process before enabling the new Worker; verify the migration and API/Worker/Vercel deployment. No new environment variables/dependencies. Use a fresh Manager conversation, Auto, installed active Crypto Researcher and exactly:

> What is the current TVL of Aave V3 on Arbitrum?

Do not repeat paid tests to force eligibility. If the Manager's wording or route is outside the narrow policy, normal research is correct; inspect its `deterministicFastPath.blockers`. A successful deterministic task is recorded in `intelligence_task`, not a lead model_run. In authorized owner-scoped SQL:

```sql
SELECT id, status, created_at, completed_at, deterministic_research_result
FROM intelligence_task
WHERE owner_user_id = '<owner-uuid>'::uuid
  AND deterministic_research_result->>'policyVersion' = 'm17-r4h.4-v1'
ORDER BY created_at DESC LIMIT 1;
```

For the exact task, use `SELECT * FROM model_invocation WHERE owner_user_id = '<owner-uuid>'::uuid AND task_id = '<task-id>' ORDER BY created_at;` and the corresponding model_run rows. The updated read-only `scripts/agentplace-production-diagnostics.sql` includes the audit, migration history, exact task ledger and fallback diagnostics. Check the actual user-facing answer and task/Job completion; compare the Job report hash if required. Successful fast path: one typed fact with source and retrieval time, provider measurement time unknown, `leadExecutionMode=no_model_invoked`, `leadWebSearchCountBasis=not_invoked`, `leadWebSearchCalls=0`, `avoidedLeadModelInvocations=1`, no downstream research or correction rows. Manager calls may include attempts/fallbacks; do not assume exactly one task-wide invocation. The result is an exact provider snapshot, not guaranteed latest underlying market state. Actual savings require ledger comparison in H.5.

## Offline evaluation

`pnpm benchmark:offline` includes the recorded H.4 TVL fixture reconstructed from R4-G.1, ten blocked alternatives, the prior ten correctness gates, and sanitized H.3 protected-team baseline. The fixture demonstrates a branch decision of one potential downstream invocation avoided, not a real dispatch, live latency or financial savings. Tests exercise the pure eligibility engine and mocked SQL row-count guard sequence; they do not execute PostgreSQL or prove real transaction rollback or deployed runtime behavior. `pnpm verify:milestone-17-r4h4` is included in `pnpm check`. The prior R4-G source assertion now targets the real legacy report publication call rather than the first diagnostic occurrence of a message ID; prior model-path guarantees remain.

## Deferred

H.5: actual task ledger, answer accuracy/usefulness, latency, estimates versus reconciliation, live automatic specialist selection/projection and controlled economic comparison. H.3 protected-team sample had 10 unscoped requirement rows and zero explicit matrix obligations because the shorter prompt omitted the bounded explicit per-market clause; all seven dimensions appear in Manager text and all four scopes are mapped in the planner, but semantic completeness not independently established. Keep as regression input for future structured planning; do not claim this issue fixed by H.4. R5 canonical deployment/market/token resolution and lending/perps data, R6 durable cache/recovery, R7 atomic budget enforcement, R8 admin console, R9 production acceptance, resume Builder. No financial authority expansion.
