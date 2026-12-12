# M17-R4-H.5 — Economic and quality evaluation

Baseline: locally and core-production accepted H.4.2. This milestone adds offline operator tooling and evaluation records only. No app runtime, Router, provider dispatch, UI, authority, migration, environment or dependency changes. No paid test or redeployment required for the evaluation. Full economic acceptance is separate from implementation acceptance.

## Reproduce

- `pnpm benchmark:offline`: existing 13 correctness gates using actual pure production modules, recorded/reconstructed and synthetic evidence. No paid requests. Its revision remains H.4.2 because those runtime fixtures are unchanged.
- `node benchmarks/evaluate-production.mjs`: H.5 recorded case report (pure JSON).
- `pnpm benchmark:economics`: same evaluator through the root script.
- `pnpm verify:milestone-17-r4h5`: previous gates plus H.5 evaluator tests, included in `pnpm check`.

The nine cases in `benchmarks/recorded-baselines.json` are sanitized projections of owner-supplied production records. Exact task ID hashes bind later imports to the specific case; no raw owner, task, conversation, evidence or invocation IDs are added to the repository. These hashes are pseudonymous identifiers, not anonymity guarantees. Records are single live observations, not controlled trials; actual answers are missing except for H.4.1's pasted text. Earlier adaptive educational routing is exercised in the offline suite; its historical exact-task ledgers are not part of the nine-case registry. The H.4.2 recorded manager invocation is a projection of Query B, not a manufactured complete diagnostics export.

## Initial observed results (no new paid tests)

| Case | Structured ops | Outbound | Reuses | Lead prompt chars | Lead web calls | Typed facts |
|---|---:|---:|---:|---:|---:|---:|
| R4-G A | 1 | 1 | 0 | 8,481 | 1 | 0 |
| R4-G.1 A | 1 | 1 | 0 | 8,974 | 0 | 1 |
| H.4 A | 1 | 1 | 0 | 8,688 | 1 | 1 |
| H.4.1 A | 2 | 1 | 1 | 10,620 | 1 | 1 |
| H.4.2 A | 1 | 1 | 0 | Not invoked / no lead prompt | 0 (not invoked) | 1 |
| R4-G B | 12 | 2 | 10 | 32,697 | 4 | 0 |
| R4-G.1 B | 12 | 2 | 10 | 37,768 | 3 | 0 |
| H.2 B | 11 | 2 | 6 | 32,710 | 3 | 0 |
| H.3 B | 12 | 2 | 10 | 31,896 | 3 | 0 |

For H.2 B, only 8 observations have outbound/reuse telemetry; 3 stablecoin identity operations were blocked before dispatch. The one-per-observation retrieval comparison uses 8, not 11: 75% vs 83.33% for H.3 B with 12 measured observations. These are descriptive reductions relative to a hypothetical one-outbound-per-observation baseline, not a separate measured no-cache run. H.3 B protected specialist retained 15,935 evidence characters, same as lead, specialist prompt 21,606, combined prompts 53,502. Offline narrower projection passed but no live automatic narrowing established. Character counts cannot be converted to token or monetary savings without the ledger. H.2 B and H.3 B used different wording; the latter did not generate the 28 explicit scoped obligations. Representation is not semantic or financial completeness.

H.4.2 exact TVL live task completed on first attempt, all 12 context checks true, 7 canonical obligations, one exact provider snapshot, no downstream model, no lead search, one actual manager-plan ledger row supplied. No synthetic model record. Persisted audit records publication with both report message IDs; user-facing answer and crash recovery remain unreviewed. The prior H.4.1 task took approximately 18 s vs 5 s (displayed task times, ~72.22% observed reduction, not browser latency or a controlled benchmark). Both made one outbound provider request; structured operations fell 2 to 1. Evidence retrieval to assessment 206 ms for H.4.2; not total retrieval time. H.4.2 snapshot $347,995,613.948543; retrieved 19:06:37.522Z; provider measurement time unknown, independent corroboration not established. This is historical data, not current TVL.

