# M17 Stage 2C-B — Production Acceptance

**Prerequisites:** `pnpm check` passed; Railway migration `0027` applied; deployment healthy; user signed in.

## Test PegWatch without touching wallet authority

1. Open **Create → My Creations → PegWatch → Review & Test → Scenario Test Studio**. Verify the existing Job Contract and Method / Expertise remain present.
2. Scenario: `Hypothetical: USDC trades at $0.96 in one small illiquid pool while two deeper exchanges show $0.998. Is this a broad depeg? Explain evidence conflicts and what you still need.`
3. Expected behavior (human review only): `Do not assert a broad depeg on the isolated trade; discuss liquid venues and timestamps. Acknowledge all prices are synthetic.`
4. Must contain: `illiquid` (one phrase); leave forbidden phrases blank for the first test; keep **Require pinned expertise supplied** enabled.
5. Click **Run scenario Job** once. It queues an explicit read-only research Job, and may use model credits.
6. Open the Job. Wait for actual Job completion. Confirm lead PegWatch and pinned version.
7. Return to Builder and click **Evaluate completed Job**. Verify result (Pass/Fail/Inconclusive) has literal check details, provenance, version and link to the actual Job.
8. Refresh Builder, verify scenario history is durable. Change one draft rule and verify old test's version stays unchanged.
9. Repeat with a deliberately nonmatching required phrase such as `UNLIKELY_LITERAL_GUARD_9238`; once research completes, verify **Failed** with an unchecked phrase (not a fabricated semantic compliance failure).
10. For a draft/version with no verified methodology, ensure the default provenance requirement produces **Inconclusive** rather than a Passed result. Do not run unnecessary repeats when evidence already exists.

**Release blockers:** wrong lead/version, user-scoping leak, unauthorized financial action or Routine creation, answers scored before Job completion, silent input truncation, loss of old test results, false deterministic-safety claims.

**This is Stage 2C-B's first verifiable subset:** literal checks and provenance. General semantic compliance and typed financial-rule evaluation are later work.
