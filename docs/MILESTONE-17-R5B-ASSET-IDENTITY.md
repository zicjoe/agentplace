# M17-R5-B — Canonical token and asset identity

Status: source-reviewed snapshot closure candidate, 2026-12-14. Initial owner local check and live metadata smoke passed. Final local and production integration pending. Baseline: owner-accepted R5-A source-pinned repository. No migrations, dependencies, environment variables, new subscriptions or financial authority changes.

## Reference coverage

Registry policy `m17-r5b-v1`, asset registry version `2026-12-14.2`. The version belongs to the asset registry and does not replace the protocol registry version. Four explicitly reviewed ERC-20 reference assets on Arbitrum One (42161) and Base (8453) are distinct chain-qualified, CAIP-19-compatible identifiers. All are related to the USDC family; native Circle issuance and Ethereum-bridged representations remain separate. Ethereum USDC is a provenance reference only. Expected decimals are six; all four were confirmed at the operator smoke blocks against registry .1, with unchanged addresses and verifier in .2.

- Native USDC, Arbitrum: `0xaf88d065e77c8cC2239327C5EDb3A432268e5831`
- Bridged USDC.e, Arbitrum: `0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8`
- Native USDC, Base: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`
- Bridged USDbC, Base: `0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA`

Source pages inspected: https://developers.circle.com/stablecoins/usdc-contract-addresses ; https://docs.arbitrum.io/arbitrum-bridge/usdc-arbitrum-one ; https://www.circle.com/blog/need-to-know-native-usdc-on-base . ERC-20 metadata: https://eips.ethereum.org/EIPS/eip-20 . Each address also matches the R5-A pinned Compound configuration and operator-reported live baseToken relationship. That relationship does not establish issuer authenticity. The operator captured three unique documentation snapshot timestamps/digests; they are recorded in registry .2. The published source context supports the network and native/bridged classifications. The exact captured raw HTML bytes were not provided or independently rehashed by the assistant. Do not infer immutable upstream Git revisions for HTML documentation.

## Runtime integration

`assetIdentity.ts` derives bounded identities from the original structured asset subject before generic discovery in routed research. A reviewed USDC/native USDC alias on a specified supported chain selects the native contract; explicit bridged aliases, USDC.e and USDbC select their respective contracts only. Explicit conflicts, unknown/missing networks, family scope and unsafe aliases remain unresolved/blocked. No automatic network selection, including when given an address or CAIP-style identifier without a separate network. On explicitly named legacy Ethereum, BNB and Solana mainnets (without an R5-B reference address), existing discovery is retained and no canonical assertion is made. Other unsupported network labels for these reference symbols fail closed. Unknown tokens and the BONK pin retain general discovery; Solana pin and candidate identity comparisons are now case-sensitive. This is not a universal token list or symbol parser. Existing routine-condition lookup explicitly retains its legacy resolver to avoid silently rebinding saved conditions; routine migration and revalidation are outside scope.

Canonical identity records use the existing `token.identity.resolve` evidence record and report zero external identity-discovery attempts. `verified` on such a record refers to the reviewed reference identity, not to live metadata, solvency or financial safety. Provider observations separately carry `assetIdentity` and `assetObservationScope`. They preserve source metadata and pinned Compound source revision/path/hash; ordinary research does not run the RPC smoke automatically. Conflicting or ambiguous identities produce unavailable evidence and block provider fallback. DEX prices for canonical assets require the correct chain and base-token address, not a quote-side match. CoinGecko platform-address checks remain and coin aggregates are partial; DeFiLlama native family aggregates are partial and cannot stand in for a bridged contract observation. Protocol yield candidates may include a `canonicalUnderlyingAssetId` only for a reported exact-chain, single-underlying address match; they remain partial. No new yield route, reserve identification or market-level verification. Other provider requests bind the contract where the existing adapter supports it; request binding is not independent verification. No guarantee all third-party provider responses establish exact scope. Evidence packet budgets and Router authority remain unchanged. Diagnostics persist the compact asset identity and provider scope in the existing worker manifests; no new database columns.

## Source review (operator only)

Run from the repository root in PowerShell:

```powershell
node --experimental-strip-types scripts/asset-registry-review.mjs
```

The proposal-only script captures three official documentation URLs and pinned Compound roots/configuration artifacts, records document URL, retrieval time, byte count and digest, checks expected addresses occur in the captured text, and compares exact Git artifact hashes and base-token fields. Address presence in HTML is not semantic or issuer verification: review the source context before approving any snapshot promotion. Failure/redirect/size limits are explicit. No automatic registry update or paid model call. Operator report captured three unique documents, all six document references matched, eight pinned Compound artifact hashes matched, and four deployment address checks matched. Published source context was reviewed separately. No automatic update; this reviewed release records the operator snapshot observations.

### Recorded documentation snapshots

| Source | Operator retrieval (UTC) | SHA-256 |
| --- | --- | --- |
| Circle USDC contract addresses | 2026-12-14T18:23:35.960Z | `65975a9b6508109855094a378c3cf22d85c3995783da78f247e9c0d2eeec60a7` |
| Arbitrum USDC documentation | 2026-12-14T18:23:38.130Z | `0265e312277dc67d3cabdbc2949774389114ef8c1a59e8f69cc39102c1d03a9c` |
| Circle native USDC on Base announcement | 2026-12-14T18:23:40.537Z | `4aff445f3c0843bf9219e4a5596a070ebf4c37ece118ac7fb0215e39ed936853` |

Registry .2 digest: `a437c131833bbc3d7f6cfce107e336329ff0b85d7dfb686f90ff0fa0efcda1c3`. `snapshot_recorded` describes captured provenance, not a new metadata observation or independent raw-byte verification.

## Live read-only verification

```powershell
$env:AGENTPLACE_EVM_RPC_42161 = "https://arb1.arbitrum.io/rpc"
$env:AGENTPLACE_EVM_RPC_8453 = "https://mainnet.base.org"
node --env-file-if-exists=.env --experimental-strip-types scripts/asset-metadata-smoke.mjs all
```

Public endpoints are optional temporary operator smoke endpoints, not production defaults. Reuse configured RPC if already available. No credentials in output. Verify four assets using seven calls each on success: chain ID, latest block, contract code, name, symbol, decimals, same block recheck. All contract reads pinned to the observed block number, 120-second freshness and block consistency. Strict dynamic ABI UTF-8 decoder; absent/malformed metadata cannot pass. A different decimal count or unexpected symbol fails. A bridged contract can expose its legacy USDC symbol; registry display classification is not rewritten from mutable metadata. Unknown assets and unsupported chains do not dispatch. This does not establish immutable code, proxy implementation identity, consensus finality, independent RPC corroboration or issuer authenticity. Expected successful total 28 RPC calls; provider quotas may apply. No gas, signing or model calls.

## Verification and acceptance

Initial candidate passed owner `pnpm check` and both operator commands. The live smoke returned 4/4 onchain_confirmed, 28 read-only RPC calls, 0 paid model invocations. Native assets observed USD Coin / USDC; Arbitrum bridged observed USD Coin (Arb1) / USDC; Base bridged observed USD Base Coin / USDbC. All six decimals. Historical block timestamps 2026-12-14 18:26:53–18:27:01 UTC; independent corroboration not established. Registry .2 changes only source snapshot metadata, not asset addresses or verifier. Run final `pnpm check` before deployment; no repeat smoke is required for unchanged contracts. New regression suite tests the actual collector and adapters with in-process mock HTTP and isolated DB/Telegraph loader substitutes as well as identity, metadata and failure fixtures. It does not exercise a real database, live RPC or external HTTP. Existing R5-A and H.4.2 checks remain required. Final dependency-backed build and production runtime acceptance remain pending. After final local pass, deploy and perform a single bounded asset research acceptance if necessary; inspect exact-task evidence, identity telemetry, scope and invocation ledger rather than repeatedly spending credits.

R5-C will establish lending-market/reserve identity. R5-D onward financial metrics require separate capability verification. Preserve user authority and product architecture; do not treat these assets as interchangeable or infer a verified lending APY from asset identity alone.
