# M17-R5-A — Canonical protocol and deployment identity

Source-pinned review candidate, 2026-12-14. Based on the locally and economically accepted R4-H.5 archive. No migration, new dependency, new environment variable, transaction or authority change. R5-A introduces a bounded reference registry and an operator read-only verifier; it is not an exhaustive protocol catalog or a lending-market data adapter.

## Domain and scope

`packages/intelligence/src/protocolIdentity.ts` separates family ID, explicit version, network/chain reference, deployment ID and Comet market key. The two Aave V3 core Pool deployments and four Compound III USDC-family Comet deployments are the initial reference set. Other markets and networks remain outside the reference registry, not necessarily nonexistent. Aave core Pool identity does not establish a reserve. A Compound Comet base-token expectation does not constitute the full token registry planned for R5-B. EVM addresses are chain-qualified; the same address on different chains is not the same deployment.

- Family-only requests, missing network, and unqualified Compound version requests retain ambiguity. Exact aliases are bounded, not general semantic parsing. The `usdc` Comet market key is distinct from `usdc.e` and `usdbc`. Never select a deployment merely because it is the only included reference record.
- Registry validation rejects duplicate IDs/roots on the same chain, duplicate base asset expectations within the initial same-chain Comet set, invalid contract fields, inconsistent network and source metadata. Unsupported chains do not map to Arbitrum One or Base Mainnet.
- DeFiLlama mapping is version-aggregate only. Recognized deployment-specific TVL/metrics are blocked instead of replacing them with version totals. Wrong explicit registered contract, unsafe network alias and mapped provider slug conflict fail closed. Generic protocol/version aggregates still use existing R4 routes. Unregistered protocol discovery is retained. Yield observations remain candidates, not verified market observations.
- `deploymentIdentity` is compact context in existing persisted `intelligence_evidence.data`, general research model-run manifest and deterministic task result. There is no additional evidence row or model invocation; Router remains authority for routes and capability eligibility. The existing evidence status is for the financial provider observation, not onchain deployment confirmation. No new connector is advertised.

## Source provenance and controlled review

Initial registry release `2026-12-14.1` was locally content-hashed. The seed contains manually transcribed reference fields from the following official source views reviewed on 2026-12-14 (web views may be cached; review date is not publication date):

- https://github.com/aave-dao/aave-address-book/blob/main/src/AaveV3Arbitrum.sol — `POOL`, `POOL_ADDRESSES_PROVIDER`; legacy `USDC_UNDERLYING` is also the reference bridged-token address used for the Arbitrum USDC.e Comet expectation.
- https://github.com/aave-dao/aave-address-book/blob/main/src/AaveV3Base.sol — `POOL`, `POOL_ADDRESSES_PROVIDER`.
- https://raw.githubusercontent.com/compound-finance/comet/main/deployments/arbitrum/usdc/roots.json and `configuration.json` — Comet and `baseTokenAddress`.
- https://raw.githubusercontent.com/compound-finance/comet/main/deployments/arbitrum/usdc.e/roots.json — Comet. Its `configuration.json` could not be opened in this environment; the expected base-token address is cross-referenced from the Aave Arbitrum registry and must be checked against the pinned Comet configuration.
- https://raw.githubusercontent.com/compound-finance/comet/main/deployments/base/usdc/roots.json and `configuration.json` — Comet and base-token address.
- https://github.com/compound-finance/comet/blob/main/deployments/base/usdbc/roots.json and https://raw.githubusercontent.com/compound-finance/comet/main/deployments/base/usdbc/configuration.json — Comet and base-token address.
- https://aave.com/docs/aave-v3/smart-contracts/pool-addresses-provider and https://docs.compound.finance/ — deployment relationship/reference semantics.

