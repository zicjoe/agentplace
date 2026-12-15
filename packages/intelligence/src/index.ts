export { ASSET_PRICE_POLICY, canonicalPricePlan, canonicalPriceIntent, matchesCanonicalPriceRequirements, localAssetFulfillment, verifyAssetPrice, renderCanonicalPrice, assessCanonicalPriceFastPath, type CanonicalPriceIntent } from './assetPrice.js';
export { assetRegistry, resolveCanonicalAsset, canonicalAssetEvidence, ASSET_IDENTITY_POLICY, ASSET_REGISTRY_VERSION, ASSET_REGISTRY_HASH } from './assetIdentity.js';
export { verifyCanonicalAsset } from './assetVerification.js';
import { resolveCanonicalAsset, canonicalAssetEvidence, canonicalAssetProviderScope, matchesCanonicalYieldPool, canonicalYieldPoolAssetId } from './assetIdentity.js';
export { deploymentRegistry, resolveProtocolDeployment, protocolDeploymentEvidence, PROTOCOL_IDENTITY_POLICY, PROTOCOL_REGISTRY_VERSION } from './protocolIdentity.js';
export { verifyProtocolDeployment, configuredDeploymentRpc } from './deploymentVerification.js';
import { protocolDeploymentEvidence, protocolDeploymentDispatchBlocker } from './protocolIdentity.js';
export { canonicalTvlPlan, canonicalTvlIntent, matchesCanonicalTvlRequirements, CANONICAL_TVL_PLAN_POLICY, type CanonicalTvlIntent } from './canonicalTvlIntent.js';
export { projectSpecialistEvidence, SPECIALIST_PROJECTION_POLICY, type SpecialistProjectionDiagnostics } from './specialistProjection.js';
import { createHash, randomUUID } from 'node:crypto';
import { buildResearchExecutionPlan } from './researchPlan.js';
export { buildResearchExecutionPlan, researchPlanDiagnostics, researchPlanGapNote, evidencePriorities, assessCapabilityFirst } from './researchPlan.js';
import { buildIntelligenceEvidencePacket } from './evidencePacket.js';
import { publicDatasetUrls, readPublicSnapshot, resolveScopedProtocolSnapshot } from './publicSnapshots.js';
import { getDatabasePool } from '@agent-place/db';
import { normalizeTelegraphMappedInvocation } from '@agent-place/telegraph/runtime';
import { pinnedTokenFor, pinnedTokenConflict, selectUnambiguousTokenCandidate, type TokenSearchCandidate } from './tokenIdentity.js';
import { ProviderHttpError, retryAfterMilliseconds, withBoundedProviderRetry, singleFlight } from './providerReliability.js';
import { extractNansenSmartMoneyUsdFlow, type SmartMoneyFlowSignal } from './flowSignals.js';
import { ProviderRequestLedger, currentProviderRequestLedger, withProviderRequestLedger, classifyProviderFailure, type ProviderRequestOutcome } from './providerTelemetry.js';
export { reconcileResearchRuntimeClaims } from './researchGrounding.js';
export { verifyResearchCoverage, renderVerifiedResearch, deterministicTvlFastPath, DETERMINISTIC_FAST_PATH_POLICY } from './coverageVerification.js';

export type IntelligenceSubjectKind = 'token' | 'wallet' | 'protocol' | 'stablecoin';
export interface IntelligenceSubject {
  kind: IntelligenceSubjectKind;
  query: string;
  network?: string;
  address?: string;
}

export interface IntelligenceInvocation {
  capabilityId: string;
  implementationId: string;
  provider: string;
  supportedNetworks?: string[];
}

export interface IntelligenceRouteInvocation {
  capabilityId: string;
  candidates: IntelligenceInvocation[];
}

export type IntelligenceEvidenceStatus = 'verified' | 'partial' | 'unavailable' | 'error';
export interface IntelligenceEvidence {
  id: string;
  jobId: string;
  taskId: string;
  capabilityId: string;
  implementationId: string;
  provider: string;
  subjectKind: IntelligenceSubjectKind;
  subjectQuery: string;
  network?: string;
  address?: string;
  status: IntelligenceEvidenceStatus;
  summary: string;
  data: Record<string, unknown>;
  sourceUrl?: string;
  observedAt: string;
  fetchedAt: string;
  freshnessSeconds?: number;
  providerConfidence?: number;
  derivationVersion?: string;
  limitations: string[];
}

type ResolvedToken = { query:string; network:string; address:string; symbol?:string; name?:string; sourceUrl?:string };
type JsonObject = Record<string, unknown>;

function env(name:string):string { return process.env[name]?.trim() ?? ''; }
function object(value:unknown):JsonObject { return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : {}; }
function array(value:unknown):unknown[] { return Array.isArray(value) ? value : []; }
function string(value:unknown):string|undefined { return typeof value === 'string' ? value : undefined; }
function number(value:unknown):number|undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}
function normalizedNetwork(value:string|undefined):string {
  const v=(value??'').trim().toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
  if(!v) return '';
  if(/\barbitrum\b/.test(v)&&/\bsepolia\b|\btestnet\b/.test(v)) return 'arbitrum-sepolia';
  if(/\bbase\b/.test(v)&&/\bsepolia\b|\btestnet\b/.test(v)) return 'base-sepolia';
  if(/\b(?:ethereum|eth)\b/.test(v)&&/\bsepolia\b|\bholesky\b|\btestnet\b/.test(v)) return v.includes('holesky')?'ethereum-holesky':'ethereum-sepolia';
  if(/\b(?:bnb|bsc|binance smart chain)\b/.test(v)&&/\btestnet\b/.test(v)) return 'bnb-testnet';
  if(/\bsolana\b/.test(v)&&/\bdevnet\b/.test(v)) return 'solana-devnet';
  if(/\bsolana\b/.test(v)&&/\btestnet\b/.test(v)) return 'solana-testnet';
  if(/\b42161\b/.test(v)||/\barbitrum\b/.test(v)||v==='arb'||v==='arb one') return 'arbitrum';
  if(/\b8453\b/.test(v)||/\bbase\b/.test(v)) return 'base';
  if(/\b56\b/.test(v)||/\bbnb\b/.test(v)||/\bbsc\b/.test(v)||/\bbinance smart chain\b/.test(v)) return 'bnb';
  if((/\b1\b/.test(v)&&/\b(?:chain|chain id|mainnet|ethereum|eth)\b/.test(v))||/\bethereum\b/.test(v)||v==='eth') return 'ethereum';
  if(/\bsolana\b/.test(v)||v==='sol') return 'solana';
  return v;
}
function dexscreenerNetwork(value:string):string { return value==='bnb'?'bsc':value; }
function bubblemapsNetwork(value:string):string { return value==='ethereum'?'eth':value==='bnb'?'bsc':value; }
function goPlusChain(value:string):string|undefined {
  return ({ethereum:'1',bnb:'56',arbitrum:'42161',base:'8453'} as Record<string,string>)[value];
}
function nansenNetwork(value:string):string { return value==='bnb'?'bnb':value; }
function etherscanChainId(value:string):string|undefined { return ({ethereum:'1',bnb:'56',arbitrum:'42161',base:'8453'} as Record<string,string>)[value]; }
function etherscanExplorer(value:string):string|undefined { return ({ethereum:'https://etherscan.io',bnb:'https://bscscan.com',arbitrum:'https://arbiscan.io',base:'https://basescan.org'} as Record<string,string>)[value]; }
function blockscoutRoot(value:string):string|undefined { return ({ethereum:'https://eth.blockscout.com',base:'https://base.blockscout.com',arbitrum:'https://arbitrum.blockscout.com'} as Record<string,string>)[value]; }
function alchemyPortfolioNetwork(value:string):string|undefined { return ({ethereum:'eth-mainnet',base:'base-mainnet',arbitrum:'arb-mainnet',bnb:'bnb-mainnet',solana:'sol-mainnet'} as Record<string,string>)[value]; }
function jsonExcerpt(value:unknown, max=12000):JsonObject {
  const text=JSON.stringify(value);
  if (text.length<=max) return object(value);
  return { truncated:true, sha256:createHash('sha256').update(text).digest('hex'), excerpt:text.slice(0,max) };
}
function safeUrl(raw:string):string { try { const u=new URL(raw); for(const key of ['x_cg_demo_api_key','x_cg_pro_api_key','api_key','apikey','key']) u.searchParams.delete(key); return u.toString(); } catch { return raw; } }
function headers(extra:Record<string,string>={}):HeadersInit { return { accept:'application/json', ...extra }; }
function timeoutMs():number { return Math.max(5000, Number.parseInt(env('INTELLIGENCE_PROVIDER_TIMEOUT_MS')||'20000',10)||20000); }
async function fetchJson(url:string, init:RequestInit={}):Promise<unknown> {
  const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),timeoutMs());
  const ledger=currentProviderRequestLedger();
  const started=Date.now();
  let statusCode:number|undefined;
  let outcome:ProviderRequestOutcome='network_error';
  try {
    const response=await fetch(url,{...init,signal:controller.signal});
    statusCode=response.status;
    const text=await response.text();
    if(!response.ok){outcome='http_error';throw new ProviderHttpError(response.status,retryAfterMilliseconds(response.headers.get('retry-after')));}
    try {const result=text?JSON.parse(text) as unknown:{};outcome='ok';return result;}
    catch(error){outcome='invalid_json';throw error;}
  } catch(error) {
    if(controller.signal.aborted) outcome='timeout';
    throw error;
  } finally {
    clearTimeout(timer);
    ledger?.recordAttempt(url,outcome,Date.now()-started,statusCode);
  }
}
/** Bounded transient retry for public DexScreener reads; never wait for a long 429 cooldown. */
function dexScreenerJson(url:string):Promise<unknown> {
  return withBoundedProviderRetry(()=>fetchJson(url,{headers:headers()}),
    {maxAttempts:2,maxWaitMs:1000,defaultWaitMs:400,
      onRetry:(waitMs)=>currentProviderRequestLedger()?.recordRetry('dexscreener',waitMs)});
}

