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
export function scopedProtocolSnapshot(payload:unknown,query:string,network?:string){
  const rows=Array.isArray(payload)?payload.map(asObject):[];
  const exact=rows.filter(row=>[row.slug,row.name].some(value=>typeof value==='string'&&canonical(value)===canonical(query)));
  const fuzzy=rows.filter(row=>typeof row.slug==='string'&&canonical(row.slug).startsWith(`${canonical(query)} `)||typeof row.name==='string'&&canonical(row.name).startsWith(`${canonical(query)} `));
  // Never choose one version of a protocol family merely because it was first.
  const matches=exact.length?exact:fuzzy;
  if(matches.length!==1)return null;
  const row=matches[0]!;
  if(typeof row.slug!=='string'||!row.slug||typeof row.name!=='string')return null;
  const chain=network?.trim().toLowerCase();
  const chainValues=Object.entries(asObject(row.chainTvls)).filter(([name])=>name.trim().toLowerCase()===chain);
  const value=chain?(chainValues.length===1?chainValues[0]![1]:undefined):row.tvl;
  return {row,slug:row.slug,name:row.name,match:exact.length===1?'exact' as const:'family_candidate' as const,network:chain??null,tvlUsd:finite(value)?value:null,protocolTotalTvlUsd:finite(row.tvl)?row.tvl:null};
}
