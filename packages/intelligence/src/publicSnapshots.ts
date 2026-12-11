import { createHash } from 'node:crypto';

/** Only the fixed, public, credential-free datasets below may share a response.
 * The caller owns the cache for a single collection; nothing is global or durable.
 */
export const publicDatasetUrls={
  protocols:'https://api.llama.fi/protocols',
  yields:'https://yields.llama.fi/pools',
  stablecoins:'https://stablecoins.llama.fi/stablecoins?includePrices=true',
} as const;
export type PublicDataset=keyof typeof publicDatasetUrls;
export interface PublicSnapshot {payload:unknown;retrievedAt:string;fingerprint:string}
export async function readPublicSnapshot(cache:Map<string,Promise<unknown>>,dataset:PublicDataset,load:(url:string)=>Promise<unknown>,onReuse:()=>void):Promise<PublicSnapshot>{
  const url=publicDatasetUrls[dataset];
  const key=`defillama-public-snapshot:${url}`;
  const existing=cache.get(key);
  if(existing){onReuse();return existing as Promise<PublicSnapshot>;}
  const pending=(async()=>{
    const payload=await load(url);
    const valid=dataset==='protocols'?Array.isArray(payload):Array.isArray(asObject(payload)[dataset==='yields'?'data':'peggedAssets']);
    if(!valid)throw new Error('DEFILLAMA_DATASET_INVALID');
    return {payload,retrievedAt:new Date().toISOString(),fingerprint:createHash('sha256').update(url).update('\n').update(JSON.stringify(payload)).digest('hex')};
  })();
  cache.set(key,pending);
  try{return await pending;}catch(error){if(cache.get(key)===pending)cache.delete(key);throw error;}
}
const asObject=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const canonical=(value:string)=>value.trim().toLowerCase().replace(/[-_\s]+/g,' ');
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
// The bounded candidate list is diagnostic only: an ambiguous family never
// becomes an exact match, even if only one candidate has a chain TVL.
export const PROTOCOL_RESOLUTION_POLICY='m17-r4e.1-v1';
export function resolveScopedProtocolSnapshot(payload:unknown,query:string,network?:string){
  const rows=Array.isArray(payload)?payload.map(asObject):[];
  const key=canonical(query);
  const exact=key?rows.filter(row=>[row.slug,row.name].some(value=>typeof value==='string'&&canonical(value)===key)):[];
  const fuzzy=key?rows.filter(row=>[row.slug,row.name].some(value=>typeof value==='string'&&canonical(value).startsWith(`${key} `))):[];
  // Never choose one version of a protocol family merely because it was first.
  const matches=exact.length?exact:fuzzy;
  const chain=network?.trim().toLowerCase();
  const valueFor=(row:Record<string,unknown>)=>{
    const chainValues=Object.entries(asObject(row.chainTvls)).filter(([name])=>name.trim().toLowerCase()===chain);
    const value=chain?(chainValues.length===1?chainValues[0]![1]:undefined):row.tvl;
    return finite(value)?value:null;
  };
  const row=matches.length===1?matches[0]:undefined;
  const valid=!!row&&typeof row.slug==='string'&&!!row.slug&&typeof row.name==='string'&&!!row.name;
  const match=valid&&row?{row,slug:row.slug as string,name:row.name as string,match:exact.length===1?'exact' as const:'family_candidate' as const,network:chain??null,tvlUsd:valueFor(row),protocolTotalTvlUsd:finite(row.tvl)?row.tvl:null}:null;
  const reason=matches.length===0?'no_matching_protocol':matches.length>1?'ambiguous_protocol_version':!match?'invalid_protocol_identity':match.tvlUsd===null?'requested_scope_tvl_unavailable':match.match==='exact'?'exact_match':'family_candidate_only';
  const candidates=matches.map(candidate=>({
    // Omit oversized/malformed identifiers rather than truncate identity.
    slug:typeof candidate.slug==='string'&&candidate.slug.length<=120?candidate.slug:null,
    name:typeof candidate.name==='string'&&candidate.name.length<=120?candidate.name:null,
    requestedScopeTvlUsd:valueFor(candidate),
  })).sort((a,b)=>Number(b.requestedScopeTvlUsd!==null)-Number(a.requestedScopeTvlUsd!==null)||JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const sample=candidates.slice(0,5);
  const diagnostics={policyVersion:PROTOCOL_RESOLUTION_POLICY,reason,network:chain??null,matchBasis:exact.length?'exact':fuzzy.length?'family_prefix':'none',exactCount:exact.length,familyPrefixCount:fuzzy.length,candidateCount:matches.length,candidates:sample,omittedCandidateCount:candidates.length-sample.length};
  return {match,diagnostics};
}
export function scopedProtocolSnapshot(payload:unknown,query:string,network?:string){
  return resolveScopedProtocolSnapshot(payload,query,network).match;
}