async function rpcJson(url:string, method:string, params:unknown):Promise<JsonObject> {
  const payload=object(await fetchJson(url,{method:'POST',headers:headers({'content-type':'application/json'}),body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}));
  if(payload.error) throw new Error(`RPC_${method}:${JSON.stringify(payload.error).slice(0,300)}`);
  return payload;
}
function bigint(value:unknown):bigint|undefined {
  if(typeof value==='bigint') return value;
  if(typeof value==='number'&&Number.isFinite(value)&&Number.isInteger(value)&&value>=0) return BigInt(value);
  if(typeof value==='string'&&/^\d+$/.test(value.trim())) { try { return BigInt(value.trim()); } catch { return undefined; } }
  return undefined;
}
function concentrationMetrics(rawBalances:readonly bigint[], totalSupply:bigint):Record<string,unknown> {
  if(totalSupply<=0n) return {};
  const sorted=[...rawBalances].filter((value)=>value>=0n).sort((a,b)=>a===b?0:a>b?-1:1);
  const pct=(count:number)=>{ const sum=sorted.slice(0,count).reduce((acc,value)=>acc+value,0n); return Number((sum*1000000n)/totalSupply)/10000; };
  return {top1Pct:pct(1),top5Pct:pct(5),top10Pct:pct(10),top20Pct:pct(20),sampledHolders:sorted.length};
}
function bindWalletSubjectFromPriorEvidence(subject:IntelligenceSubject, prior:readonly IntelligenceEvidence[]):IntelligenceSubject {
  if(subject.kind!=='wallet'||subject.address?.trim()||!/\b(?:creator|deployer)\b/i.test(subject.query)) return subject;
  const requestedNetwork=normalizedNetwork(subject.network);
  const candidates=prior
    .filter((item)=>item.capabilityId==='token.deployer.analyze'&&item.status==='verified'&&(!requestedNetwork||item.network===requestedNetwork))
    .map((item)=>({address:string(item.data.creator),network:item.network}))
    .filter((item):item is {address:string;network:string|undefined}=>!!item.address&&/^0x[a-fA-F0-9]{40}$/.test(item.address));
  const unique=[...new Map(candidates.map((item)=>[`${item.network??''}:${item.address.toLowerCase()}`,item])).values()];
  if(unique.length!==1) return subject;
  const match=unique[0]!;
  return {...subject,address:match.address,...(!subject.network?.trim()&&match.network?{network:match.network}:{})};
}

async function resolveToken(subject:IntelligenceSubject,useCanonicalRegistry=true):Promise<ResolvedToken|null> {
  const query=subject.query.trim(); const requested=normalizedNetwork(subject.network);
  const canonical=resolveCanonicalAsset(query,subject.network,subject.address);
  if(useCanonicalRegistry&&canonical.recognized){
    const a=canonical.selected;
    return a?{query,network:a.network,address:subject.address?.trim()||a.address,symbol:a.symbol,sourceUrl:a.documentationSources[0]!.url}:null;
  }
  // An explicit user's address is authoritative only for the requested asset;
  // conflicting named-token identity is blocked before any provider is called.
  if(pinnedTokenConflict(query,requested,subject.address)) return null;
  if(subject.address?.trim() && requested) return {query,network:requested,address:subject.address.trim()};
  if (/^0x[a-fA-F0-9]{40}$/.test(query) && requested) return {query,network:requested,address:query};
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(query) && (requested==='solana'||!requested)) return {query,network:'solana',address:query};
  const pinned=pinnedTokenFor(query,requested);
  if(pinned) return {query,network:pinned.network,address:pinned.address,symbol:pinned.symbol,sourceUrl:pinned.sourceUrl};
  const payload=object(await dexScreenerJson(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(query)}`));
  const pairs=array(payload.pairs).map(object).filter((pair)=>pair.pairAddress);
  const candidates:TokenSearchCandidate[]=[];
  for(const pair of pairs){
    const network=normalizedNetwork(string(pair.chainId));
    if(requested && requested!==network) continue;
    for(const item of [object(pair.baseToken),object(pair.quoteToken)]){
      const address=string(item.address);
      if(!address) continue;
      const symbol=string(item.symbol);
      const name=string(item.name);
      const sourceUrl=string(pair.url);
      candidates.push({network,address,...(symbol?{symbol}:{}),...(name?{name}:{}),...(sourceUrl?{sourceUrl}:{})});
    }
  }
  // A ticker search with multiple mints is ambiguous even when one pool has
  // much more liquidity. Let the user select the intended contract instead.
  const selected=selectUnambiguousTokenCandidate(query,requested,candidates);
  return selected ? {query,...selected} : null;
}

function evidenceBase(args:{jobId:string;taskId:string;invocation:IntelligenceInvocation;subject:IntelligenceSubject;resolved?:ResolvedToken|null}):Omit<IntelligenceEvidence,'id'|'status'|'summary'|'data'|'observedAt'|'fetchedAt'|'limitations'> {
  const network=args.resolved?.network || normalizedNetwork(args.subject.network); const address=args.resolved?.address || args.subject.address?.trim();
  return { jobId:args.jobId,taskId:args.taskId,capabilityId:args.invocation.capabilityId,implementationId:args.invocation.implementationId,provider:args.invocation.provider,subjectKind:args.subject.kind,subjectQuery:args.subject.query,...(network?{network}:{}),...(address?{address}:{}) };
}
function makeEvidence(base:ReturnType<typeof evidenceBase>, args:{status:IntelligenceEvidenceStatus;summary:string;data?:Record<string,unknown>;sourceUrl?:string;limitations?:string[];observedAt?:string;freshnessSeconds?:number;providerConfidence?:number;derivationVersion?:string}):IntelligenceEvidence {
  const fetchedAt=new Date().toISOString(); return {id:`iev_${randomUUID()}`,...base,status:args.status,summary:args.summary,data:args.data??{},...(args.sourceUrl?{sourceUrl:safeUrl(args.sourceUrl)}:{}),observedAt:args.observedAt??fetchedAt,fetchedAt,...(args.freshnessSeconds===undefined?{}:{freshnessSeconds:args.freshnessSeconds}),...(args.providerConfidence===undefined?{}:{providerConfidence:args.providerConfidence}),...(args.derivationVersion?{derivationVersion:args.derivationVersion}:{}),limitations:args.limitations??[]};
}

async function dexScreener(invocation:IntelligenceInvocation, subject:IntelligenceSubject, base:ReturnType<typeof evidenceBase>, resolved:ResolvedToken|null, readCache:Map<string,Promise<unknown>>):Promise<IntelligenceEvidence> {
  if(!resolved) return makeEvidence(base,{status:'unavailable',summary:'Token address/network could not be resolved for DEX market data.',limitations:['A unique token/network or contract address is required.']});
  const url=`https://api.dexscreener.com/token-pairs/v1/${encodeURIComponent(dexscreenerNetwork(resolved.network))}/${encodeURIComponent(resolved.address)}`;
  if(readCache.has(`dexscreener:${url}`)) currentProviderRequestLedger()?.recordReuse('dexscreener');
  const payload=await singleFlight(readCache,`dexscreener:${url}`,()=>dexScreenerJson(url));
  const canonical=resolveCanonicalAsset(subject.query,subject.network,subject.address).selected;
  const rows=array(payload).map(object)
    .filter((row)=>canonical
      ? string(row.chainId)===dexscreenerNetwork(canonical.network)&&string(object(row.baseToken).address)?.toLowerCase()===canonical.address.toLowerCase()
      : [object(row.baseToken),object(row.quoteToken)].some((token)=>string(token.address)?.toLowerCase()===resolved.address.toLowerCase()))
    .sort((a,b)=>(number(object(b.liquidity).usd)??0)-(number(object(a.liquidity).usd)??0));
  const top=rows[0]; if(!top) return makeEvidence(base,{status:'unavailable',summary:canonical?'No exact-chain base-token DEX observation was returned; quote-side price was not substituted.':'DEX Screener returned no pools containing the resolved token mint.',sourceUrl:resolved.sourceUrl??url});
  const liquidity=number(object(top.liquidity).usd); const volume24h=number(object(top.volume).h24); const price=number(top.priceUsd); const marketCap=number(top.marketCap); const fdv=number(top.fdv);
  const matchedToken=[object(top.baseToken),object(top.quoteToken)].find((token)=>string(token.address)?.toLowerCase()===resolved.address.toLowerCase())!;
  const snapshotFingerprint=createHash('sha256').update(`dexscreener:${url}:${JSON.stringify(payload)}`).digest('hex');
  const facts={symbol:string(matchedToken.symbol),tokenAddress:resolved.address,priceUsd:price,liquidityUsd:liquidity,volume24hUsd:volume24h,marketCapUsd:marketCap,fdvUsd:fdv,priceChange:top.priceChange,txns:top.txns,pairAddress:string(top.pairAddress),dexId:string(top.dexId),poolCount:rows.length,
    requestParameters:{endpoint:'/token-pairs/v1/{chainId}/{tokenAddress}',network:resolved.network,tokenAddress:resolved.address},snapshotFingerprint,...(canonical?{observedPairNetwork:string(top.chainId),observedBaseTokenAddress:string(object(top.baseToken).address)}:{})};
  return makeEvidence(base,{status:'verified',summary:`DEX market data: price ${price??'n/a'} USD; top-pool liquidity ${liquidity??'n/a'} USD; 24h volume ${volume24h??'n/a'} USD.`,data:facts,sourceUrl:string(top.url)??resolved.sourceUrl??url,limitations:['Liquidity and volume are pool/DEX observations and may not represent all venues.']});
}

