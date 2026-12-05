# M17 Stage 2B — Production Acceptance

**Prerequisite:** Latest candidate passes `pnpm check`; Vercel/Railway deployments are healthy. The previous PegWatch/AEGIS Builder URLs should still resolve.

## Minimal production acceptance (no external payments or trades)

1. **PegWatch continuity:** Open *My Creations → PegWatch*. Refresh. Verify the same conversation, USDT/USDC, Ethereum/Arbitrum, on-demand-only status, Anti-jobs and prior Method / Expertise are preserved. Do **not** create a second PegWatch.
2. **Teach a typed exception:** In PegWatch, send: `Add a private exception: one briefly distorted stablecoin price in a single illiquid pool must not be called a verified market-wide depeg. Keep everything else unchanged.` The right panel should show an **Exceptions** group and no loss of existing methods/Anti-jobs.
3. **Teach evidence and example:** Send one message: `Add an evidence requirement: include observation timestamps and corroborate a 15-minute depeg with two independent liquid sources. Add this hypothetical example: a price of $0.965 in one tiny pool while two deep markets remain near $0.999 must be reported as conflicting, not an established depeg.` Expect **Evidence requirements** and **Examples** in the same draft. No live price should be invented.
4. **Update just one entry:** Say `Refine the illiquid-pool exception to require a second independent liquid market observation; do not replace the other rules.` Confirm the entry's stable identifier remains and its item revision advances, without erasing the previous method.
5. **Refresh and history:** Refresh PegWatch; the structured entries and exact text must remain. Expand **Draft history**. New revisions should appear. Returning via bookmarked URL must restore the same draft.
6. **Additive template:** Choose *Browse templates → Research & Briefing*. Ask it to adopt compatible evidence-reporting guidance only. Earlier exception, evidence and example entries must remain.
7. **Undo:** Explicitly ask Builder `Undo the last draft change.` The previous draft should return. Existing financial Anti-jobs and authority defaults must not disappear. Do not infer success from AI text alone; inspect the draft after refresh.
8. **Capacity:** A large teaching instruction over 8,000 characters should remain in the composer and show the known limit, without being submitted or silently cut. Do not intentionally generate 64 live entries; the SDK regression covers that boundary.
9. **Concurrency:** With PegWatch open in two tabs, make a saved change in tab A. Attempt to save from the stale tab B. Expect a clear conflict rather than overwriting A; reopen the latest draft to continue. Preserve any unsent text before refreshing.
10. **Release boundary:** Do **not** install, test, publish, or trade as part of these acceptance steps. Confirm that the Builder didn't activate a Routine or request wallet permissions.

## Expected report

Report: exact AI response, updated structured sections, whether entry revisions survived refresh, whether history populated, and any unexpected 409/error. A response that says “saved” while the right-hand draft did not change is a failure.

## Acceptance classification

- **PASS:** All existing PegWatch restrictions preserved; new typed entries persist; one-entry edits remain precise; revision history is owner-scoped; no authority expansion.
- **FAIL:** Lost data, invented evidence, silent truncation, wrong Worker restoration, duplicate drafts, removed financial restrictions or automatic installation.
- **NOT YET TESTED:** Deterministic risk-scoring enforcement or file-knowledge import. These are separate later gates, not implied by Stage 2B persistence acceptance.
