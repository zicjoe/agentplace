import { assetRegistry,ASSET_REGISTRY_HASH } from '../packages/intelligence/src/assetIdentity.ts';
import { configuredDeploymentRpc } from '../packages/intelligence/src/deploymentVerification.ts';
import { verifyCanonicalAsset } from '../packages/intelligence/src/assetVerification.ts';
const requested=process.argv[2]??'all';
if(!['all','arbitrum','base'].includes(requested)){console.error('Use all, arbitrum or base.');process.exit(2);}
const results=[];
for(const row of assetRegistry().filter(r=>requested==='all'||r.network===requested)){
  const rpc=configuredDeploymentRpc(row.chainId);
  results.push(rpc?await verifyCanonicalAsset(row.assetId,rpc):{assetId:row.assetId,chainId:row.chainId,status:'registry_resolved',reason:'configured_rpc_unavailable',rpcCalls:0});
}
const passed=results.length>0&&results.every(r=>r.status==='onchain_confirmed');
console.log(JSON.stringify({report:'agentplace-r5b-asset-metadata-smoke',registryHash:ASSET_REGISTRY_HASH,passed,paidModelInvocations:0,results},null,2));
if(!passed)process.exitCode=1;
