# AgentPlace M17 Stage 2C-A — Direct Worker Routing TypeScript Hotfix

## Failure fixed

`pnpm check` stopped at `apps/worker/src/index.ts:1424` with six TypeScript syntax diagnostics (`TS1005`, `TS1003`, `TS1002`). The new fail-closed routing message was enclosed in a single-quoted TypeScript string while containing the apostrophe in `Worker's`.

## Correction

The routing-failure message is now enclosed in a double-quoted TypeScript string, without changing the text shown to users or the routing, job, or authority logic.

## Verification completed in packaging environment

- TypeScript compiler parsed 132 TypeScript and TSX source files: **0 syntax diagnostics**.
- Focused M17 direct-Worker binding, runtime-grounding, observability, and structured expertise tests: **15/15 passed**.
- Milestone verification scripts M12–M17 and M17 Stage 2A, 2A.1, 2B, 2C and direct-Worker: **passed**.
- Formatting, lint, and secret checks: **passed**.

The full dependency-backed `pnpm check` still must be run in `C:\dev\AgentPlace` before commit or deployment. No migration or Scheduler change is required.

## Production acceptance after deployment

Run one **new** Job from the installed private PegWatch Worker conversation. The lead must be PegWatch, with the exact installed version pinned. The Worker Methodology panel should confirm whether structured expertise was supplied to the completed model run. Historical Jobs retaining Crypto Researcher attribution must not be modified.
