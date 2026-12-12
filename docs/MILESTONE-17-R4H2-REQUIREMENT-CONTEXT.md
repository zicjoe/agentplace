# M17-R4-H.2 — Requirement and context optimization

Status: review candidate; accepted H.1 baseline, local full check and production acceptance pending. No migration, dependency, environment, Router permission, payment, signing or execution changes. No new paid model operation.

## Scope

The recorded R4-G.1 four-market lending case had 19 requirement rows (7 scoped templates, 2 global rows and 10 planner rows). Preserve all 28 scoped obligations, full original request, unique qualifiers, and existing explicit team/read-only restrictions. Do not infer that a market exists or that a candidate pool verifies APY. H.3 evidence projection and H.4 invocation bypass are not implemented here.

## Implementation

- `researchCoverage.ts` adds a bounded full-sentence merge policy. Recognized planner rows merge into existing templates only when the corresponding dimensions are present. Market-identity list merging requires exact coverage of the explicitly requested protocol/network pairs. Retain per-figure source/time, precise asset and market, liquidity/TVL boundary, utilization definition/time, withdrawal constraints, smart-contract/liquidity risks, and uncertainty qualifiers. Keep distinct attribution and source reconciliation rows verbatim. Transaction prohibition is preserved explicitly. Other planner wording remains separate subject to existing observable overflow bounds. Do not perform fuzzy semantic deduplication.
- Record `requirementContextOptimization` (`m17-r4h.2-v1`), normalized planner ordinal to target IDs, rule, serialized length, and lead coverage component lengths. Existing completeness and coverage policy versions remain unchanged. The research plan's advisory association policy advances to `m17-r4h.2-v1`: known protocol/Base slash forms count as network syntax, including `Aave/Base supply APY`. Explicit `appliesTo` still takes priority; arbitrary mixed unscoped natural-language pairs are not fully semantically resolved.
- `compactResearchRequirementRows` defines repeated identical scope groups once; keeps full `appliesTo` arrays and stable IDs in data. Lead system instructions reference the user-bundle contract instead of repeating all rows. Coverage correction retains its own complete compact contract. Distinct specialist assignment query references its IDs rather than repeating their prose; original request, goal, evidence, private-context boundaries and provider/authority checks remain intact.
- Stamp new full Manager plans with the H.2 policy in the existing durable snapshot before saving it. Pre-H.2 snapshots without the marker keep their prior requirement decomposition; repeated H.2 plans reuse the policy. This is compatibility protection, not a full live recovery test. No new DB columns. Prefer deploy between active investigations.
- Owner-scoped read-only diagnostics exporter includes the optimization field; historical export identifier is retained for compatibility.

## Offline comparison

Same recorded planner inputs and reconstructed/synthetic evidence, no live network requests. H.1 baseline component lengths were computed by invoking the exact accepted H.1 `researchCoverage.ts` with the preserved planner fixture, original request, subjects and no non-live capability entries. `benchmarks/requirement-context-baseline-r4h1.json` is frozen. The new benchmark executes the current production requirement functions, not a model simulation. Results:

| Metric | H.1 | H.2 |
| --- | ---: | ---: |
| Requirement rows | 19 | 11 |
| Explicit scoped obligations | 28 | 28 |
| Merged planner rows | 0 | 8 |
| Omitted planner rows | 0 | 0 |
| Requirement text in user bundle | 2,966 chars | 2,185 chars |
| Lead system coverage-instruction component | 4,260 chars | 1,447 chars |
| Combined measured components | 7,226 chars | 3,632 chars |

Reduction = (7,226 - 3,632) / 7,226 = 49.74%. This is a component-level, same-fixture comparison, NOT total prompt characters, tokens, billed cost, latency, model quality or projected production savings. H.1 frozen offline and production baselines remain unchanged. All earlier eight gates plus the new context gate pass. New five tests cover merges, unique qualifiers, negatives, missing dimensions/scopes, slash/financial Base, scope group isolation and durable policy contract. Broader suite: 439 pass, 4 missing compiled modules, 1 skipped; full dependency-backed build not available in review environment.

## Owner acceptance

1. Extract complete replacement over `C:\dev\agentplace`; run `pnpm check`, `pnpm benchmark:offline` if desired. New verifier runs during check.
2. Commit/deploy API, Worker and frontend using operating guide (no new env or migration). Avoid replacing running investigations if possible. Confirm health and existing migration baseline.
3. One fresh Auto Manager investigation using the exact recorded four-market collaborative lending prompt. Preserve original explicit Crypto Researcher/DeFi Manager team and no-transaction restriction. Do not repeat prior exact TVL paid tests just for H.2; offline TVL gates still pass. Export latest lead `model_run` manifest with `requirementContextOptimization.policyVersion = 'm17-r4h.2-v1'`; inspect completeness, per-scope assessments, collaboration, actual prompt lengths, invocation ledger and final user-facing answer. Expect 28 scoped obligations and no omitted requirements for the same supported prompt; do not demand exactly 11 rows if Manager uses different wording. Verify that unique qualifications and attribution survive. If the final answer omits work or the policy blocks new scopes, do not certify quality. Existing ledger data can be exported without additional AI calls.
4. H.3 after H.2 core acceptance: specialist-specific evidence projection, respecting private knowledge, assignments, shared fingerprints and unresolved scope. No economic claims until actual invocation accounting and usefulness are evaluated.

## Limitations

Exact bounded merge grammar intentionally leaves unfamiliar phrasing separate. General semantic equivalence/intent completeness, deeper financial market observations, live model quality, ledger totals, invoice reconciliation, automatic specialist overlap reduction in production and end-to-end recovery are not established. Existing paid coverage-correction fallback can still run. No new operations were added. Do not equate reduced text with lower billed cost or increased verification.
