-- R4-F.1: repair first-party read-only Router compatibility; preserve immutable releases.
-- Older installations retain their version pins. New contracts are opt-in releases.
-- No provider, lifecycle, permission, user_worker, financial execution or authority changes.

INSERT INTO worker_version (id,worker_definition_id,version,instructions,default_autonomy,capability_requirements)
SELECT 'wv-defi-2',v.worker_definition_id,'1.0.1',v.instructions,v.default_autonomy,'["protocol.yield.read","protocol.metrics.read","protocol.tvl.read","protocol.dex.metrics.read","research.web.search","research.web.read","research.source.extract","stablecoin.market.read","token.liquidity.analyze"]'::jsonb
FROM worker_version v JOIN worker_definition d ON d.id=v.worker_definition_id
WHERE v.id='wv-defi-1' AND d.id='w-defi' AND d.origin='agentplace-original' AND d.trust_status='agentplace' AND v.retired_at IS NULL
ON CONFLICT (id) DO NOTHING;

INSERT INTO job_contract (worker_version_id,mission,responsibilities,anti_jobs,expected_outputs,success_conditions,default_approval_boundary,default_capability_requirements)
SELECT 'wv-defi-2','Research supported DeFi markets and public protocol evidence; qualify market-specific data gaps.','["Compare public yield observations","Investigate lending market and withdrawal constraints using sources","Assess protocol and DEX evidence without treating TVL as withdrawable liquidity"]'::jsonb,c.anti_jobs || '["No unsupported lending position or reserve data claims","No borrowing, leverage or transactions in research Jobs"]'::jsonb,'["Evidence-backed DeFi market comparison","Explicit market identity and liquidity limitations"]'::jsonb,'["Findings are traceable to sources and unsupported checks are disclosed"]'::jsonb,'Read-only research; no financial authority granted','["protocol.yield.read","protocol.metrics.read","protocol.tvl.read","protocol.dex.metrics.read","research.web.search","research.web.read","research.source.extract","stablecoin.market.read","token.liquidity.analyze"]'::jsonb
FROM job_contract c JOIN worker_version v ON v.id='wv-defi-2' AND v.worker_definition_id='w-defi'
WHERE c.worker_version_id='wv-defi-1'
ON CONFLICT (worker_version_id) DO NOTHING;

INSERT INTO worker_version (id,worker_definition_id,version,instructions,default_autonomy,capability_requirements)
SELECT 'wv-stablecoin-2',v.worker_definition_id,'1.0.1',v.instructions,v.default_autonomy,'["stablecoin.market.read","stablecoin.supply.read","protocol.yield.read","research.web.search","research.web.read","research.source.extract","protocol.metrics.read","protocol.tvl.read","token.security.assess"]'::jsonb
FROM worker_version v JOIN worker_definition d ON d.id=v.worker_definition_id
WHERE v.id='wv-stablecoin-1' AND d.id='w-stablecoin' AND d.origin='agentplace-original' AND d.trust_status='agentplace' AND v.retired_at IS NULL
ON CONFLICT (id) DO NOTHING;

INSERT INTO job_contract (worker_version_id,mission,responsibilities,anti_jobs,expected_outputs,success_conditions,default_approval_boundary,default_capability_requirements)
SELECT 'wv-stablecoin-2','Research stablecoin markets, supply and public yield observations; preserve exact asset identity and disclose gaps.','["Compare stablecoin and yield observations","Investigate issuer, peg and protocol risk using sources","Distinguish native and bridged assets"]'::jsonb,c.anti_jobs || '["No unsupported wallet balance or reserve claims","No capital movement or leverage in research Jobs"]'::jsonb,'["Evidence-backed stablecoin research","Explicit identity and liquidity limitations"]'::jsonb,'["Findings are traceable to sources and unsupported checks are disclosed"]'::jsonb,'Read-only research; no financial authority granted','["stablecoin.market.read","stablecoin.supply.read","protocol.yield.read","research.web.search","research.web.read","research.source.extract","protocol.metrics.read","protocol.tvl.read","token.security.assess"]'::jsonb
FROM job_contract c JOIN worker_version v ON v.id='wv-stablecoin-2' AND v.worker_definition_id='w-stablecoin'
WHERE c.worker_version_id='wv-stablecoin-1'
ON CONFLICT (worker_version_id) DO NOTHING;

INSERT INTO worker_version (id,worker_definition_id,version,instructions,default_autonomy,capability_requirements)
SELECT 'wv-perps-2',v.worker_definition_id,'1.0.1',v.instructions,v.default_autonomy,'["research.web.search","research.web.read","research.source.extract"]'::jsonb
FROM worker_version v JOIN worker_definition d ON d.id=v.worker_definition_id
WHERE v.id='wv-perps-1' AND d.id='w-perps' AND d.origin='agentplace-original' AND d.trust_status='agentplace' AND v.retired_at IS NULL
ON CONFLICT (id) DO NOTHING;