H.4.2 Query B: 4,040 input, 413 output, 103 reasoning, 4,037 cache-write (30m), 0 cached input, 0 web search, latency 4,135 ms, completed, `gpt-6-sol`. Recorded configured estimate $0.01422850 = (3 × 2 + 4037 × 2.5 + 413 × 10) / 1,000,000. Reasoning/cache may overlap token categories; do not sum them again. No invoice or non-model cost supplied. Exact-task query returned one invocation; full export/linkage reconciliation still needed. Baseline monetary savings and commercial unit economics remain unknown, rather than inferred from characters or one sample.

## Existing-task ledger workflow (no AI credits)

`scripts/benchmark-economics.sql` is an owner-scoped SQL template. Fill the owner UUID and exact task IDs. The private, prefilled companion SQL supplied with the release is for the owner's authorized session only and is NOT included in the repository. It uses the nine known exact IDs (route ID is `route_${taskId}` in Router source; verify matches against the owner DB). Runs a read-only repeatable-read transaction, exact task join and owner filter; no prompts, creator knowledge, API keys or raw manifests exported. Includes every invocation status and model-run linkage only. Missing cases are listed explicitly. Save the single JSON result cell to a file outside the repository, e.g. `$HOME\Downloads\agentplace-h5-ledgers.json`. Do not save markdown table wrappers. No production deploy needed.

```powershell
cd C:\dev\agentplace
node benchmarks/evaluate-production.mjs "$HOME\Downloads\agentplace-h5-ledgers.json" | Set-Content -Encoding utf8 "$HOME\Downloads\agentplace-h5-evaluation.json"
```

Review and share only the compact evaluation output, not the raw export. It omits raw task, invocation and owner IDs. It validates case hashes, refuses unknown/duplicate/mismatched case or invocation IDs, uses the existing exact decimal ledger aggregator, retains all observed rows and statuses, and separates operation subtotals, complete estimates and reconciled costs. Imported H.4.2 results must agree with the recorded row; a discrepancy prevents comparison. Comparisons require both exact-task ledgers complete, terminal completed tasks, no failed/incomplete attempts, complete configured estimate and a matching known pricing version. Even then they are observational configured model estimate comparisons, not causal savings or invoice proof. Related lending prompts are not promoted to monetary comparisons. Failed/incomplete attempts and unknown charges remain visible. Empty or partial ledger is not free work. SQL validated against repository schema only, not executed against production here.

## Quality rubric and obligation reporting

`benchmarks/quality-reviews.json` records criterion-level manual review with basis and reviewer. Eight criteria: amount, exact scope, source attribution, retrieval time, measurement-time disclosure, material extra claims, completeness, presentation/delivery. Allowed states supported, contradicted, not established, not applicable, not reviewed. No composite score or automatic semantic judgment. H.4.1's pasted answer supports the first five criteria against the recorded snapshot; additional methodology, completeness and presentation not established. H.4.2 actual displayed answer missing: all eight not reviewed. Ask the owner to paste or screenshot the existing answer; no new paid investigation.

H.4.2 persists one verified typed fact but the legacy coverage labels remain 2 partial and 1 unverified. H.5 separately evaluates canonical audit obligations (fact support, attribution record, measurement-time unknown, conditional disclosure not triggered, exact scope, recorded read-only route). It never changes the production coverage counts, claims all seven obligations satisfied in the displayed report, or asserts transaction absence independently verified. Conditional disclosure and unknown timestamp are not missing financial values to invent. Current runtime reporting distinction remains a follow-up. Full displayed answer verification, controlled broader task quality, market-level coverage, automatic projection, live recovery, invoice reconciliation and non-model unit economics remain outstanding.

## Acceptance and next

Local acceptance: `pnpm check` and H.5 verifier. Evaluation acceptance: import available historical ledgers and assess completeness, explicitly carry forward gaps rather than rerun paid work. H.5 does not enable new model routes or eliminate the remaining Manager invocation. It does not change the runtime verification UI. Next R5 deep capability infrastructure (exact deployment, asset, reserve, rate and derivatives data) after owner reviews the report and economics; R6 recovery/cache, R7 budget enforcement, R8 admin operations, R9 economic acceptance, resume Builder. Decide separately if pre-Manager deterministic intent warrants its own milestone; no unapproved implementation now.