The initial packaging environment could not access the raw source artifacts directly. The operator's 2026-12-14 source-review output subsequently provided both immutable revisions, ten raw SHA-256 values, and no contract discrepancies (including the previously unconfirmed Arbitrum USDC.e configuration). These exact source pins have been incorporated into registry release `2026-12-14.2` without changing any deployment identity or address. Aave revision: `c0c9dadeae4927e08035b1cce8f4342bf1ecc519`; Compound revision: `f766f51583c23acc33b2a7824654ef2029a96804`. New registry digest: `8b9af044e19ef0724db8cf9c8cfceefe0158ca266ca01654d1cba52e4d4c7d66`. Upstream bytes have not been independently re-fetched by the packaging environment; pins are based on the operator's report. The registry digest hashes locally stored records, not upstream source bytes. `registry_resolved` does not establish current onchain state or safety. Source status `pinned` denotes the stored revision and artifact digest, not a live source fetch. No automatic source promotion.

Run from the repository root using Node 22.12+:

```powershell
node --experimental-strip-types scripts/protocol-registry-review.mjs |
    Set-Content -Encoding utf8 "$HOME\Downloads\agentplace-r5a-source-review.json"
```

The script resolves immutable GitHub commits for both repositories, retrieves the ten corresponding raw source files, extracts required fields, calculates raw SHA-256 hashes, validates candidate records and emits explicit changes. It never updates source or runtime records. Supply the JSON result for review before promoting pinned source records. Public requests only, subject to GitHub availability and rate limits. No secrets required.

## Direct read-only verification

`packages/intelligence/src/deploymentVerification.ts` uses the existing chain-specific RPC environment naming convention. Primary, secondary, then network-specific configured value, first configured only; no automatic public endpoint or cross-chain fallback. No RPC URL or response error text in output. The verifier accepts only a known registry ID and a caller-provided read transport. Six calls per successful deployment: chain ID; latest block; code for two expected contracts; Aave provider `getPool()` or Comet `baseToken()`; re-read same block and compare number, hash and timestamp. Code digests and expected/observed relationship recorded, bounded 120-second block age; timeout, missing code, wrong chain, mismatch, stale or inconsistent block never become onchain-confirmed. Same block number plus hash recheck is a consistency check, not consensus finality or cryptographic verification of the RPC provider. No arbitrary calldata generated, signing, simulation for execution or transaction submission.

With existing mainnet RPC environment variables available in the shell (or a local existing `.env`):

```powershell
node --env-file-if-exists=.env --experimental-strip-types scripts/protocol-deployment-smoke.mjs all |
    Set-Content -Encoding utf8 "$HOME\Downloads\agentplace-r5a-deployment-smoke.json"
```

Use `arbitrum` or `base` instead of `all` for just that network. Existing variables `AGENTPLACE_EVM_RPC_42161`, `AGENTPLACE_EVM_RPC_42161_SECONDARY`, `ARBITRUM_MAINNET_RPC_URL`; similarly `8453` and `BASE_MAINNET_RPC_URL`. Missing configuration yields explicit registry-only status and nonzero exit. No key should be pasted or committed. At most 36 RPC calls for all six successful checks; existing provider quotas/charges may apply, no model usage. This is an opt-in operator smoke test and exported reusable verifier, not extra RPC dispatch for each normal research job. Onchain-confirmed means these bounded checks passed for the observed block only; no guarantee of contract safety, future state, reserve validity or source pinning.

## Acceptance and boundaries

`pnpm check` and `pnpm verify:milestone-17-r5a` exercise the new tests plus all previously accepted offline benchmark gates. The source review and live RPC smoke are separate acceptance steps, not silently executed during tests. The operator's live smoke for registry release `2026-12-14.1` returned six `onchain_confirmed` results, six RPC calls each (36 total), read-only authority, and zero paid model invocations. Observations are dated 2026-12-14 around 13:13:36–45 UTC by the reported block timestamps. Both Aave Pool relationships and all four Comet base-token relationships matched, with no independent corroboration established. This is historical acceptance evidence for unchanged contract identities, not a current attestation for release `.2`. The final source-pinned replacement still requires local verification and deployment, followed by an exact-task runtime evidence check. Any changed address requires explicit review. No new paid AI investigation is needed for source and RPC checks; normal runtime regression can be separately approved. R5-B token identity and R5-C lending market/reserve identity remain next, only after R5-A acceptance. R4 quality/economic limitations remain outstanding.