async function coinGecko(invocation:IntelligenceInvocation, subject:IntelligenceSubject, base:ReturnType<typeof evidenceBase>, resolved:ResolvedToken|null):Promise<IntelligenceEvidence> {
  const proKey=env('COINGECKO_API_KEY'); const demoKey=env('COINGECKO_DEMO_API_KEY'); const key=proKey||demoKey; if(!key) return makeEvidence(base,{status:'unavailable',summary:'CoinGecko API key is not configured.'});
  const h=headers({[proKey?'x-cg-pro-api-key':'x-cg-demo-api-key']:key}); const apiBase=proKey?'https://pro-api.coingecko.com/api/v3':'https://api.coingecko.com/api/v3';
  const search=object(await fetchJson(`${apiBase}/search?query=${encodeURIComponent(subject.query)}`,{headers:h}));
  const coins=array(search.coins).map(object); const q=subject.query.replace(/^\$/,'').toLowerCase();
  const exact=coins.filter((c)=>string(c.symbol)?.toLowerCase()===q||string(c.name)?.toLowerCase()===q);
  // CoinGecko names/symbols are not unique. Confirm its platform contract
  // matches the SAME resolved token before merging any market observations.
  const knownBonk=resolved?.network==='solana'&&pinnedTokenFor(subject.query,'solana')?.address===resolved.address;
  const coin=knownBonk?exact.find((c)=>string(c.id)==='bonk'):exact.length===1?exact[0]:undefined;
  const id=coin&&string(coin.id); if(!id||!resolved) return makeEvidence(base,{status:'unavailable',summary:'CoinGecko symbol lookup is ambiguous or the token mint is not resolved; no coin market data was attributed.'});
  const meta=object(await fetchJson(`${apiBase}/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`,{headers:h}));
  const platform=({ethereum:'ethereum',base:'base',arbitrum:'arbitrum-one',bnb:'binance-smart-chain',solana:'solana'} as Record<string,string>)[resolved.network];
  const observedAddress=platform?(string(object(meta.platforms)[platform])||string(object(object(meta.detail_platforms)[platform]).contract_address)):undefined;
  if(!observedAddress||observedAddress.toLowerCase()!==resolved.address.toLowerCase())
    return makeEvidence(base,{status:'unavailable',summary:`CoinGecko asset identity for ${id} could not be matched to the resolved ${resolved.network} token mint. Price results were not merged.`,data:{coinId:id,expectedAddress:resolved.address,providerAddress:observedAddress??null},limitations:['Do not combine prices from an unresolved CoinGecko listing with mint-scoped provider evidence.']});
  const price=object(await fetchJson(`${apiBase}/simple/price?ids=${encodeURIComponent(id)}&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true&include_24hr_change=true&include_last_updated_at=true`,{headers:h}));
  const row=object(price[id]);
  return makeEvidence(base,{status:'verified',summary:`CoinGecko market snapshot for ${string(coin.name)??subject.query}: ${number(row.usd)??'n/a'} USD.`,data:{coinId:id,name:string(coin.name),symbol:string(coin.symbol),market:row,resolvedAddress:resolved?.address},sourceUrl:`https://www.coingecko.com/en/coins/${encodeURIComponent(id)}`,limitations:['Market aggregates can differ across venues and update intervals.']});
}

async function defillama(invocation:IntelligenceInvocation, subject:IntelligenceSubject, base:ReturnType<typeof evidenceBase>, readCache:Map<string,Promise<unknown>>):Promise<IntelligenceEvidence> {
  const snapshot=async(dataset:keyof typeof publicDatasetUrls)=>readPublicSnapshot(readCache,dataset,url=>fetchJson(url,{headers:headers()}),()=>currentProviderRequestLedger()?.recordReuse('defillama'));
  if(invocation.capabilityId==='protocol.tvl.read'||invocation.capabilityId==='protocol.metrics.read') {
    const snap=await snapshot('protocols');
    const network=normalizedNetwork(subject.network);
    const {match,diagnostics:protocolResolution}=resolveScopedProtocolSnapshot(snap.payload,subject.query,network||undefined);
    const provenance={requestParameters:{endpoint:publicDatasetUrls.protocols,subject:subject.query,network:network||null},snapshotFingerprint:snap.fingerprint};
    if(!match)return makeEvidence(base,{status:'unavailable',summary:`DefiLlama could not uniquely resolve this protocol/version (${protocolResolution.reason}).`,data:{protocolResolution,...provenance},observedAt:snap.retrievedAt,limitations:['A protocol family can contain multiple versions. No arbitrary version was selected. Candidate values are unconfirmed alternatives, not the requested protocol total or independent observations; never sum them or treat them as lending-market liquidity.']});
    const identity=protocolDeploymentEvidence(subject.query,subject.network,subject.address);
    if(identity.providerMapping&&match.slug.toLowerCase()!==identity.providerMapping.defillama){
      return makeEvidence(base,{status:'unavailable',summary:'Provider protocol slug conflicts with the reviewed version mapping.',data:{protocolResolution,...provenance},observedAt:snap.retrievedAt,limitations:['No differently mapped aggregate was substituted for the requested protocol.']});
    }
    const {row,...metric}=match;
    return makeEvidence(base,{status:metric.match==='exact'&&metric.tvlUsd!==null?'verified':'partial',
      summary:`DefiLlama ${metric.name}: ${network?`${network} TVL`:'protocol total TVL'} ${metric.tvlUsd??'unavailable'} USD.`,
      data:{scopedProtocolTvl:metric,protocolResolution,providerProtocolRecord:jsonExcerpt(row),...provenance},observedAt:snap.retrievedAt,
      sourceUrl:`https://defillama.com/protocol/${encodeURIComponent(metric.slug)}`,
      limitations:['TVL is provider-normalized, not solvency, market-specific liquidity or safety. The raw protocol record may include cross-chain totals; use scopedProtocolTvl for the requested chain.','Observation time is dataset retrieval, not a provider-supplied market timestamp. Same snapshot fingerprint is not independent confirmation.',...(metric.match==='exact'?[]:['Protocol family match only; version requires confirmation.'])]});
  }
  if(invocation.capabilityId==='protocol.yield.read') {
    const snap=await snapshot('yields'); const payload=object(snap.payload); const q=subject.query.toLowerCase();
    const network=normalizedNetwork(subject.network);
    const canonical=subject.kind==='token'||subject.kind==='stablecoin'?resolveCanonicalAsset(subject.query,subject.network,subject.address).selected:null;
    const pools=array(payload.data).map(object).filter((p)=>{
      if(canonical)return matchesCanonicalYieldPool(canonical,{network:string(p.chain)??'',underlyingTokens:array(p.underlyingTokens)});
      if(network&&normalizedNetwork(string(p.chain))!==network)return false;
      const project=string(p.project)?.toLowerCase()??'';
      const symbol=string(p.symbol)?.toLowerCase()??'';
      return subject.kind==='protocol' ? (project===q||project.startsWith(`${q}-`)) :
        (subject.kind==='stablecoin'||subject.kind==='token') ? symbol===q : false;
    }).sort((a,b)=>(number(b.tvlUsd)??0)-(number(a.tvlUsd)??0)).slice(0,10)
      .map(p=>({pool:string(p.pool)??null,project:string(p.project)??null,chain:string(p.chain)??null,symbol:string(p.symbol)??null,
        tvlUsd:number(p.tvlUsd)??null,apy:number(p.apy)??null,apyBase:number(p.apyBase)??null,apyReward:number(p.apyReward)??null,
        underlyingTokens:array(p.underlyingTokens).filter(v=>typeof v==='string').slice(0,8),canonicalUnderlyingAssetId:canonicalYieldPoolAssetId(string(p.chain)??'',array(p.underlyingTokens))}));
    return makeEvidence(base,{status:pools.length?'partial':'unavailable',summary:pools.length?`DefiLlama returned ${pools.length} subject-matched yield pools. Exact lending market, asset and activity still require confirmation.`:'No matching DefiLlama yield pools were found.',data:{pools,requestParameters:{endpoint:publicDatasetUrls.yields,subject:subject.query,network:network||null},snapshotFingerprint:snap.fingerprint},observedAt:snap.retrievedAt,sourceUrl:'https://defillama.com/yields',limitations:['Displayed APY may include incentives and can change quickly; it is not a guarantee of return.','Pool matches are subject-scoped observations, not verified lending-market availability or available withdrawal liquidity. A canonicalUnderlyingAssetId is only a single-underlying contract match on the reported chain, not proof of market or reserve identity.']});
  }
  const canonical=resolveCanonicalAsset(subject.query,subject.network,subject.address).selected;
  if(canonical?.representation==='bridged')return makeEvidence(base,{status:'unavailable',summary:'DeFiLlama family aggregate cannot establish this bridged contract measurement.',limitations:['No issuer-native or family aggregate was substituted for a bridged representation.']});
  const snap=await snapshot('stablecoins'); const payload=object(snap.payload); const q=(canonical?.symbol??subject.query).toLowerCase();
  const assets=array(payload.peggedAssets).map(object); const exact=assets.filter((p)=>string(p.symbol)?.toLowerCase()===q);
  const row=canonical?(exact.length===1?exact[0]:undefined):exact[0]||assets.find((p)=>string(p.name)?.toLowerCase()===q)||assets.find((p)=>string(p.name)?.toLowerCase().includes(q));
  return makeEvidence(base,{status:row?(subject.network?'partial':'verified'):'unavailable',summary:row?`DefiLlama stablecoin snapshot for ${string(row.symbol)??subject.query}.`:'DefiLlama could not resolve this stablecoin.',data:{...(row?jsonExcerpt(row):{}),requestParameters:{endpoint:publicDatasetUrls.stablecoins,subject:subject.query,network:subject.network??null},snapshotFingerprint:snap.fingerprint},observedAt:snap.retrievedAt,sourceUrl:'https://defillama.com/stablecoins',limitations:['Supply and peg data are provider-normalized observations, not an audit of reserves.','Global stablecoin snapshot does not independently establish the requested chain or native contract state.']});
}

