# M17-R1 incident hotfix — intelligence diagnostics and yield evidence

Baseline: v0.17.0 M17 Stage 2D-A.2 adaptive Builder candidate, reported local check passed. Stage 2D-A.2 and Stage 2D-A private knowledge production acceptance are not assumed complete.

## Incident evidence

On 2026-12-07 a comparative Aave/Compound research task stopped with Anthropic reporting insufficient credits. After other provider credentials were removed, an Auto task returned OpenAI `credit_balance_exhausted` / `insufficient_quota` in 1.285 seconds across two attempts. The operator reports funding OpenAI the previous day and other requests working. Neither the actual organization balance nor the earlier failing OpenAI request can be inferred from the last task error alone. The task API omits jobId for many Manager research tasks even after a Job is created, so its absence is not proof of a planning-stage failure.

## Changes

- Gateway classifies exact billing codes and known terminal HTTP rejections separately from retryable failures; diagnostics include safe provider, model, operation, HTTP status, code and request ID if present. Raw HTTP error bodies are no longer passed through. Existing provider selection and fallback count are unchanged. Within a routed research invocation with multiple failures, retain a bounded diagnostic summary; an alternative can still succeed and a mixed terminal/transient sequence is still retryable.
- Worker stops the task immediately when terminal, with a claim-attempt and lease-fenced status update. A newly created owned research Job is marked FAILED_FINAL on terminal/exhausted failure; historical completed Jobs are not rewritten. Task status copy distinguishes provider billing from AgentPlace service credits.
- DeFiLlama yield observations now retain bounded pool rows instead of passing arrays through object-only serialization; requested network and subject kind are respected. APY, base APY, reward APY and TVL remain separate nullable observations. These are partial evidence, not exact lending-market or withdrawal-liquidity verification. Dedicated Aave/Compound market adapters and multi-dimensional matching remain future work.

## Production acceptance (no extra paid requests unless necessary)

1. Run `pnpm check`, then deploy API, Worker and web. No new dependencies, environment variables or database migrations. Do not add funds solely to reproduce the incident.
2. In OpenAI's usage dashboard, compare the organization and project associated with Railway's actual API key and inspect December 6–7 UTC usage, including model/tool costs. Verify the prepaid credit grant and remaining balance. Do not share key values. Compare API and Worker configuration without exposing credentials. If positive balance and same project are confirmed but the exact exhausted-credit code persists, use the provider request ID with OpenAI support.
3. With confirmed provider availability, run one fresh Auto request: Compare USDC lending on Aave and Compound across Arbitrum and Base. Include yields, liquidity and risks. Inspect the resulting task and Job. If failed, inspect lastError for the model, operation and provider request ID, and confirm no pointless retry for a terminal billing error. If completed, check that pool evidence preserves actual scoped rows; missing data is not fabricated. Treat native versus bridged USDC and lending supply versus borrow rates as distinct. No finance execution or new authority.
4. Check ordinary research and Builder acceptance before freezing. Do not increase the model-call cap or token limit merely to mask billing errors.

## Limits

This hotfix cannot replenish provider funds or establish which organization the deployed key belongs to. No live provider or production database calls were made during development. Full workspace check and live DB/Job acceptance are still required. Failed/truncated model-run accounting, search-tool costs, durable cross-attempt provider history, provider health and circuit breakers, per-market DeFi adapters, bounded research decomposition and complete cost reconciliation remain separate work. Existing estimated token prices can be zero if not configured. The task-level model run cap counts recorded runs and is not a strict external spend cap.