INSERT INTO job_contract (worker_version_id,mission,responsibilities,anti_jobs,expected_outputs,success_conditions,default_approval_boundary,default_capability_requirements)
SELECT 'wv-perps-2','Research perpetual futures mechanics and documented market risks using grounded public sources; dedicated live perps market and position connectors are not yet available.','["Investigate venue documentation, funding and liquidation mechanics","Clearly label hypothetical calculations and unavailable live market evidence"]'::jsonb,c.anti_jobs || '["Do not claim live perps market or account data without evidence","No orders, leverage or transactions in research Jobs"]'::jsonb,'["Source-grounded perpetuals research","Explicit live-data and execution limitations"]'::jsonb,'["Findings are traceable to sources and unsupported checks are disclosed"]'::jsonb,'Read-only research; no financial authority granted','["research.web.search","research.web.read","research.source.extract"]'::jsonb
FROM job_contract c JOIN worker_version v ON v.id='wv-perps-2' AND v.worker_definition_id='w-perps'
WHERE c.worker_version_id='wv-perps-1'
ON CONFLICT (worker_version_id) DO NOTHING;

WITH intended(worker_id,version_id,capability_id,suitability) AS (VALUES
('w-defi','wv-defi-1','protocol.yield.read','primary'),
('w-defi','wv-defi-2','protocol.yield.read','primary'),
('w-defi','wv-defi-1','protocol.metrics.read','primary'),
('w-defi','wv-defi-2','protocol.metrics.read','primary'),
('w-defi','wv-defi-1','protocol.tvl.read','primary'),
('w-defi','wv-defi-2','protocol.tvl.read','primary'),
('w-defi','wv-defi-1','protocol.dex.metrics.read','primary'),
('w-defi','wv-defi-2','protocol.dex.metrics.read','primary'),
('w-defi','wv-defi-1','research.web.search','supporting'),
('w-defi','wv-defi-2','research.web.search','supporting'),
('w-defi','wv-defi-1','research.web.read','supporting'),
('w-defi','wv-defi-2','research.web.read','supporting'),
('w-defi','wv-defi-1','research.source.extract','supporting'),
('w-defi','wv-defi-2','research.source.extract','supporting'),
('w-defi','wv-defi-1','stablecoin.market.read','supporting'),
('w-defi','wv-defi-2','stablecoin.market.read','supporting'),
('w-defi','wv-defi-1','token.liquidity.analyze','supporting'),
('w-defi','wv-defi-2','token.liquidity.analyze','supporting'),
('w-stablecoin','wv-stablecoin-1','stablecoin.market.read','primary'),
('w-stablecoin','wv-stablecoin-2','stablecoin.market.read','primary'),
('w-stablecoin','wv-stablecoin-1','stablecoin.supply.read','primary'),
('w-stablecoin','wv-stablecoin-2','stablecoin.supply.read','primary'),
('w-stablecoin','wv-stablecoin-1','protocol.yield.read','primary'),
('w-stablecoin','wv-stablecoin-2','protocol.yield.read','primary'),
('w-stablecoin','wv-stablecoin-1','research.web.search','supporting'),
('w-stablecoin','wv-stablecoin-2','research.web.search','supporting'),
('w-stablecoin','wv-stablecoin-1','research.web.read','supporting'),
('w-stablecoin','wv-stablecoin-2','research.web.read','supporting'),
('w-stablecoin','wv-stablecoin-1','research.source.extract','supporting'),
('w-stablecoin','wv-stablecoin-2','research.source.extract','supporting'),
('w-stablecoin','wv-stablecoin-1','protocol.metrics.read','supporting'),
('w-stablecoin','wv-stablecoin-2','protocol.metrics.read','supporting'),
('w-stablecoin','wv-stablecoin-1','protocol.tvl.read','supporting'),
('w-stablecoin','wv-stablecoin-2','protocol.tvl.read','supporting'),
('w-stablecoin','wv-stablecoin-1','token.security.assess','supporting'),
('w-stablecoin','wv-stablecoin-2','token.security.assess','supporting'),
('w-perps','wv-perps-1','research.web.search','supporting'),
('w-perps','wv-perps-2','research.web.search','supporting'),
('w-perps','wv-perps-1','research.web.read','supporting'),
('w-perps','wv-perps-2','research.web.read','supporting'),
('w-perps','wv-perps-1','research.source.extract','supporting'),
('w-perps','wv-perps-2','research.source.extract','supporting'),
('w-portfolio','wv-portfolio-1','wallet.profile','supporting')
)
INSERT INTO worker_capability_route(worker_version_id,canonical_capability_id,suitability)
SELECT v.id,c.id,i.suitability FROM intended i
JOIN worker_version v ON v.id=i.version_id AND v.worker_definition_id=i.worker_id AND v.retired_at IS NULL
JOIN worker_definition d ON d.id=v.worker_definition_id AND d.origin='agentplace-original' AND d.trust_status='agentplace'
JOIN canonical_capability c ON c.id=i.capability_id AND c.effect='read' AND c.authority_requirement='none'
ON CONFLICT (worker_version_id,canonical_capability_id) DO NOTHING;