async function nansen(invocation:IntelligenceInvocation, subject:IntelligenceSubject, base:ReturnType<typeof evidenceBase>, resolved:ResolvedToken|null, readCache:Map<string,Promise<unknown>>):Promise<IntelligenceEvidence> {
  const key=env('NANSEN_API_KEY'); if(!key) return makeEvidence(base,{status:'unavailable',summary:'Nansen API key is not configured.'});
  const h=headers({'apiKey':key,'content-type':'application/json'}); const network=nansenNetwork(resolved?.network||normalizedNetwork(subject.network)); const address=resolved?.address||subject.address?.trim()||(/^0x[a-fA-F0-9]{40}$/.test(subject.query)||/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(subject.query)?subject.query:'');
  if(!network||!address) return makeEvidence(base,{status:'unavailable',summary:'Nansen requires a resolved network and address for this capability.'});
  let path=''; let body:JsonObject={};
  if(invocation.capabilityId==='token.holders.analyze') { path='/api/v1/tgm/holders'; body={chain:network,token_address:address,aggregate_by_entity:false,label_type:'all_holders',pagination:{page:1,per_page:20},order_by:[{field:'token_amount',direction:'DESC'}]}; }
  else if(invocation.capabilityId==='smartmoney.flow.read'||invocation.capabilityId==='token.smartmoney.read'||invocation.capabilityId==='smartmoney.accumulation.detect') { path='/api/v1/tgm/flow-intelligence'; body={chain:network,token_address:address,timeframe:'1d'}; }
  else if(invocation.capabilityId==='wallet.performance.analyze') { const to=new Date(); const from=new Date(to.getTime()-90*86400000); path='/api/v1/profiler/address/pnl-summary'; body={address,chain:network,date:{from:from.toISOString(),to:to.toISOString()}}; }
  else if(invocation.capabilityId==='wallet.activity.analyze') { const to=new Date(); const from=new Date(to.getTime()-30*86400000); path='/api/v1/profiler/address/transactions'; body={address,chain:network,date:{from:from.toISOString(),to:to.toISOString()},hide_spam_token:true,pagination:{page:1,per_page:20},order_by:[{field:'block_timestamp',direction:'DESC'}]}; }
  else if(invocation.capabilityId==='wallet.cluster.analyze') { path='/api/v1/profiler/address/related-wallets'; body={address,chain:network,pagination:{page:1,per_page:20},order_by:[{field:'order',direction:'ASC'}]}; }
  else { path='/api/v1/profiler/address/current-balance'; body={address,chain:network}; }
  const endpoint=`https://api.nansen.ai${path}`;
  const requestKey=`nansen:${path}:${JSON.stringify(body)}`;
  // Both token.smartmoney.read and smartmoney.flow.read use this exact
  // metered endpoint. A collection-local single-flight read avoids paying
  // twice for one identical snapshot and preserves that common lineage.
  const read=()=>fetchJson(endpoint,{method:'POST',headers:h,body:JSON.stringify(body)});
  if(path==='/api/v1/tgm/flow-intelligence'&&readCache.has(requestKey)) currentProviderRequestLedger()?.recordReuse('nansen');
  const payload=path==='/api/v1/tgm/flow-intelligence'
    ? await singleFlight(readCache,requestKey,read)
    : await read();
  const d=object(payload); const rows=array(d.data);
  const status=rows.length||Object.keys(object(d.data)).length?'verified':'partial';
  const normalized:SmartMoneyFlowSignal|null=path==='/api/v1/tgm/flow-intelligence'
    ? extractNansenSmartMoneyUsdFlow(payload):null;
  const publicParameters={endpoint:path,chain:network,...(body.token_address?{tokenAddress:address}:{}),...(body.timeframe?{timeframe:body.timeframe}:{})};
  const snapshotFingerprint=createHash('sha256').update(`${requestKey}:${JSON.stringify(payload)}`).digest('hex');
  return makeEvidence(base,{status,summary:`Nansen ${invocation.capabilityId} returned ${rows.length||Object.keys(object(d.data)).length} structured record(s).`,
    data:{...jsonExcerpt(payload),requestParameters:publicParameters,snapshotFingerprint,...(normalized?{normalizedSmartMoneyFlow:normalized}:{})},
    sourceUrl:'https://app.nansen.ai',
    limitations:[invocation.capabilityId==='wallet.cluster.analyze'?'Related-wallet evidence shows first-degree relationships; it does not prove common ownership.':'Nansen labels/segments are provider-defined intelligence and should be attributed as such.',
      ...(path==='/api/v1/tgm/flow-intelligence'?['The explicit 1d request window is recorded; reported cohorts do not establish beneficial ownership, trading intent or whole-market direction.','Capabilities sharing a snapshotFingerprint reused one provider response; they are not independent corroboration.']:[])]});
}

let goPlusTokenCache:{token:string;expiresAt:number}|null=null;
async function goPlusAccessToken():Promise<string> {
  const staticToken=env('GOPLUS_ACCESS_TOKEN'); if(staticToken) return staticToken;
  const appKey=env('GOPLUS_APP_KEY'); const appSecret=env('GOPLUS_APP_SECRET');
  if(!appKey||!appSecret) return '';
  if(goPlusTokenCache && goPlusTokenCache.expiresAt>Date.now()) return goPlusTokenCache.token;
  const time=Math.floor(Date.now()/1000);
  const sign=createHash('sha1').update(`${appKey}${time}${appSecret}`).digest('hex');
  const payload=object(await fetchJson('https://api.gopluslabs.io/api/v1/token',{method:'POST',headers:headers({'content-type':'application/json'}),body:JSON.stringify({app_key:appKey,sign,time})}));
  const result=object(payload.result); const token=string(result.access_token); const expiresIn=number(result.expires_in);
  if(!token) throw new Error(`GoPlus token exchange returned no access token (code=${number(payload.code)??'unknown'} message=${string(payload.message)??'unknown'}).`);
  if(expiresIn && expiresIn>0) {
    const lifetimeMs=expiresIn*1000; const refreshSkewMs=Math.min(60000,Math.max(5000,lifetimeMs*0.1));
    goPlusTokenCache={token,expiresAt:Date.now()+Math.max(1000,lifetimeMs-refreshSkewMs)};
  }
  return token;
}

async function goPlus(invocation:IntelligenceInvocation, subject:IntelligenceSubject, base:ReturnType<typeof evidenceBase>, resolved:ResolvedToken|null):Promise<IntelligenceEvidence> {
  if(!resolved) return makeEvidence(base,{status:'unavailable',summary:'GoPlus requires a resolved token address and network.'});
  const token=await goPlusAccessToken(); if(!token) return makeEvidence(base,{status:'unavailable',summary:'GoPlus credentials are not configured.'});
  const h=headers({Authorization:`Bearer ${token}`}); const chain=goPlusChain(resolved.network); let url='';
  if(resolved.network==='solana') url=`https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${encodeURIComponent(resolved.address)}`;
  else if(chain) url=`https://api.gopluslabs.io/api/v1/token_security/${chain}?contract_addresses=${encodeURIComponent(resolved.address)}`;
  else return makeEvidence(base,{status:'unavailable',summary:`GoPlus adapter does not map network ${resolved.network}.`});
  const payload=object(await fetchJson(url,{headers:h})); const result=object(payload.result); const row=object(result[resolved.address.toLowerCase()]??result[resolved.address]);
  const summary=invocation.capabilityId==='token.deployer.analyze'
    ? `GoPlus deployer/owner snapshot: creator ${string(row.creator_address)??'unknown'}; owner ${string(row.owner_address)??'unknown'}.`
    : `GoPlus token-security snapshot returned ${Object.keys(row).length} risk/contract fields.`;
  return makeEvidence(base,{status:Object.keys(row).length?'verified':'partial',summary,data:jsonExcerpt(row),sourceUrl:'https://gopluslabs.io/token-security',limitations:['GoPlus fields are security signals, not a guarantee that a token is safe or malicious.']});
}

