# M17-R4-E.1 — Capability-first acceptance stabilization

Baseline: M17-R4-E review candidate, locally accepted by the operator. R4-E production evidence supplied for the Aave versus Uniswap comparison shows collection-local snapshot reuse, connector compatibility filtering, and a deterministic hypothetical return. Test A (exact TVL), Test B (four lending markets), and associated invocation usage have not yet been provided. This is a narrow diagnostic stabilization, not R4-F implementation or full R4-E acceptance.

## Decisions

- A protocol family is not a version or a deployment. Keep the existing exact/partial/unavailable rules and fallback behavior. Do not choose a version by row order, TVL size, or merely because one row contains chain TVL. Preserve candidate diagnostics for a bounded set of possible matches, with total and omitted counts. Candidate TVL is strictly a requested-scope provider observation, not a verified family total, a market-level liquidity estimate or independent corroboration.
- `protocolResolution` records the reason, scope, match basis and up to five candidate identity/TVL observations in the durable evidence and the lead research manifest. Malformed or oversized candidate identifiers are omitted rather than truncated. Diagnostics are subject to the existing evidence packet budget. Exact observations continue to be eligible only under the existing narrow TVL policy.
- `identityResolution` records a blocked provider dispatch due to a pinned-token conflict or unresolved token identity. No token-specific identity guard is bypassed. It does not imply zero earlier identity-resolution requests. Native and bridged stablecoin identity remains a deeper resolver task.
- The fresh read-only DeFi shortlist recognizes the exact standalone TVL question form already used by the capability-first policy. Contextual, bound, prior-instruction and operationally sensitive cases retain the full catalog. All canonical IDs remain discoverable; the Router remains authoritative.
- `optionalSearchBlockers` and `candidateExactTvlEvidenceCount` expose the existing optional-search decision without relaxing any eligibility condition. An empty blocker list indicates policy eligibility, not a guarantee of zero web searches or a verified answer. Metered provider usage is still authoritative for actual reported search consumption. No model invocation, extra external request, migration, dependency, model budget or authority change is introduced.

## Acceptance

1. Before spending credits, recover existing R4-E Test A and B research manifests and their associated invocation records with `scripts/r4e-acceptance-report.sql` or the Railway data view. The SQL uses an owner/task match and separate result sets; it includes prior records without the new diagnostic fields. Review only your own records and do not share credentials or other users' information.
2. Run `pnpm check`. After deployment, test in separate fresh Auto conversations only if the existing records are insufficient or new fields need verification:
   - What is the current TVL of Aave V3 on Arbitrum?
   - Compare USDC lending on Aave and Compound across Arbitrum and Base. Include yields, available liquidity, withdrawal conditions and risks. Support your findings with verifiable evidence. Do not execute any transactions.
3. Inspect the research manifest and actual invocation records. Expect a verified exact TVL observation only if the data supports it; otherwise inspect the explicit blocker/reason. Optional search may still use the tool. The four yield scopes should be represented, unavailable evidence limitations visible, and the broad comparison must still require web research. Review the final report for appropriate treatment of partial observations, candidate versions, and unavailable metrics.
4. Test C's connector exclusion, shared snapshots, and arithmetic were previously demonstrated. Do not rerun solely to duplicate those results; use a new Test C only if testing new resolution diagnostics specifically requires it.

## Limitations

This release makes protocol resolution failures diagnosable; it does not resolve arbitrary protocol families to canonical deployments or fix native/bridged USDC resolution. No live candidate dataset or exact Test A/B answer has been verified here. The tests use local fixtures and mocked provider responses. R4-F remains deferred until production evidence is assessed. Provider bill reconciliation, full production economic acceptance, report quality and deployment environment classification remain open.
