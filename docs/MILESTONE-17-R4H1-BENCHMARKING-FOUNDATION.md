# M17-R4-H.1 — Benchmarking foundation

Baseline: accepted R4-G.1, 541 files, archive SHA-256 `4be1d13b85dc6bc53c0fc1b566bd00d5433e36679e370120393320b52a09ad86`. H.1 adds operator/test tooling only, no application runtime changes, migrations, dependencies, environment requirements, authority changes or additional paid calls.

## Reproduce offline

Run `pnpm benchmark:offline` or `node --disable-warning=ExperimentalWarning --experimental-strip-types benchmarks/run.mjs`. The latter emits pure JSON suitable for a file. `pnpm verify:milestone-17-r4h1` runs the correctness gate; it is included in `pnpm check` alongside the unit tests. A failed gate exits nonzero. The runner invokes actual pure production modules, not static assertions of expected metrics. It is a standalone process using fixture-only model configuration and a rejecting fetch implementation, not a production Worker or a provider replay. No credentials, live database or internet are needed. Node 22.12+ as in root package contract.

## Methodology and gates

`benchmarks/recorded-baselines.json` contains four sanitized projections from owner-supplied December 12 R4-G and R4-G.1 lead manifests. No owner IDs, conversation IDs, task IDs, raw creator knowledge or secrets are included. The recorded A/B prompts are represented by their Manager requirements; source manifests are not raw provider responses. The runner reconstructs typed TVL evidence from R4-G.1 A and uses synthetic partial/unavailable pool observations for B. Both B requirement decompositions are exercised. Synthetic evidence and measured historical manifest metrics remain distinct. The timestamp for TVL verification is fixed to the recorded assessment time, not today's wall clock.

| Case | Correctness threshold |
|---|---|
| Education | Standalone compact and contextual full planning |
| Exact TVL | One exact typed fact with correct value, unknown provider time, deterministic renderer |
| Fact independence | Exact fact retained under ineligible rendering |
| Negative facts | Zero typed facts on stale, conflicting, omitted, foreign task or recovered evidence |
| Matrix | All 28 distinct obligations represented, none omitted, explicit missing scope, each scope classified correctly; 0 false verifications |
| Arithmetic | $1,000 × 3.2% = $32 gross illustration, not verified market |
| Ambiguity/recovery | Ambiguous protocol not promoted, failed mock retrieval evicted, successful collection-local reuse |
| Collaboration | Remove synthetic overlap only in automatic mode; retain explicit team; reserve lead call |

Evidence packet cap 18,000 characters; all four fixture partial yield scopes retained. `benchmarks/offline-baseline-r4g1.json` freezes this initial offline measurement for later like-for-like comparisons. Prompt characters and requirement row count are descriptive metrics, not cost estimates or fixed performance targets. Correctness gates precede optimization. H.2 may change row count without changing required obligations. Existing targeted R4 tests cover additional cases, including identity guards and mocked provider responses; full database, actual provider failure/recovery, semantic answer quality and live automatic overlap are not established by this runner. H.1 does not normalize duplicate rows, implement Worker-specific projection or skip research invocations.

## Historical observed baseline (one sample each)

| Metric | R4-G A | R4-G.1 A | R4-G B | R4-G.1 B |
|---|---:|---:|---:|---:|
| Lead prompt characters | 8481 | 8974 | 32697 | 37768 |
| Lead web calls (provider reported) | 1 | 0 | 4 | 3 |
| Typed facts | 0 | 1 | 0 | 0 |
| Requirement rows | 3 | 3 | 12 | 19 |
| Scoped obligations | unknown | 0 (general profile) | unknown | 28 |
| Structured outbound attempts | 1 | 1 | 2 | 2 |
| Snapshot reuses | 0 | 0 | 10 | 10 |

All four historical samples lack complete task-level ledger and displayed answer in the supplied manifests. Do not derive tokens, cost or wall-clock latency from characters, source counts or lead-only usage. Retrieval-to-assessment interval is not end-to-end latency. Do not score partial/unavailable observations as verified; record quality separately with a human review rubric in H.5. Scoped obligations are representation, not satisfaction. Known snapshot groups are not independent source groups.

## Read-only economic metrics using existing tasks

The existing psql exporter `scripts/agentplace-production-diagnostics.sql` now includes task creation/completion timestamps, invocation task IDs, recorded pricing and exact decimal cost strings. It keeps the existing owner filter and report identifier for compatibility. Run in an authorized connection with `owner_id`, exact task ID in `search`, and `max_tasks=1`; export the JSON to a private local file. For example:

```text
\set owner_id '<your owner UUID>'
\set search '<exact task ID>'
\set max_tasks 1
\o agentplace-benchmark-task.json
\i 'C:/dev/agentplace/scripts/agentplace-production-diagnostics.sql'
\o
```

Then `node benchmarks/summarize-export.mjs <export.json> <exact-task-id>` produces a compact aggregate without raw prompts or task IDs. `pnpm benchmark:ledger <export.json> <exact-task-id>` is an alternative. SQL was checked against migration schema, not executed against live DB. Old exports lack the new task and scope metadata: re-export existing tasks rather than rerunning research. Review before sharing; do not share credentials or raw creator IP. Do not use another owner's ID.

One exact task, unique invocation ID, every status including failed/incomplete/pending, no legacy model_run double count. Null remains unknown; even empty ledger is not proof of free execution. `exportLedgerComplete` means an owner-scoped all-task-row export with at least one invocation, terminal task, no pending invocation and no unmatched model_run; it is not proof against missing upstream records. Known subtotals carry row counts and total stays null for missing inputs or incomplete tariff. Estimated and reconciled totals remain separate; exact decimal strings avoid floating-point summation. Token totals count reported values only; reasoning/cache may be subsets, never add to input/output. Web counts from observed output items are not accepted as authoritative totals. Invocation latency sum is not wall clock; task created-to-completed includes queue time, not client latency. Non-model expenses and answer quality remain unknown. No paid live benchmarks until separately approved.

## Next steps and handoff

H.2 requirement/context deduplication with all qualifiers, explicit scope and global restrictions preserved; slash-form scope regression; compare same fixture metrics after changes. H.3 role-specific projection and private expertise boundary. H.4 deterministic fast path with audit and existing authority. H.5 controlled economic/quality assessment using exact task ledgers and reviewed displayed answers. R5 deeper market identity and financial data, R6 caching/recovery, R7 budget enforcement, R8 administrator console, R9 production acceptance, then Builder. No existing production acceptance items are silently closed.