async function bubblemaps(invocation:IntelligenceInvocation, subject:IntelligenceSubject, base:ReturnType<typeof evidenceBase>, resolved:ResolvedToken|null):Promise<IntelligenceEvidence> {
  const key=env('BUBBLEMAPS_API_KEY'); if(!key) return makeEvidence(base,{status:'unavailable',summary:'Bubblemaps API key is not configured.'});
  if(!resolved) return makeEvidence(base,{status:'unavailable',summary:'Bubblemaps requires a resolved token address and network.'});
  const chain=bubblemapsNetwork(resolved.network); const map=invocation.capabilityId==='wallet.cluster.analyze'; const url=`https://api.bubblemaps.io/v0/tokens/${map?'map':'holders'}/${encodeURIComponent(chain)}/${encodeURIComponent(resolved.address)}${map?'?use_magic_nodes=true&return_metadata=true':'?limit=80&return_metadata=true'}`;
  const payload=await fetchJson(url,{headers:headers({'X-API-Key':key})}); const rows=array(payload); const obj=object(payload);
  return makeEvidence(base,{status:rows.length||Object.keys(obj).length?'verified':'partial',summary:`Bubblemaps returned ${rows.length||Object.keys(obj).length} holder/map records.`,data:jsonExcerpt(payload),sourceUrl:`https://app.bubblemaps.io/${encodeURIComponent(chain)}/token/${encodeURIComponent(resolved.address)}`,limitations:[map?'Clusters/links show observed address relationships; they do not establish common ownership.':'Holder distribution is a point-in-time provider observation.']});
}

async function birdeye(invocation:IntelligenceInvocation, subject:IntelligenceSubject, base:ReturnType<typeof evidenceBase>, resolved:ResolvedToken|null):Promise<IntelligenceEvidence> {
  const key=env('BIRDEYE_API_KEY'); if(!key) return makeEvidence(base,{status:'unavailable',summary:'Birdeye API key is not configured.'});
  if(!resolved||resolved.network!=='solana') return makeEvidence(base,{status:'unavailable',summary:'The M5B.1 Birdeye adapter is limited to resolved Solana tokens.'});
  const common=headers({'X-API-KEY':key,'x-chain':'solana'}); let path='';
  if(invocation.capabilityId==='token.market.read'||invocation.capabilityId==='token.liquidity.analyze') path=`/defi/token_overview?address=${encodeURIComponent(resolved.address)}`;
  else if(invocation.capabilityId==='token.holders.analyze') path=`/defi/v3/token/holder?address=${encodeURIComponent(resolved.address)}&offset=0&limit=100`;
  else return makeEvidence(base,{status:'unavailable',summary:'This Birdeye capability requires a provider endpoint not enabled in M5B.1.'});
  const url=`https://public-api.birdeye.so${path}`; const payload=await fetchJson(url,{headers:common});
  return makeEvidence(base,{status:'verified',summary:`Birdeye returned Solana ${invocation.capabilityId} intelligence.`,data:jsonExcerpt(payload),sourceUrl:`https://birdeye.so/token/${encodeURIComponent(resolved.address)}?chain=solana`,limitations:['Birdeye enrichment is provider-specific and is corroborative rather than sole proof of token safety.']});
}

async function etherscan(invocation:IntelligenceInvocation, subject:IntelligenceSubject, base:ReturnType<typeof evidenceBase>, resolved:ResolvedToken|null):Promise<IntelligenceEvidence> {
  const key=env('ETHERSCAN_API_KEY'); if(!key) return makeEvidence(base,{status:'unavailable',summary:'Etherscan API key is not configured.'});
  const network=resolved?.network||normalizedNetwork(subject.network); const chainId=etherscanChainId(network); const explorer=etherscanExplorer(network);
  if(!chainId||!explorer) return makeEvidence(base,{status:'unavailable',summary:`Etherscan V2 is not mapped for ${network||'the unresolved network'}.`});
  const api='https://api.etherscan.io/v2/api';
  if(invocation.capabilityId==='token.deployer.analyze') {
    if(!resolved) return makeEvidence(base,{status:'unavailable',summary:'Etherscan deployer analysis requires a resolved EVM token contract.'});
    const creation=object(await fetchJson(`${api}?chainid=${chainId}&module=contract&action=getcontractcreation&contractaddresses=${encodeURIComponent(resolved.address)}&apikey=${encodeURIComponent(key)}`,{headers:headers()}));
    const rows=array(creation.result).map(object); const row=rows[0]; const creator=string(row?.contractCreator)||string(row?.contractCreatorAddress); const txHash=string(row?.txHash)||string(row?.transactionHash);
    if(!creator) return makeEvidence(base,{status:'unavailable',summary:'Etherscan returned no contract-creator record for this token.',data:jsonExcerpt(creation),sourceUrl:`${explorer}/address/${encodeURIComponent(resolved.address)}`});
    const history=object(await fetchJson(`${api}?chainid=${chainId}&module=account&action=txlist&address=${encodeURIComponent(creator)}&startblock=0&endblock=99999999&page=1&offset=25&sort=asc&apikey=${encodeURIComponent(key)}`,{headers:headers()}));
    const txs=array(history.result).map(object).slice(0,25);
    return makeEvidence(base,{status:'verified',summary:`Etherscan identifies ${creator} as the contract creator; ${txs.length} earliest public transactions were preserved for deployer context.`,data:{contractAddress:resolved.address,creator,creationTxHash:txHash??null,creatorEarlyTransactions:txs},sourceUrl:`${explorer}/address/${encodeURIComponent(resolved.address)}`,limitations:['Contract creator evidence does not establish real-world identity, beneficial ownership, or malicious intent.','The preserved transaction sample is bounded and is not an exhaustive deployer-history audit.']});
  }
  if(invocation.capabilityId==='wallet.activity.analyze') {
    const address=subject.address?.trim()||(/^0x[a-fA-F0-9]{40}$/.test(subject.query)?subject.query:''); if(!address) return makeEvidence(base,{status:'unavailable',summary:'Etherscan wallet activity requires an EVM address.'});
    const [normal,erc20]=await Promise.all([
      fetchJson(`${api}?chainid=${chainId}&module=account&action=txlist&address=${encodeURIComponent(address)}&startblock=0&endblock=99999999&page=1&offset=25&sort=desc&apikey=${encodeURIComponent(key)}`,{headers:headers()}),
      fetchJson(`${api}?chainid=${chainId}&module=account&action=tokentx&address=${encodeURIComponent(address)}&startblock=0&endblock=99999999&page=1&offset=25&sort=desc&apikey=${encodeURIComponent(key)}`,{headers:headers()}),
    ]);
    const normalRows=array(object(normal).result).map(object); const tokenRows=array(object(erc20).result).map(object);
    return makeEvidence(base,{status:'verified',summary:`Etherscan returned ${normalRows.length} recent normal transactions and ${tokenRows.length} recent ERC-20 transfers for this wallet.`,data:{normalTransactions:normalRows,erc20Transfers:tokenRows},sourceUrl:`${explorer}/address/${encodeURIComponent(address)}`,limitations:['This is a bounded recent-activity sample, not a complete behavioral or performance assessment.','Transaction activity does not establish wallet identity or intent.']});
  }
  return makeEvidence(base,{status:'unavailable',summary:`Etherscan adapter does not implement ${invocation.capabilityId}.`});
}

