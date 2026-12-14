import { createHash } from 'node:crypto';

export const PROTOCOL_IDENTITY_POLICY = 'm17-r5a-v1';
export const PROTOCOL_REGISTRY_VERSION = '2026-12-14.2';
export type DeploymentNetwork = 'arbitrum' | 'base';
export type Deployment = {
  id: string; familyId: 'aave' | 'compound'; versionId: 'aave-v3' | 'compound-v3';
  network: DeploymentNetwork; chainId: number; kind: 'lending_pool' | 'comet';
  marketKey: string; contracts: { pool: string; addressesProvider: string } | { comet: string; expectedBaseToken: string };
  sources: readonly { repository: string; path: string; revision: string | null; rawSha256: string | null }[];
};
const address = (v:unknown): v is string => typeof v==='string' && /^0x[0-9a-f]{40}$/i.test(v) && !/^0x0{40}$/i.test(v);
const normalize=(s:string)=>s.trim().toLowerCase().replace(/[-_\s]+/g,' ');
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const chainIds={arbitrum:42161,base:8453} as const;
const source=(repository:string,path:string)=>({repository,path,revision:null,rawSha256:null});
const aave=(network:DeploymentNetwork,pool:string,addressesProvider:string):Deployment=>({
  id:`aave-v3:${chainIds[network]}:core`,familyId:'aave',versionId:'aave-v3',network,chainId:chainIds[network],kind:'lending_pool',marketKey:'core',contracts:{pool,addressesProvider},
  sources:[source('aave-dao/aave-address-book',`src/AaveV3${network==='arbitrum'?'Arbitrum':'Base'}.sol`)],
});
const comet=(network:DeploymentNetwork,marketKey:string,proxy:string,expectedBaseToken:string):Deployment=>({
  id:`compound-v3:${chainIds[network]}:${marketKey}`,familyId:'compound',versionId:'compound-v3',network,chainId:chainIds[network],kind:'comet',marketKey,contracts:{comet:proxy,expectedBaseToken},
  sources:['roots.json','configuration.json'].map(file=>source('compound-finance/comet',`deployments/${network}/${marketKey}/${file}`)),
});
// Pins from the operator's 2026-12-14 source-review output (six candidates,
// no contract changes). Raw upstream bytes were not independently fetched here.
// These records do not authorize transaction destinations.
const reviewedPins:Readonly<Record<string,{revision:string;rawSha256:string}>>={
  'src/AaveV3Arbitrum.sol':{revision:'c0c9dadeae4927e08035b1cce8f4342bf1ecc519',rawSha256:'ee87adbdcb1b0933349edd30aff2ab5911c99c66871013fff3340b6c42cf0b29'},
  'src/AaveV3Base.sol':{revision:'c0c9dadeae4927e08035b1cce8f4342bf1ecc519',rawSha256:'1df849a42dbf03e1106d21f6967685cd8031bff9cf91e6d1dace0b92b4842f7a'},
  'deployments/arbitrum/usdc/roots.json':{revision:'f766f51583c23acc33b2a7824654ef2029a96804',rawSha256:'4e2ab5d14c7b649ed12cbb5d816dbf76737cbc7efaa882a072a14f0904259656'},
  'deployments/arbitrum/usdc/configuration.json':{revision:'f766f51583c23acc33b2a7824654ef2029a96804',rawSha256:'fe21cf2ff436774de4deb8e5af4460b816e8e580b323a75780e14051aba073d3'},
  'deployments/arbitrum/usdc.e/roots.json':{revision:'f766f51583c23acc33b2a7824654ef2029a96804',rawSha256:'0fa8a90f1a79b12a88ef8aae440c28419cd2f8d82eb295cc81b5711ef3693ad9'},
  'deployments/arbitrum/usdc.e/configuration.json':{revision:'f766f51583c23acc33b2a7824654ef2029a96804',rawSha256:'a8879fd2e2d54c6512766901611b03aa166864f1c216a48bd8384df22d305802'},
  'deployments/base/usdc/roots.json':{revision:'f766f51583c23acc33b2a7824654ef2029a96804',rawSha256:'82dc618227b7f05016612be9fc3ce7227cfd8745ee9cb4e495b7f8672860acdd'},
  'deployments/base/usdc/configuration.json':{revision:'f766f51583c23acc33b2a7824654ef2029a96804',rawSha256:'a01c43dd2942e7c6ee67bebaf6abfe446c17981ff0296e6a79a4dec4adbff129'},
  'deployments/base/usdbc/roots.json':{revision:'f766f51583c23acc33b2a7824654ef2029a96804',rawSha256:'889667fab248fa07a5e44c2d9b21d3cb65085f8e976627471169469e89215570'},
  'deployments/base/usdbc/configuration.json':{revision:'f766f51583c23acc33b2a7824654ef2029a96804',rawSha256:'937ab2a71a5d6870a6710ec9b8d39550d92d3af2ae268590741a0af33700c773'},
};
const seed:readonly Deployment[]=([
  aave('arbitrum','0x794a61358D6845594F94dc1DB02A252b5b4814aD','0xa97684ead0e402dC232d5A977953DF7ECBaB3CDb'),
  aave('base','0xA238Dd80C259a72e81d7e4664a9801593F98d1c5','0xe20fCBdBfFC4Dd138cE8b2E6FBb6CB49777ad64D'),
  comet('arbitrum','usdc','0x9c4ec768c28520B50860ea7a15bd7213a9fF58bf','0xaf88d065e77c8cC2239327C5EDb3A432268e5831'),
  comet('arbitrum','usdc.e','0xA5EDBDD9646f8dFF606d7448e414884C7d905dCA','0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8'),
  comet('base','usdc','0xb125E6687d4313864e53df431d5425969c15Eb2F','0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'),
  comet('base','usdbc','0x9c4ec768c28520B50860ea7a15bd7213a9fF58bf','0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA'),
]).map(row=>({...row,sources:row.sources.map(source=>{
  const pin=reviewedPins[source.path];
  if(!pin)throw new Error('REVIEWED_DEPLOYMENT_PIN_MISSING');
  return {...source,...pin};
})}));
export function deploymentRegistry():Deployment[]{return structuredClone(seed) as Deployment[];}
export const PROTOCOL_REGISTRY_HASH=hash(seed);
export function deploymentNetwork(value:string|undefined):DeploymentNetwork|null{
  const key=normalize(value??'');
  if(['arbitrum','arbitrum one','arbitrum mainnet','arb','arb one','42161','chain id 42161','eip155:42161'].includes(key))return 'arbitrum';
  if(['base','base mainnet','8453','chain id 8453','eip155:8453'].includes(key))return 'base';
  return null;
}
export function validateDeploymentRegistry(rows:readonly Deployment[]):boolean{
  const ids=new Set<string>(),roots=new Set<string>(),baseAssets=new Set<string>();
  for(const r of rows){
    if(!r||!Object.hasOwn(chainIds,r.network)||r.chainId!==chainIds[r.network]||r.id!==`${r.versionId}:${r.chainId}:${r.marketKey}`||ids.has(r.id)||!r.contracts)return false;
    const a=r.familyId==='aave';
    if(a){
      if(r.kind!=='lending_pool'||r.versionId!=='aave-v3'||!('pool' in r.contracts)||!address(r.contracts.pool)||!address(r.contracts.addressesProvider)||r.marketKey!=='core'||Object.keys(r.contracts).length!==2||r.contracts.pool.toLowerCase()===r.contracts.addressesProvider.toLowerCase())return false;
    }else{
      if(r.familyId!=='compound'||r.kind!=='comet'||r.versionId!=='compound-v3'||!('comet' in r.contracts)||!address(r.contracts.comet)||!address(r.contracts.expectedBaseToken)||Object.keys(r.contracts).length!==2||!['usdc',r.network==='arbitrum'?'usdc.e':'usdbc'].includes(r.marketKey))return false;
      const baseKey=`${r.chainId}:${r.contracts.expectedBaseToken.toLowerCase()}`;
      if(baseAssets.has(baseKey)||r.contracts.comet.toLowerCase()===r.contracts.expectedBaseToken.toLowerCase())return false;
      baseAssets.add(baseKey);
    }
    const root='pool' in r.contracts?r.contracts.pool:r.contracts.comet;
    const key=`${r.chainId}:${root.toLowerCase()}`;
    if(roots.has(key))return false;
    const expected=a?[source('aave-dao/aave-address-book',`src/AaveV3${r.network==='arbitrum'?'Arbitrum':'Base'}.sol`)]:['roots.json','configuration.json'].map(file=>source('compound-finance/comet',`deployments/${r.network}/${r.marketKey}/${file}`));
    if(!Array.isArray(r.sources)||r.sources.length!==expected.length||r.sources.some((s,i)=>!s||s.repository!==expected[i]?.repository||s.path!==expected[i]?.path||(s.revision!==null&&!/^[0-9a-f]{40}$/.test(s.revision))||(s.rawSha256!==null&&!/^[0-9a-f]{64}$/.test(s.rawSha256))||((s.revision===null)!==(s.rawSha256===null)))||new Set(r.sources.map(s=>s.revision)).size!==1)return false;
    ids.add(r.id);roots.add(key);
  }
  return true;
}
export type DeploymentResolutionStatus='registry_resolved'|'ambiguous'|'unresolved'|'unsupported'|'conflicting';
export function resolveProtocolDeployment(query:string,network?:string,explicitAddress?:string,rows:readonly Deployment[]=seed){
  const q=normalize(query),n=deploymentNetwork(network);
  const family=q==='aave'||(/^compound(?: |$)/.test(q)&&!/^compound (?:iii|v3)(?: |$)/.test(q));
  const aaveMatch=q==='aave'||q==='aave v3';
  const compoundMatch=/^compound(?: (?:iii|v3))?(?: (?:usdc|native usdc|usdc\.e|usdbc))?$/.test(q);
  const versionId=aaveMatch?'aave-v3':compoundMatch?'compound-v3':null;
  const market=q.endsWith(' usdc.e')?'usdc.e':q.endsWith(' usdbc')?'usdbc':q.endsWith(' usdc')?'usdc':null;
  const validRegistry=validateDeploymentRegistry(rows);
  const candidates=validRegistry&&versionId&&(!network||n)?rows.filter(r=>r.versionId===versionId&&(!n||r.network===n)&&(!market||r.marketKey===market)):[];
  let status:DeploymentResolutionStatus='unresolved',reason='unknown_protocol_or_unsupported_qualifiers';
  let selected:Deployment|null=null;
  if(!validRegistry){status='conflicting';reason='registry_validation_failed';}
  else if(versionId&&network&&!n){status='unsupported';reason='network_outside_reviewed_registry';}
  else if(versionId&&(!n||family||(!aaveMatch&&!/^compound (?:iii|v3)(?: |$)/.test(q)))){status='ambiguous';reason=family||n?'explicit_version_required':'explicit_network_required';}
  else if(versionId&&candidates.length===0){status='unsupported';reason='deployment_outside_reviewed_registry';}
  else if(versionId&&((versionId==='compound-v3'&&!market)||candidates.length!==1)){status='ambiguous';reason='explicit_deployment_required';}
  else if(versionId&&candidates[0]){
    const r=candidates[0];
    const roots='pool' in r.contracts?[r.contracts.pool,r.contracts.addressesProvider]:[r.contracts.comet];
    if(explicitAddress?.trim()&&(!address(explicitAddress.trim())||!roots.some(a=>a.toLowerCase()===explicitAddress.trim().toLowerCase()))){status='conflicting';reason='explicit_contract_does_not_match_registry';}
    else{status='registry_resolved';reason='exact_reviewed_deployment';selected=r;}
  }
  return {policyVersion:PROTOCOL_IDENTITY_POLICY,registryVersion:PROTOCOL_REGISTRY_VERSION,registryHash:hash(rows),status,reason,familyId:aaveMatch?'aave':compoundMatch?'compound':null,versionId:family?null:versionId,network:n,chainRef:n?`eip155:${chainIds[n]}`:null,requestedScope:market||explicitAddress?.trim()?'deployment':family?'family':'protocol_version',
    selected:selected?structuredClone(selected):null,candidates:candidates.map(r=>({id:r.id,network:r.network,chainId:r.chainId,marketKey:r.marketKey})),
    coverage:'selected_reference_deployments_not_exhaustive',providerMapping:versionId&&!family?{defillama:versionId,scope:'protocol_version_aggregate_not_deployment'}:null,
    onchainVerification:'not_performed',sourceRevisionStatus:selected&&selected.sources.every(s=>s.revision&&s.rawSha256)?'pinned':'not_established'};
}
export function protocolDeploymentEvidence(query:string,network?:string,explicitAddress?:string){
  const r=resolveProtocolDeployment(query,network,explicitAddress);
  // Compact identity diagnostics in normal research packets. Full contract/source
  // records remain available from the shared registry, not from LLM instructions.
  return {policyVersion:r.policyVersion,registryVersion:r.registryVersion,registryHash:r.registryHash,status:r.status,reason:r.reason,familyId:r.familyId,versionId:r.versionId,network:r.network,chainRef:r.chainRef,requestedScope:r.requestedScope,
    deploymentId:r.selected?.id??null,candidates:r.candidates.map(c=>c.id),coverage:r.coverage,providerMapping:r.providerMapping,onchainVerification:r.onchainVerification,sourceRevisionStatus:r.sourceRevisionStatus};
}

