# M17-R1 — Research completion hotfix (review candidate)

## Incident

A normal Manager question succeeds but comparative read-only research stops with the historical error: “Research model stopped before completing its response. The partial output was not published as a complete report.” The earlier provider billing errors are separate. The historical message does not preserve the actual provider incomplete reason or usage. The 2,500-token shared default is a strong candidate, not a confirmed production measurement. OpenAI's Responses API includes reasoning tokens in `max_output_tokens` and can return `status: incomplete` with `incomplete_details.reason`.

## Changes and operator controls

Built on the R1 Intelligence Diagnostics Hotfix. OpenAI web research now uses a distinct default output ceiling of 8,000 tokens (allowed configuration range 128–16,000) and maximum four built-in tool calls per response (range 1–8). Other providers and ordinary structured planning keep their original limits. This is a deliberately bounded trial, not a measured optimal cost/performance setting. `AI_MAX_OUTPUT_TOKENS`, timeouts, daily cost limit and task-call cap are unchanged. The new controls are optional; defaults are applied in code. Set `OPENAI_RESEARCH_MAX_OUTPUT_TOKENS=8000` and `OPENAI_RESEARCH_MAX_TOOL_CALLS=4` on the Worker if explicit configuration is preferred. Search is still required; prioritize primary evidence and concise complete coverage. The ceiling can allow more billable output per call than before; it is not a promise of lower costs. No automatic token-ceiling escalation.

Incomplete research returns a terminal model error for that provider response with safe diagnostics including provider, model, incomplete reason, output ceiling, returned token usage, reasoning tokens, observed search-call count, and response ID when provided. A different already eligible routed provider may still be attempted within the existing call budget. No automatic repeat of the same incomplete response when there is no fallback. Returned usage is persisted in the existing `model_run` table as failed, without partial report text. Before each routed invocation, check lease, Worker eligibility, cost and recorded call budget; a specialist preserves a lead slot. Existing coverage and publication requirements remain. No financial execution or authority changes.

## Acceptance

1. Run `pnpm check` on the full replacement. Deploy API, Worker and web from the same revision; check deployment completion. No migration or dependency changes.
2. Use OpenAI only with a positive API balance. Record balance and time. Submit one fresh Manager request: compare Aave lending and Uniswap liquidity for $1,000 USDC on Arbitrum; explain returns, risk, withdrawals and beginner suitability; no transactions. Confirm complete answer, preserved sources, truthful evidence gaps and no financial execution.
3. If it fails, retrieve the new task `lastError` (no second paid run). The new diagnostic should show `reason` and output usage for an incomplete response. For `reason=max_output_tokens`, compare usage to the configured ceiling. A different reason must not be treated as token exhaustion. Check Worker deploy revision if only the old generic error appears.
4. Compare actual OpenAI usage against recorded runs. Then test the Aave/Compound multichain comparison once if the first case succeeds. Do not accept production until both pass.

## Remaining limits

No live provider calls were made by the development environment. Provider support for configured model IDs and the resulting latency, cost, and quality require production acceptance. The output ceiling is not a total-dollar or whole-Job budget. Web-search charges, pricing accuracy, all other failed invocations, concurrency reservations, exact lending-market adapters and resumable partial research remain future work. The returned usage of an incomplete response is recorded only if its current lease and database write succeed. The fix is not a full economic audit and cannot recover already failed reports. A report which reaches the new limit still stops truthfully rather than being falsely marked complete. The original production incomplete reason cannot be recovered from the historical error string alone.