async function alchemy(invocation:IntelligenceInvocation, subject:IntelligenceSubject, base:ReturnType<typeof evidenceBase>, resolved:ResolvedToken|null):Promise<IntelligenceEvidence> {
  const key=env('ALCHEMY_API_KEY'); if(!key) return makeEvidence(base,{status:'unavailable',summary:'Alchemy API key is not configured.'});
  if(invocation.capabilityId==='token.holders.analyze') {
    if(!resolved||resolved.network!=='solana') return makeEvidence(base,{status:'unavailable',summary:'Alchemy holder concentration in M5B.1 is currently limited to resolved Solana tokens.'});
    const rpc=`https://solana-mainnet.g.alchemy.com/v2/${encodeURIComponent(key)}`; const slotPayload=await rpcJson(rpc,'getSlot',[]); const slot=number(slotPayload.result); if(slot===undefined) return makeEvidence(base,{status:'unavailable',summary:'Alchemy did not return a current Solana slot.'});
    const [holdersPayload,supplyPayload]=await Promise.all([rpcJson(rpc,'getTokenHoldersAtSlot',{mint:resolved.address,slot,limit:1000,sortBy:'balance_desc'}),rpcJson(rpc,'getTokenSupply',[resolved.address])]);
    const holders=array(object(holdersPayload.result).holders).map(object); const supply=object(object(supplyPayload.result).value); const totalSupplyRaw=bigint(supply.amount); const balances=holders.map((row)=>bigint(row.balanceRaw)).filter((value):value is bigint=>value!==undefined);
    const concentration=totalSupplyRaw===undefined?{}:concentrationMetrics(balances,totalSupplyRaw);
    const topHolders=holders.slice(0,20).map((row)=>({holder:string(row.holder),owner:string(row.owner),balanceRaw:string(row.balanceRaw),balanceUi:string(row.balanceUi)}));
    const concentrationSummary=`top-1 ${number(concentration.top1Pct)??'n/a'}%; top-5 ${number(concentration.top5Pct)??'n/a'}%; top-10 ${number(concentration.top10Pct)??'n/a'}%; top-20 ${number(concentration.top20Pct)??'n/a'}%`;
    return makeEvidence(base,{status:holders.length?'verified':'partial',summary:holders.length?`Alchemy returned ${holders.length} ranked Solana token holders; AgentPlace calculated ${concentrationSummary}.`:'Alchemy returned no holder rows for this Solana token.',data:{slot,totalSupplyRaw:string(supply.amount),decimals:number(supply.decimals),uiAmountString:string(supply.uiAmountString),concentration,topHolders,requestParameters:{provider:'alchemy',method:'getTokenHoldersAtSlot',mint:resolved.address,slot,limit:1000,sortBy:'balance_desc'}},sourceUrl:'https://www.alchemy.com/docs/chains/solana/solana-api-endpoints/get-token-holders-at-slot',limitations:['Concentration is an AgentPlace deterministic calculation from provider-returned balances and token supply.','Holder addresses are not identity claims; program, LP, treasury, burn or exchange addresses are not automatically excluded.']});
  }
  if(invocation.capabilityId==='wallet.profile') {
    const address=subject.address?.trim()||subject.query.trim(); if(!address) return makeEvidence(base,{status:'unavailable',summary:'Alchemy wallet profile requires an address.'});
    const requested=normalizedNetwork(subject.network); const isEvm=/^0x[a-fA-F0-9]{40}$/.test(address); const isSolana=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address); const mapped=requested?alchemyPortfolioNetwork(requested):undefined; const networks=requested?(mapped&&((isEvm&&mapped!=='sol-mainnet')||(isSolana&&mapped==='sol-mainnet'))?[mapped]:[]):isEvm?['eth-mainnet','base-mainnet','arb-mainnet','bnb-mainnet']:isSolana?['sol-mainnet']:[];
    if(!networks.length) return makeEvidence(base,{status:'unavailable',summary:`Alchemy Portfolio API cannot safely resolve this address and network${requested?` (${requested})`:''}.`});
    const payload=object(await fetchJson(`https://api.g.alchemy.com/data/v1/${encodeURIComponent(key)}/assets/tokens/by-address`,{method:'POST',headers:headers({'content-type':'application/json'}),body:JSON.stringify({addresses:[{address,networks}],withMetadata:true,withPrices:true,includeNativeTokens:true,includeErc20Tokens:true,includeBlockMetadata:false})}));
    const tokens=array(object(payload.data).tokens).map(object); const partialErrors=array(object(payload.error).partialErrors);
    return makeEvidence(base,{status:tokens.length?'verified':partialErrors.length?'partial':'unavailable',summary:`Alchemy returned ${tokens.length} current token-balance record(s) across ${networks.length} requested network(s).`,data:{tokens:tokens.slice(0,100),partialErrors},sourceUrl:'https://www.alchemy.com/docs/data/portfolio-apis/portfolio-api-endpoints/portfolio-api-endpoints/get-tokens-by-address',limitations:['Portfolio data is current provider-indexed state and is not a performance score or ownership attribution.','Partial network errors are preserved rather than silently discarded.']});
  }
  if(invocation.capabilityId==='wallet.activity.analyze') {
    const network=normalizedNetwork(subject.network); const address=subject.address?.trim()||subject.query.trim(); if(network!=='solana'||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return makeEvidence(base,{status:'unavailable',summary:'Alchemy wallet activity in M5B.1 is currently limited to a resolved Solana wallet address.'});
    const rpc=`https://solana-mainnet.g.alchemy.com/v2/${encodeURIComponent(key)}`; const payload=await rpcJson(rpc,'getSignaturesForAddress',[address,{limit:50}]); const rows=array(payload.result).map(object);
    return makeEvidence(base,{status:rows.length?'verified':'partial',summary:`Alchemy returned ${rows.length} recent Solana signatures for this wallet.`,data:{signatures:rows},sourceUrl:'https://www.alchemy.com/docs/solana/solana-api-overview',limitations:['Signature history is a bounded activity sample and is not a wallet-performance or identity assessment.']});
  }
  return makeEvidence(base,{status:'unavailable',summary:`Alchemy adapter does not implement ${invocation.capabilityId}.`});
}

async function theGraph(invocation:IntelligenceInvocation, subject:IntelligenceSubject, base:ReturnType<typeof evidenceBase>):Promise<IntelligenceEvidence> {
  const key=env('THEGRAPH_API_KEY'); const subgraphId=env('THEGRAPH_UNISWAP_V3_ARBITRUM_SUBGRAPH_ID');
  if(!key||!subgraphId) return makeEvidence(base,{status:'unavailable',summary:'The Graph Uniswap V3 Arbitrum connector is not configured.'});
  const network=normalizedNetwork(subject.network); if(network!=='arbitrum'||!/uniswap/i.test(subject.query)) return makeEvidence(base,{status:'unavailable',summary:'This schema-pinned The Graph connector is limited to Uniswap V3 on Arbitrum.'});
  const query='query AgentPlaceUniswapV3Metrics { factories(first: 1) { id poolCount txCount totalVolumeUSD totalFeesUSD totalValueLockedUSD } bundles(first: 1) { id ethPriceUSD } }';
  const payload=object(await fetchJson(`https://gateway.thegraph.com/api/subgraphs/id/${encodeURIComponent(subgraphId)}`,{method:'POST',headers:headers({'content-type':'application/json',Authorization:`Bearer ${key}`}),body:JSON.stringify({query,operationName:'AgentPlaceUniswapV3Metrics',variables:{}})}));
  const errors=array(payload.errors); const data=object(payload.data); const factories=array(data.factories).map(object);
  if(errors.length||!factories.length) return makeEvidence(base,{status:'partial',summary:'The Graph query did not return a complete schema-pinned Uniswap V3 metric set.',data:{errors,data:jsonExcerpt(data)},sourceUrl:`https://thegraph.com/explorer/subgraphs/${encodeURIComponent(subgraphId)}?chain=arbitrum-one&view=Query`,limitations:['Subgraph schemas and deployments can change; schema mismatch is preserved as partial evidence.']});
  const factory=factories[0]??{}; return makeEvidence(base,{status:'verified',summary:`The Graph returned Uniswap V3 Arbitrum factory metrics: ${string(factory.poolCount)??'n/a'} pools and ${string(factory.totalVolumeUSD)??'n/a'} USD cumulative volume.`,data:{factory,bundles:array(data.bundles).map(object)},sourceUrl:`https://thegraph.com/explorer/subgraphs/${encodeURIComponent(subgraphId)}?chain=arbitrum-one&view=Query`,limitations:['These are schema-pinned subgraph observations, not a universal DEX safety or profitability assessment.']});
}

async function blockscout(invocation:IntelligenceInvocation, subject:IntelligenceSubject, base:ReturnType<typeof evidenceBase>, resolved:ResolvedToken|null):Promise<IntelligenceEvidence> {
  if(!resolved) return makeEvidence(base,{status:'unavailable',summary:'Blockscout requires a resolved token address and network.'});
  const root=blockscoutRoot(resolved.network); if(!root) return makeEvidence(base,{status:'unavailable',summary:`Blockscout verification is not configured for ${resolved.network}.`});
  const tokenPayload=object(await fetchJson(`${root}/api?module=token&action=getToken&contractaddress=${encodeURIComponent(resolved.address)}`,{headers:headers()})); const token=object(tokenPayload.result);
  const holderPayload=object(await fetchJson(`${root}/api?module=token&action=getTokenHolders&contractaddress=${encodeURIComponent(resolved.address)}&page=1&offset=100`,{headers:headers()})); const holderRows=array(holderPayload.result).map(object);
  const totalSupplyRaw=bigint(token.totalSupply); const rawBalances=holderRows.map((row)=>bigint(row.value)).filter((value):value is bigint=>value!==undefined); const concentration=totalSupplyRaw===undefined?{}:concentrationMetrics(rawBalances,totalSupplyRaw);
  const topHolders=holderRows.map((row)=>({address:string(row.address),value:string(row.value)})).slice(0,20);
  const concentrationSummary=`top-1 ${number(concentration.top1Pct)??'n/a'}%; top-5 ${number(concentration.top5Pct)??'n/a'}%; top-10 ${number(concentration.top10Pct)??'n/a'}%; top-20 ${number(concentration.top20Pct)??'n/a'}%`;
  return makeEvidence(base,{status:holderRows.length?'verified':'partial',summary:holderRows.length?`Blockscout returned ${holderRows.length} sampled holders; AgentPlace calculated ${concentrationSummary}.`:'Blockscout returned no token-holder rows.',data:{token:{name:string(token.name),symbol:string(token.symbol),decimals:string(token.decimals),totalSupply:string(token.totalSupply),type:string(token.type)},concentration,topHolders},sourceUrl:`${root}/token/${encodeURIComponent(resolved.address)}`,limitations:['Concentration is a deterministic AgentPlace calculation from Blockscout holder balances and reported total supply.','The first 100 holder rows are a bounded sample; LP, treasury, burn, bridge, exchange and contract addresses are not automatically excluded.','Explorer data is raw onchain evidence, not identity attribution.']});
}