/** Protect recognized deployment requests without disabling general aggregate
 * TVL for a version with several deployments. The registry is not exhaustive. */
export function protocolDeploymentDispatchBlocker(identity:ReturnType<typeof protocolDeploymentEvidence>,capabilityId:string,normalizedNetwork:string):string|null{
  if(identity.status==='conflicting')return 'deployment_identity_conflicting';
  if(identity.familyId&&identity.network===null&&['arbitrum','base'].includes(normalizedNetwork))return 'network_alias_not_exact';
  if(identity.familyId&&identity.requestedScope==='deployment'){
    if(identity.status!=='registry_resolved')return 'deployment_identity_unresolved';
    if(['protocol.tvl.read','protocol.metrics.read'].includes(capabilityId))return 'aggregate_metric_not_deployment_scoped';
  }
  return null;
}

// Importers accept only reviewed source files, extract exact expected fields and
// return a proposal; no runtime download or automatic registry promotion.
export function extractAaveDeployment(text:string){
  const sourceText=text.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\r\n]*/g,'');
  const one=(name:string,type:string)=>{
    const matches=[...sourceText.matchAll(new RegExp(`\\b${name}\\s*=\\s*${type}\\(\\s*(0x[0-9a-fA-F]{40})\\s*\\)\\s*;`,'g'))];
    if(matches.length!==1||!address(matches[0]?.[1]))throw new Error('AAVE_SOURCE_FIELD_INVALID');
    return matches[0][1];
  };
  return {pool:one('POOL','IPool'),addressesProvider:one('POOL_ADDRESSES_PROVIDER','IPoolAddressesProvider')};
}
export function extractCometDeployment(roots:string,config:string){
  const r=JSON.parse(roots),c=JSON.parse(config);
  if(!address(r?.comet)||!address(c?.baseTokenAddress))throw new Error('COMET_SOURCE_FIELD_INVALID');
  return {comet:r.comet as string,expectedBaseToken:c.baseTokenAddress as string};
}
