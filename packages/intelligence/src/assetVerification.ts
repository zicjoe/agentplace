import { createHash } from 'node:crypto';
import { assetRegistry,ASSET_IDENTITY_POLICY,ASSET_REGISTRY_HASH,ASSET_REGISTRY_VERSION } from './assetIdentity.ts';
import { quantity,blockHash,code,object,DEPLOYMENT_VERIFICATION_MAX_AGE_MS,type DeploymentRpc,type DeploymentReadMethod } from './deploymentVerification.ts';

// Strict ABI dynamic UTF-8 string decoding, bounded length, zero padding.
export function decodeTokenMetadataString(v:unknown):string|null{
  if(typeof v!=='string'||v.length>578||!/^0x(?:[0-9a-f]{64})+$/i.test(v)||v.length<194)return null;
  const hex=v.slice(2);if(BigInt('0x'+hex.slice(0,64))!==32n)return null;
  const length=BigInt('0x'+hex.slice(64,128));if(length<1n||length>192n)return null;
  const count=Number(length)*2;const padded=Math.ceil(Number(length)/32)*64;
  if(hex.length!==128+padded||!/^0*$/.test(hex.slice(128+count)))return null;
  try{const result=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.from(hex.slice(128,128+count),'hex'));return result.trim()&& !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(result)?result:null;}catch{return null;}
}
export async function verifyCanonicalAsset(assetId:string,rpc:DeploymentRpc,now=()=>Date.now()){
  const asset=assetRegistry().find(r=>r.assetId===assetId);
  let calls=0;let block:{number:string;hash:string;timestamp:string}|null=null;let codeSha256:string|null=null;
  const metadata:{name:string|null;symbol:string|null;decimals:number|null}={name:null,symbol:null,decimals:null};const checks:string[]=[];
  const result=(status:'onchain_confirmed'|'registry_resolved'|'conflicting'|'unsupported'|'stale',reason:string)=>({policyVersion:ASSET_IDENTITY_POLICY,registryVersion:ASSET_REGISTRY_VERSION,registryHash:ASSET_REGISTRY_HASH,assetId,chainId:asset?.chainId??null,status,reason,block,codeSha256,metadata:{...metadata},expectedDecimals:asset?.expectedDecimals??null,checks:[...checks],rpcCalls:calls,observedAt:new Date(now()).toISOString(),authority:'read_only',issuerAuthentication:'documentation_separate_from_metadata',independentCorroboration:'not_established'});
  if(!asset)return result('unsupported','unknown_registry_asset');
  const read=async(method:DeploymentReadMethod,params:unknown[])=>{calls++;return rpc(method,params);};
  try{
    const chain=await read('eth_chainId',[]);if(!quantity(chain)||BigInt(chain)!==BigInt(asset.chainId))return result('conflicting','rpc_chain_mismatch');checks.push('chain_id');
    const b=object(await read('eth_getBlockByNumber',['latest',false]));if(!quantity(b.number)||!quantity(b.timestamp)||!blockHash(b.hash))return result('registry_resolved','block_metadata_unavailable');
    const time=Number(BigInt(b.timestamp))*1000;if(!Number.isSafeInteger(time)||time>now()+5000||now()-time>DEPLOYMENT_VERIFICATION_MAX_AGE_MS)return result('stale','block_timestamp_outside_policy');
    block={number:b.number,hash:b.hash,timestamp:new Date(time).toISOString()};const tag=b.number;
    const bytes=await read('eth_getCode',[asset.address,tag]);if(!code(bytes))return result('conflicting','missing_or_invalid_contract_code');codeSha256=createHash('sha256').update(Buffer.from(bytes.slice(2),'hex')).digest('hex');checks.push('contract_code');
    const call=(data:string)=>read('eth_call',[{to:asset.address,data},tag]);
    metadata.name=decodeTokenMetadataString(await call('0x06fdde03'));
    metadata.symbol=decodeTokenMetadataString(await call('0x95d89b41'));
    const decimals=await call('0x313ce567');if(typeof decimals==='string'&&/^0x[0-9a-f]{64}$/i.test(decimals)&&BigInt(decimals)<=255n)metadata.decimals=Number(BigInt(decimals));
    if(metadata.decimals!==null&&metadata.decimals!==asset.expectedDecimals)return result('conflicting','decimals_mismatch');
    if(metadata.name===null||metadata.symbol===null||metadata.decimals===null)return result('registry_resolved','metadata_unavailable_or_malformed');
    // Legacy bridged contracts may still expose USDC rather than the display alias.
    const acceptableSymbols=asset.representation==='issuer_native'?['USDC']:[asset.symbol,'USDC'];
    if(!acceptableSymbols.some(s=>s.toLowerCase()===metadata.symbol!.toLowerCase()))return result('conflicting','unexpected_observed_symbol');checks.push('metadata_decimals_and_symbol');
    const again=object(await read('eth_getBlockByNumber',[tag,false]));if(again.hash!==block.hash||again.number!==tag||again.timestamp!==b.timestamp)return result('conflicting','block_changed_during_verification');checks.push('block_consistency');
    if(now()-time>DEPLOYMENT_VERIFICATION_MAX_AGE_MS)return result('stale','block_expired_during_verification');
    return result('onchain_confirmed','chain_code_and_metadata_confirmed');
  }catch{return result('registry_resolved','rpc_or_metadata_unavailable');}
}
