import { createHash } from 'node:crypto';
import { deploymentNetwork, deploymentRegistry, type DeploymentNetwork } from './protocolIdentity.ts';

export const ASSET_IDENTITY_POLICY='m17-r5b-v1';
export const ASSET_REGISTRY_VERSION='2026-12-14.2';
export const ISSUER_SOURCE='https://developers.circle.com/stablecoins/usdc-contract-addresses';
export const ARBITRUM_BRIDGE_SOURCE='https://docs.arbitrum.io/arbitrum-bridge/usdc-arbitrum-one';
export const BASE_BRIDGE_SOURCE='https://www.circle.com/blog/need-to-know-native-usdc-on-base';
export const ETHEREUM_USDC_REFERENCE='eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const chainIds={arbitrum:42161,base:8453} as const;
export type AssetRecord={assetId:string;familyId:'usdc';network:DeploymentNetwork;chainId:number;standard:'erc20';address:string;symbol:string;representation:'issuer_native'|'bridged';issuerId:'circle'|null;underlyingAssetId:string|null;bridgeProvenance:string|null;expectedDecimals:6;documentationSources:readonly {url:string;retrievedAt:string|null;contentSha256:string|null}[];deploymentId:string;deploymentSource:{repository:string;path:string;revision:string;rawSha256:string}};
const id=(chain:number,address:string)=>`eip155:${chain}/erc20:${address.toLowerCase()}`;
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Operator-captured document digests, reviewed against the published source context.
// These are snapshot observations, not immutable upstream Git revisions.
const reviewedDocuments:Readonly<Record<string,{retrievedAt:string;contentSha256:string}>>={
  [ISSUER_SOURCE]:{retrievedAt:'2026-12-14T18:23:35.960Z',contentSha256:'65975a9b6508109855094a378c3cf22d85c3995783da78f247e9c0d2eeec60a7'},
  [ARBITRUM_BRIDGE_SOURCE]:{retrievedAt:'2026-12-14T18:23:38.130Z',contentSha256:'0265e312277dc67d3cabdbc2949774389114ef8c1a59e8f69cc39102c1d03a9c'},
  [BASE_BRIDGE_SOURCE]:{retrievedAt:'2026-12-14T18:23:40.537Z',contentSha256:'4aff445f3c0843bf9219e4a5596a070ebf4c37ece118ac7fb0215e39ed936853'},
};
const doc=(url:string)=>{const snapshot=reviewedDocuments[url];if(!snapshot)throw Error('ASSET_DOCUMENTATION_REFERENCE_MISSING');return {url,...snapshot};};
function record(network:DeploymentNetwork,market:string,symbol:string,address:string):AssetRecord{
  const chainId=chainIds[network];const deploymentId=`compound-v3:${chainId}:${market}`;
  const d=deploymentRegistry().find(r=>r.id===deploymentId);
  const source=d?.sources.find(s=>s.path.endsWith('/configuration.json'));
  if(!d||!('expectedBaseToken' in d.contracts)||d.contracts.expectedBaseToken.toLowerCase()!==address.toLowerCase()||!source?.revision||!source.rawSha256)throw Error('ASSET_DEPLOYMENT_REFERENCE_CONFLICT');
  const native=market==='usdc';
  return {assetId:id(chainId,address),familyId:'usdc',network,chainId,standard:'erc20',address,symbol,representation:native?'issuer_native':'bridged',issuerId:native?'circle':null,underlyingAssetId:native?null:ETHEREUM_USDC_REFERENCE,bridgeProvenance:native?null:network==='arbitrum'?'arbitrum_ethereum_bridge':'base_ethereum_bridge',expectedDecimals:6,documentationSources:[doc(native?ISSUER_SOURCE:network==='arbitrum'?ARBITRUM_BRIDGE_SOURCE:BASE_BRIDGE_SOURCE),...(!native?[doc(ISSUER_SOURCE)]:[])],deploymentId,deploymentSource:{...source,revision:source.revision,rawSha256:source.rawSha256}};
}
const seed:readonly AssetRecord[]=[
  record('arbitrum','usdc','USDC','0xaf88d065e77c8cC2239327C5EDb3A432268e5831'),
  record('arbitrum','usdc.e','USDC.e','0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8'),
  record('base','usdc','USDC','0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'),
  record('base','usdbc','USDbC','0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA'),
];
export const ASSET_REGISTRY_HASH=digest(seed);
export function assetRegistry():AssetRecord[]{return structuredClone(seed) as AssetRecord[];}
export function validateAssetRegistry(rows:readonly AssetRecord[]):boolean{
  const ids=new Set<string>();const keys=new Set<string>();
  for(const r of rows){
    if(!r||!Object.hasOwn(chainIds,r.network)||r.chainId!==chainIds[r.network]||!/^0x[0-9a-f]{40}$/i.test(r.address)||r.assetId!==id(r.chainId,r.address)||ids.has(r.assetId)||keys.has(`${r.network}:${r.symbol.toLowerCase()}`))return false;
    const original=seed.find(s=>s.assetId===r.assetId);
    if(!original||r.symbol!==original.symbol||r.familyId!==original.familyId||r.standard!==original.standard||r.representation!==original.representation||r.issuerId!==original.issuerId||r.expectedDecimals!==6||r.underlyingAssetId!==original.underlyingAssetId||r.bridgeProvenance!==original.bridgeProvenance||r.deploymentId!==original.deploymentId||digest(r.deploymentSource)!==digest(original.deploymentSource))return false;
    if(!Array.isArray(r.documentationSources)||r.documentationSources.length!==original.documentationSources.length||r.documentationSources.some((s,i)=>!s||s.url!==original.documentationSources[i]?.url||!((s.retrievedAt===null&&s.contentSha256===null)||(typeof s.retrievedAt==='string'&&Number.isFinite(Date.parse(s.retrievedAt))&&typeof s.contentSha256==='string'&&/^[a-f0-9]{64}$/.test(s.contentSha256)))))return false;
    ids.add(r.assetId);keys.add(`${r.network}:${r.symbol.toLowerCase()}`);
  }
  return rows.length===seed.length;
}
const label=(s:string)=>s.trim().replace(/^\$/,'').toLowerCase().replace(/\s+/g,' ');
const nativeLabels=['usdc','usd coin','native usdc','circle usdc','circle-issued usdc'];
const bridgedLabels=['bridged usdc','ethereum-bridged usdc'];
const familyLabels=['usdc family','all usdc variants','all usdc representations'];
export function resolveCanonicalAsset(query:string,network?:string,address?:string,rows:readonly AssetRecord[]=seed){
  const q=label(query);const n=deploymentNetwork(network);const a=address?.trim().toLowerCase()||null;
  const named=nativeLabels.includes(q)||bridgedLabels.includes(q)||familyLabels.includes(q)||['usdc.e','usdbc'].includes(q);
  const byIdentifier=seed.find(r=>r.assetId===q||r.address.toLowerCase()===q);
  const byAddress=seed.find(r=>r.address.toLowerCase()===a);
  // Preserve legacy discovery on explicitly named, unrelated supported mainnets.
  // Never downgrade an explicit reference address or an unsafe Arbitrum/Base alias.
  const otherMainnet=['ethereum','eth','ethereum mainnet','bnb','bsc','binance smart chain','solana','sol','solana mainnet'].includes(label(network??''));
  const recognized=(named&&!otherMainnet)||!!byIdentifier||!!byAddress;
  let candidates=rows.filter(r=>(!n||r.network===n)&&(familyLabels.includes(q)||nativeLabels.includes(q)&&r.representation==='issuer_native'||bridgedLabels.includes(q)&&r.representation==='bridged'||r.symbol.toLowerCase()===q||r.assetId===q||r.address.toLowerCase()===q));
  let selected:AssetRecord|null=null;let status:'unresolved'|'ambiguous'|'unsupported'|'conflicting'|'registry_resolved'='unresolved';let reason='not_reference_asset';
  if(recognized){
    if(!validateAssetRegistry(rows)){status='conflicting';reason='registry_conflict';candidates=[];}
    else if(!network?.trim()){status='ambiguous';reason='explicit_network_required';}
    else if(!n){status='unsupported';reason='network_outside_reference_registry';candidates=[];}
    else if(byIdentifier&&byIdentifier.network!==n){status='conflicting';reason='identifier_network_mismatch';}
    else if(!candidates.length){status=byAddress?'conflicting':'unsupported';reason=byAddress?'label_address_mismatch':'asset_variant_not_registered_on_network';}
    else if(a&&!candidates.some(r=>r.address.toLowerCase()===a)){status='conflicting';reason='explicit_address_mismatch';}
    else if(familyLabels.includes(q)||candidates.length!==1){status='ambiguous';reason='multiple_or_family_scope';}
    else {selected=candidates[0]!;status='registry_resolved';reason='exact_reviewed_reference';}
  }else candidates=[];
  return {policyVersion:ASSET_IDENTITY_POLICY,registryVersion:ASSET_REGISTRY_VERSION,registryHash:digest(rows),recognized,status,reason,network:n,chainRef:n?`eip155:${chainIds[n]}`:null,candidates:candidates.map(r=>r.assetId),selected:selected?structuredClone(selected):null};
}
export function canonicalAssetEvidence(query:string,network?:string,address?:string){
  const r=resolveCanonicalAsset(query,network,address);const a=r.selected;
  return {policyVersion:r.policyVersion,registryVersion:r.registryVersion,registryHash:r.registryHash,recognized:r.recognized,status:r.status,reason:r.reason,network:r.network,chainRef:r.chainRef,candidates:r.candidates,assetId:a?.assetId??null,familyId:a?.familyId??null,address:a?.address??null,symbol:a?.symbol??null,representation:a?.representation??null,issuerId:a?.issuerId??null,underlyingAssetId:a?.underlyingAssetId??null,bridgeProvenance:a?.bridgeProvenance??null,expectedDecimals:a?.expectedDecimals??null,documentationStatus:a?(a.documentationSources.every(s=>s.contentSha256&&s.retrievedAt)?'snapshot_recorded':'reviewed_page_snapshot_pending'):null,sourceUrls:a?.documentationSources.map(s=>s.url)??[],documentationSnapshots:a?.documentationSources.filter(s=>s.contentSha256&&s.retrievedAt)??[],deploymentId:a?.deploymentId??null,deploymentSourceRevision:a?.deploymentSource.revision??null,deploymentSourcePath:a?.deploymentSource.path??null,deploymentSourceSha256:a?.deploymentSource.rawSha256??null,metadataVerification:'not_performed',authority:'read_only'};
}
export function canonicalAssetProviderScope(provider:string,capability:string):string{
  if(provider==='coingecko')return 'provider_coin_aggregate_not_contract_measurement';
  if(provider==='defillama')return capability==='protocol.yield.read'?'underlying_contract_candidate_not_verified_market':'asset_family_aggregate_not_contract_measurement';
  if(provider==='dexscreener')return 'contract_bound_base_token_pool_observation';
  return 'provider_requested_contract_not_independent_verification';
}
// Exact address binding for a candidate single-underlying pool; not reserve or APY verification.
export function matchesCanonicalYieldPool(asset:AssetRecord,pool:{network:string;underlyingTokens:unknown[]}):boolean{
  return deploymentNetwork(pool.network)===asset.network&&pool.underlyingTokens.length===1&&typeof pool.underlyingTokens[0]==='string'&&pool.underlyingTokens[0].toLowerCase()===asset.address.toLowerCase();
}

export function canonicalYieldPoolAssetId(network:string,underlyingTokens:unknown[]):string|null{
  const matched=seed.filter(a=>matchesCanonicalYieldPool(a,{network,underlyingTokens}));
  return matched.length===1?matched[0]!.assetId:null;
}
