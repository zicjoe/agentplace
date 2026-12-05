# M17 Stage 2C-B — Creator SDK Source Module Resolution Fix

## Failure observed

The dependency-backed build and typecheck completed, but `pnpm test` failed 5 of 349 tests (`344 passed, 5 failed`). Older M17 tests use native Node TypeScript stripping to import `packages/creator-sdk/src/index.ts`, while the new scenario-compliance API was exported by a relative `./scenarioCompliance.js` specifier. There is no `.js` file under `src/`, so Node 24 source-level tests raised `ERR_MODULE_NOT_FOUND`.

## Correction

- Use `./scenarioCompliance.ts` for the Creator SDK **source** re-exports.
- Enable `rewriteRelativeImportExtensions` **only** in `packages/creator-sdk/tsconfig.json` so TypeScript produces the required `./scenarioCompliance.js` import in compiled JavaScript.
- Add a regression test covering native source-level imports through the SDK index and the compiled-JavaScript specifier.
- No schema, API, scenario-evaluation, execution, wallet authorization, or Scheduler changes.

## Verification

The affected legacy and new scenario compliance tests are the primary regression target. Run the full `pnpm check` before pushing. A passing build alone is insufficient because the error occurs during the subsequent native source-level tests.

Stage 2C-B still requires PostgreSQL migration `0027_creator_scenario_verification.sql` when deployed. Ensure the Railway API executes its normal `pnpm migrate` pre-deploy step.
