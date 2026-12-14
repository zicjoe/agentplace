import { createHash } from 'node:crypto';
import { deploymentRegistry, PROTOCOL_IDENTITY_POLICY, PROTOCOL_REGISTRY_HASH, PROTOCOL_REGISTRY_VERSION } from './protocolIdentity.ts';

export type DeploymentReadMethod='eth_chainId'|'eth_getBlockByNumber'|'eth_getCode'|'eth_call';
export type DeploymentRpc=(method:DeploymentReadMethod,params:unknown[])=>Promise<unknown>;
export const quantity=(v:unknown):v is string=>typeof v==='string'&&/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(v)&&v.length<=66;
export const blockHash=(v:unknown):v is string=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
export const code=(v:unknown):v is string=>typeof v==='string'&&v.length<=512_002&&/^0x(?:[0-9a-f]{2})+$/i.test(v)&&!/^0x(?:00)+$/i.test(v);
const abiAddress=(v:unknown)=>typeof v==='string'&&/^0x0{24}[0-9a-f]{40}$/i.test(v)?`0x${v.slice(-40)}`.toLowerCase():null;
export const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const same=(a:string|null,b:string)=>a===b.toLowerCase();
export const DEPLOYMENT_VERIFICATION_MAX_AGE_MS=120_000;
export async function verifyProtocolDeployment(id:string,rpc:DeploymentRpc,now=()=>Date.now()){
  // Only registry IDs can drive these read-only calls. No arbitrary address or
  // calldata accepted. Caller supplies a configured, chain-specific transport.
  const r=deploymentRegistry().find(row=>row.id===id);
  const checks:string[]=[]; const codeObservations:{address:string;sha256:string}[]=[]; let relationship:{target:string;expected:string;observed:string|null;selector:string}|null=null; let calls=0; let block:{number:string;hash:string;timestamp:string}|null=null;
  const observed=()=>new Date(now()).toISOString();
  const result=(status:'onchain_confirmed'|'conflicting'|'registry_resolved'|'unsupported'|'stale',reason:string)=>({policyVersion:PROTOCOL_IDENTITY_POLICY,registryVersion:PROTOCOL_REGISTRY_VERSION,registryHash:PROTOCOL_REGISTRY_HASH,deploymentId:id,status,reason,chainId:r?.chainId??null,block,codeObservations:[...codeObservations],relationship,checks:[...checks],rpcCalls:calls,observedAt:observed(),authority:'read_only',sourceRevisionStatus:r?.sources.every(s=>s.revision&&s.rawSha256)?'pinned':'not_established',independentCorroboration:'not_established'});
  if(!r)return result('unsupported','unknown_registry_deployment');
  const read=async(method:DeploymentReadMethod,params:unknown[])=>{calls++;return rpc(method,params);};
  try{
    const chain=await read('eth_chainId',[]);
    if(!quantity(chain)||BigInt(chain)!==BigInt(r.chainId))return result('conflicting','rpc_chain_mismatch');
    checks.push('chain_id');
    const b=object(await read('eth_getBlockByNumber',['latest',false]));
    if(!quantity(b.number)||!quantity(b.timestamp)||!blockHash(b.hash))return result('registry_resolved','block_metadata_unavailable');
    const timestamp=Number(BigInt(b.timestamp))*1000;
    if(!Number.isSafeInteger(timestamp)||timestamp>now()+5000||now()-timestamp>DEPLOYMENT_VERIFICATION_MAX_AGE_MS)return result('stale','block_timestamp_outside_policy');
    block={number:b.number,hash:b.hash,timestamp:new Date(timestamp).toISOString()};
    const tag=b.number;
    const addresses='pool' in r.contracts?[r.contracts.addressesProvider,r.contracts.pool]:[r.contracts.comet,r.contracts.expectedBaseToken];
    for(const a of addresses){const bytecode=await read('eth_getCode',[a,tag]);if(!code(bytecode))return result('conflicting','missing_or_invalid_contract_code');codeObservations.push({address:a,sha256:createHash('sha256').update(Buffer.from(bytecode.slice(2),'hex')).digest('hex')});}
    checks.push('contract_code');
    // getPool() and baseToken() are the only permitted selectors.
    const expected='pool' in r.contracts?r.contracts.pool:r.contracts.expectedBaseToken;
    const target='pool' in r.contracts?r.contracts.addressesProvider:r.contracts.comet;
    const data='pool' in r.contracts?'0x026b1d5f':'0xc55dae63';
    const actual=abiAddress(await read('eth_call',[{to:target,data},tag]));
    relationship={target,expected,observed:actual,selector:data};
    if(!same(actual,expected))return result('conflicting','contract_relationship_mismatch');
    checks.push('contract_relationship');
    // Confirm the block still refers to the same hash after all calls. This is
    // not consensus finality or proof that the RPC provider is honest.
    const again=object(await read('eth_getBlockByNumber',[tag,false]));
    if(again.hash!==block.hash||again.number!==tag||again.timestamp!==b.timestamp)return result('conflicting','block_changed_during_verification');
    checks.push('block_consistency');
    if(now()-timestamp>DEPLOYMENT_VERIFICATION_MAX_AGE_MS)return result('stale','block_expired_during_verification');
    return result('onchain_confirmed','chain_code_and_expected_relationship_confirmed');
  }catch{return result('registry_resolved','rpc_unavailable_or_invalid_response');}
}
// Match existing execution/verification environment names. Do not expose URLs
// or raw errors, and do not fall back to an unrelated network or public RPC.
export function configuredDeploymentRpc(chainId:number,environment:Record<string,string|undefined>=process.env):DeploymentRpc|null{
  const named=chainId===42161?'ARBITRUM_MAINNET_RPC_URL':chainId===8453?'BASE_MAINNET_RPC_URL':null;
  if(!named)return null;
  const value=[environment[`AGENTPLACE_EVM_RPC_${chainId}`],environment[`AGENTPLACE_EVM_RPC_${chainId}_SECONDARY`],environment[named]].find(v=>v?.trim())?.trim();
  if(!value)return null;
  let url:URL;try{url=new URL(value);}catch{return null;}
  if(!['https:','http:'].includes(url.protocol))return null;
  return async(method,params)=>{
    if(!['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call'].includes(method))throw new Error('RPC_METHOD_NOT_ALLOWED');
    const response=await fetch(url,{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw new Error('RPC_HTTP_FAILURE');
    if(Number(response.headers.get('content-length'))>1_000_000)throw new Error('RPC_RESPONSE_TOO_LARGE');
    const reader=response.body?.getReader();if(!reader)throw new Error('RPC_RESPONSE_EMPTY');
    const chunks:Uint8Array[]=[];let size=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1_000_000)throw new Error('RPC_RESPONSE_TOO_LARGE');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
    const body=object(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    if(body.error||body.id!==1||body.jsonrpc!=='2.0'||!('result' in body))throw new Error('RPC_INVALID_RESPONSE');
    return body.result;
  };
}