function deriveAccumulation(base:ReturnType<typeof evidenceBase>, prior:readonly IntelligenceEvidence[]):IntelligenceEvidence {
  const source=prior.find((item)=>item.subjectQuery===base.subjectQuery &&
    item.network===base.network && item.address?.toLowerCase()===base.address?.toLowerCase() &&
    item.provider==='nansen' && item.capabilityId==='smartmoney.flow.read' && item.status==='verified' &&
    object(item.data.requestParameters).timeframe==='1d');
  if(!source) return makeEvidence(base,{status:'unavailable',summary:'Accumulation analysis requires a verified Nansen flow snapshot for the same token and an explicitly recorded observation window.',derivationVersion:'agentplace-smartmoney-flow-v2',limitations:['A different cohort, token, or unbounded observation window cannot establish Smart Money accumulation.']});
  const metric=object(source.data.normalizedSmartMoneyFlow);
  const value=number(metric.valueUsd);
  if(metric.cohort!=='smart_money'||metric.metric!=='net_flow_usd'||value===undefined)
    return makeEvidence(base,{status:'partial',summary:'Nansen flow evidence was preserved, but no unambiguous smart-money-cohort USD net flow field was recognized. No direction inferred.',
      data:{sourceEvidenceId:source.id,snapshotFingerprint:source.data.snapshotFingerprint??null},
      derivationVersion:'agentplace-smartmoney-flow-v2',limitations:['Whale, exchange and fresh-wallet flows cannot be substituted for Smart Money cohort flows.']});
  const direction=value>0?'net-inflow':value<0?'net-outflow':'flat';
  return makeEvidence(base,{status:'verified',summary:`AgentPlace measured Nansen Smart Money cohort ${direction} of ${value} USD for the explicitly requested 1d window; this alone does not prove market-wide accumulation or distribution.`,
    data:{direction,cohort:'smart_money',valueUsd:value,window:'1d',metricPath:metric.path,sourceEvidenceId:source.id,sourceProvider:'nansen',snapshotFingerprint:source.data.snapshotFingerprint??null},
    ...(source.sourceUrl?{sourceUrl:source.sourceUrl}:{}),derivationVersion:'agentplace-smartmoney-flow-v2',
    limitations:['This is a provider-defined cohort net-flow signal, NOT market-wide accumulation, wallet identity or trading intent.','Zero net flow does not establish zero participation.']});
}

export async function persistIntelligenceEvidence(ownerUserId:string,evidence:IntelligenceEvidence):Promise<void> {
  await getDatabasePool().query(`INSERT INTO intelligence_evidence(id,owner_user_id,job_id,task_id,capability_id,implementation_id,provider,subject_kind,subject_query,network,address,status,summary,data,source_url,observed_at,fetched_at,freshness_seconds,provider_confidence,derivation_version,limitations)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16,$17,$18,$19,$20,$21::jsonb)
    ON CONFLICT(id) DO NOTHING`,[evidence.id,ownerUserId,evidence.jobId,evidence.taskId,evidence.capabilityId,evidence.implementationId,evidence.provider,evidence.subjectKind,evidence.subjectQuery,evidence.network??null,evidence.address??null,evidence.status,evidence.summary,JSON.stringify(evidence.data),evidence.sourceUrl??null,evidence.observedAt,evidence.fetchedAt,evidence.freshnessSeconds??null,evidence.providerConfidence??null,evidence.derivationVersion??null,JSON.stringify(evidence.limitations)]);
}

async function invokeIntelligenceCandidate(args:{
  ownerUserId:string;
  jobId:string;
  taskId:string;
  invocation:IntelligenceInvocation;
  subject:IntelligenceSubject;
  base:ReturnType<typeof evidenceBase>;
  resolved:ResolvedToken|null;
  prior:readonly IntelligenceEvidence[];
  readCache:Map<string,Promise<unknown>>;
}):Promise<IntelligenceEvidence> {
  const { invocation, subject, base, resolved }=args;
  if(invocation.provider==='dexscreener') return dexScreener(invocation,subject,base,resolved,args.readCache);
  if(invocation.provider==='coingecko') return coinGecko(invocation,subject,base,resolved);
  if(invocation.provider==='defillama') return defillama(invocation,subject,base,args.readCache);
  if(invocation.provider==='nansen') return nansen(invocation,subject,base,resolved,args.readCache);
  if(invocation.provider==='goplus') return goPlus(invocation,subject,base,resolved);
  if(invocation.provider==='bubblemaps') return bubblemaps(invocation,subject,base,resolved);
  if(invocation.provider==='birdeye') return birdeye(invocation,subject,base,resolved);
  if(invocation.provider==='blockscout') return blockscout(invocation,subject,base,resolved);
  if(invocation.provider==='etherscan') return etherscan(invocation,subject,base,resolved);
  if(invocation.provider==='alchemy') return alchemy(invocation,subject,base,resolved);
  if(invocation.provider==='thegraph') return theGraph(invocation,subject,base);
  if(invocation.provider==='telegraph') {
    const telegraphSubject:IntelligenceSubject=resolved
      ? {...subject,...(!subject.address?.trim()?{address:resolved.address}:{}),...(!subject.network?.trim()?{network:resolved.network}:{})}
      : subject;
    return normalizeTelegraphMappedInvocation({
      ownerUserId:args.ownerUserId,
      jobId:args.jobId,
      taskId:args.taskId,
      capabilityId:invocation.capabilityId,
      implementationId:invocation.implementationId,
      subject:telegraphSubject,
    });
  }
  if(invocation.provider==='agentplace' && invocation.capabilityId==='smartmoney.accumulation.detect') return deriveAccumulation(base,args.prior);
  return makeEvidence(base,{status:'unavailable',summary:`No structured intelligence invocation adapter is registered for ${invocation.provider}.`});
}

export async function collectRoutedIntelligenceWithFallback(args:{ownerUserId:string;jobId:string;taskId:string;subjects:readonly IntelligenceSubject[];routes:readonly IntelligenceRouteInvocation[]}):Promise<IntelligenceEvidence[]> {
  const ledger=new ProviderRequestLedger();
  return withProviderRequestLedger(ledger,async()=>{
  const plan=buildResearchExecutionPlan(args.subjects,args.routes);
  const subjects=plan.subjects;
  const out:IntelligenceEvidence[]=[];
  const resolution=new Map<string,ResolvedToken|null>();
  const readCache=new Map<string,Promise<unknown>>(); // one collection only; no cross-Job market staleness
  for(const subject of subjects) if(subject.kind==='token'||subject.kind==='stablecoin') {
    const identityMark=ledger.checkpoint();
    const assetIdentity=canonicalAssetEvidence(subject.query,subject.network,subject.address);
    const resolved=await resolveToken(subject).catch(()=>null);
    resolution.set(`${subject.kind}:${subject.query}:${subject.network??''}:${subject.address??''}`,resolved);
    if(resolved||assetIdentity.recognized){
      const pin=resolved?pinnedTokenFor(subject.query,resolved.network):undefined;
      const reference=assetIdentity.status==='registry_resolved';
      const evidence=makeEvidence(evidenceBase({jobId:args.jobId,taskId:args.taskId,
        invocation:{capabilityId:'token.identity.resolve',implementationId:'agentplace-token-identity-v1',provider:'agentplace'},subject,resolved}),{
        status:!resolved?'unavailable':reference?'verified':pin?.address===resolved.address?'verified':'partial',
        summary:resolved?`Asset identity: ${subject.query} on ${resolved.network} is scoped to token ${resolved.address}.`:`Reference asset identity blocked: ${assetIdentity.reason}. No token-specific provider request was sent.`,
        data:{network:resolved?.network??null,address:resolved?.address??null,resolutionMethod:reference?'canonical-registry':assetIdentity.recognized?'canonical-registry-blocked':pin?.address===resolved?.address?'pinned-reference':'explicit-address-or-unambiguous-search',...(assetIdentity.recognized?{assetIdentity}:{}),requestTelemetry:ledger.since(identityMark)},
        ...(resolved?.sourceUrl?{sourceUrl:resolved.sourceUrl}:{}),
        limitations:reference?['Registry identity only; metadata verification not performed. Provider measurements require their own scope and provenance.']:resolved&&pin?.address===resolved.address?['This reference identifies the original token; market and wallet facts still require fresh provider data.']:['Identity is not independently authenticated by AgentPlace.']
      });
      await persistIntelligenceEvidence(args.ownerUserId,evidence);
      out.push(evidence);
    }
  }
  for(const step of plan.steps) {
      const capability=step.capabilityId;
      const candidates=step.candidates;
      const rawSubject=step.subject;
      const subject=bindWalletSubjectFromPriorEvidence(rawSubject,out);
      const resolved=resolution.get(`${subject.kind}:${subject.query}:${subject.network??''}:${subject.address??''}`)??null;
      const assetIdentity=(subject.kind==='token'||subject.kind==='stablecoin')?canonicalAssetEvidence(subject.query,subject.network,subject.address):null;
      const assetBlocker=assetIdentity?.recognized&&assetIdentity.status!=='registry_resolved';
      const conflict=(subject.kind==='token'||subject.kind==='stablecoin')
        ? pinnedTokenConflict(subject.query,normalizedNetwork(subject.network),subject.address)
        : null;
      if(conflict||assetBlocker){
        // Do not attempt fallback providers with a conflicting mint: several
        // adapters otherwise use the user/LLM-supplied address as a fallback.
        const invocation=candidates[0];
        if(invocation){
          const evidence=makeEvidence(evidenceBase({jobId:args.jobId,taskId:args.taskId,invocation,subject}),{
            status:'unavailable',summary:conflict??`Canonical asset identity blocked: ${assetIdentity?.reason}.`,data:{identityResolution:{reason:assetBlocker?'canonical_asset_identity_blocked':'pinned_token_conflict',providerDispatch:'blocked'},...(assetIdentity?.recognized?{assetIdentity}:{}),requestTelemetry:{outboundAttempts:0,cacheReuses:0}},limitations:['Identity mismatch or ambiguity: provider request intentionally not sent.']
          });
          await persistIntelligenceEvidence(args.ownerUserId,evidence);
          out.push(evidence);
        }
        continue;
      }
      for(const invocation of candidates) {
        const base=evidenceBase({jobId:args.jobId,taskId:args.taskId,invocation,subject,resolved});
        if((subject.kind==='token'||subject.kind==='stablecoin') && !resolved &&
           (capability.startsWith('token.')||capability.startsWith('smartmoney.')||capability.startsWith('stablecoin.'))){
          const evidence=makeEvidence(base,{status:'unavailable',summary:`The ${subject.query} token identity is unresolved or ambiguous on ${normalizedNetwork(subject.network)||'the requested network'}. No token-specific provider request was sent.`,data:{identityResolution:{reason:'unresolved_token_identity',providerDispatch:'blocked'}},limitations:['Provide the exact token mint/contract address and network to resolve this identity.']});
          await persistIntelligenceEvidence(args.ownerUserId,evidence);out.push(evidence);
          break;
        }
        const deploymentIdentity=subject.kind==='protocol'?protocolDeploymentEvidence(subject.query,subject.network,subject.address):null;
        const deploymentBlocker=deploymentIdentity?protocolDeploymentDispatchBlocker(deploymentIdentity,capability,normalizedNetwork(subject.network)):null;
        if(deploymentBlocker){
          const evidence=makeEvidence(base,{status:'unavailable',summary:`Protocol deployment guard: ${deploymentBlocker}. No provider request was sent.`,data:{deploymentIdentity,deploymentBlocker,requestTelemetry:{outboundAttempts:0,cacheReuses:0}},limitations:['No alternate deployment or aggregate was substituted.']});
          await persistIntelligenceEvidence(args.ownerUserId,evidence);out.push(evidence);break;
        }
        const mark=ledger.checkpoint();
        let evidence:IntelligenceEvidence;
        try {
          evidence=await invokeIntelligenceCandidate({ownerUserId:args.ownerUserId,jobId:args.jobId,taskId:args.taskId,invocation,subject,base,resolved,prior:out,readCache});
        } catch(error) {
          evidence=makeEvidence(base,{status:'error',summary:`${invocation.provider} intelligence request failed.`,
            data:{failure:classifyProviderFailure(error)},
            limitations:['Provider failure was preserved without recording provider response text or secret-bearing error messages.']});
        }
        if(assetIdentity?.status==='registry_resolved'){
          const observationScope=canonicalAssetProviderScope(invocation.provider,capability);
          const aggregate=invocation.provider==='coingecko'||invocation.provider==='defillama';
          evidence={...evidence,status:aggregate&&evidence.status==='verified'?'partial':evidence.status,data:{...evidence.data,assetIdentity,assetObservationScope:observationScope},limitations:[...evidence.limitations,'Canonical contract identity does not establish provider measurement validity. '+(aggregate?'Provider aggregate or pool candidate is not an exact contract financial measurement.':'Provider request binding is not independent onchain verification.')]};
        }
        if(deploymentIdentity){
          evidence={...evidence,data:{...evidence.data,deploymentIdentity},limitations:[...evidence.limitations,'Deployment identity is registry context only; aggregate provider metrics do not establish deployment-level observations or onchain verification.']};
        }
        // Persist actual outbound attempts separately from inference and evidence status.
        // Each route gets only its own interval, so shared reads appear as cache reuses.
        // External Telegraph SDK calls are outside this fetchJson instrumented path;
        // do not misrepresent them as zero outbound requests.
        if(invocation.provider!=='telegraph')
          evidence={...evidence,data:{...evidence.data,requestTelemetry:ledger.since(mark)}};
        await persistIntelligenceEvidence(args.ownerUserId,evidence);
        out.push(evidence);
        if(evidence.status==='verified'||evidence.status==='partial') break;
      }
  }
  return out;
  });
}

export async function collectRoutedIntelligence(args:{ownerUserId:string;jobId:string;taskId:string;subjects:readonly IntelligenceSubject[];invocations:readonly IntelligenceInvocation[]}):Promise<IntelligenceEvidence[]> {
  return collectRoutedIntelligenceWithFallback({
    ownerUserId:args.ownerUserId,
    jobId:args.jobId,
    taskId:args.taskId,
    subjects:args.subjects,
    routes:args.invocations.map((invocation)=>({capabilityId:invocation.capabilityId,candidates:[invocation]})),
  });
}

export async function listJobIntelligenceEvidence(ownerUserId:string,jobId:string):Promise<IntelligenceEvidence[]> {
  const r=await getDatabasePool().query<any>(`SELECT id,job_id,task_id,capability_id,implementation_id,provider,subject_kind,subject_query,network,address,status,summary,data,source_url,observed_at,fetched_at,freshness_seconds,provider_confidence,derivation_version,limitations FROM intelligence_evidence WHERE owner_user_id=$1 AND job_id=$2 ORDER BY fetched_at,id`,[ownerUserId,jobId]);
  return r.rows.map((row:any)=>({id:row.id,jobId:row.job_id,taskId:row.task_id,capabilityId:row.capability_id,implementationId:row.implementation_id,provider:row.provider,subjectKind:row.subject_kind,subjectQuery:row.subject_query,...(row.network?{network:row.network}:{}),...(row.address?{address:row.address}:{}),status:row.status,summary:row.summary,data:object(row.data),...(row.source_url?{sourceUrl:row.source_url}:{}),observedAt:new Date(row.observed_at).toISOString(),fetchedAt:new Date(row.fetched_at).toISOString(),...(row.freshness_seconds===null?{}:{freshnessSeconds:row.freshness_seconds}),...(row.provider_confidence===null?{}:{providerConfidence:Number(row.provider_confidence)}),...(row.derivation_version?{derivationVersion:row.derivation_version}:{}),limitations:array(row.limitations).filter((v):v is string=>typeof v==='string')}));
}

// The packet retains persisted evidence identifiers and exact provenance; raw evidence stays durable.
export type { EvidencePacketDiagnostics } from './evidencePacket.js';
export const intelligenceEvidencePromptPacket = buildIntelligenceEvidencePacket;
export function intelligenceEvidencePrompt(evidence:readonly IntelligenceEvidence[]):string {
  return intelligenceEvidencePromptPacket(evidence).prompt;
}

export const moduleManifest={name:'intelligence',layer:'controlled-runtime',milestone:'5B.2.3',status:'router-ordered-intelligence-fallback-with-telegraph-evidence'} as const;

export type DeterministicMarketMetric = 'priceUsd' | 'liquidityUsd' | 'volume24hUsd' | 'marketCapUsd' | 'fdvUsd';

export interface DeterministicMarketMetricObservation {
  provider: 'dexscreener';
  metric: DeterministicMarketMetric;
  value: number;
  subjectQuery: string;
  network: string;
  address: string;
  observedAt: string;
  sourceUrl?: string;
}

export async function readDeterministicMarketMetric(args: {
  query: string;
  network?: string;
  address?: string;
  metric: DeterministicMarketMetric;
}): Promise<DeterministicMarketMetricObservation> {
  const subject: IntelligenceSubject = {
    kind: 'token',
    query: args.query.trim(),
    ...(args.network?.trim() ? { network: args.network.trim() } : {}),
    ...(args.address?.trim() ? { address: args.address.trim() } : {}),
  };
  if (!subject.query) throw new Error('CONDITION_SUBJECT_REQUIRED');
  // Existing persisted routine conditions are outside the R5-B research scope.
  // Do not silently change their symbol-to-contract binding.
  const resolved = await resolveToken(subject,false);
  if (!resolved) throw new Error('CONDITION_SUBJECT_UNRESOLVED');
  const url = `https://api.dexscreener.com/token-pairs/v1/${encodeURIComponent(dexscreenerNetwork(resolved.network))}/${encodeURIComponent(resolved.address)}`;
  const rows = array(await dexScreenerJson(url))
    .map(object)
    .filter((row) => [object(row.baseToken),object(row.quoteToken)].some(
      (token) => string(token.address)?.toLowerCase() === resolved.address.toLowerCase()
    ))
    .sort((a, b) => (number(object(b.liquidity).usd) ?? 0) - (number(object(a.liquidity).usd) ?? 0));
  const top = rows[0];
  if (!top) throw new Error('CONDITION_METRIC_UNAVAILABLE');
  const values: Record<DeterministicMarketMetric, number | undefined> = {
    priceUsd: number(top.priceUsd),
    liquidityUsd: number(object(top.liquidity).usd),
    volume24hUsd: number(object(top.volume).h24),
    marketCapUsd: number(top.marketCap),
    fdvUsd: number(top.fdv),
  };
  const value = values[args.metric];
  if (value === undefined) throw new Error('CONDITION_METRIC_UNAVAILABLE');
  return {
    provider: 'dexscreener',
    metric: args.metric,
    value,
    subjectQuery: subject.query,
    network: resolved.network,
    address: resolved.address,
    observedAt: new Date().toISOString(),
    ...(string(top.url) ?? resolved.sourceUrl ? { sourceUrl: string(top.url) ?? resolved.sourceUrl } : {}),
  };
}
