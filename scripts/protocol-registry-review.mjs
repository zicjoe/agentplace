import { createHash } from 'node:crypto';
import { deploymentRegistry, extractAaveDeployment, extractCometDeployment, PROTOCOL_REGISTRY_HASH, validateDeploymentRegistry } from '../packages/intelligence/src/protocolIdentity.ts';

// Explicit operator-only network operation. Pin the repository head before
// downloading each source. Never write changes into the live registry.
const repositories=['aave-dao/aave-address-book','compound-finance/comet'];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
async function bytes(url){
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{accept:'application/vnd.github+json','user-agent':'AgentPlace-registry-review'}});
  if(!response.ok)throw new Error(`HTTP_${response.status}`);
  if(Number(response.headers.get('content-length'))>2_000_000)throw new Error('SOURCE_TOO_LARGE');
  const reader=response.body?.getReader(); if(!reader)throw new Error('SOURCE_EMPTY');
  const chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2_000_000)throw new Error('SOURCE_TOO_LARGE');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  return Buffer.concat(chunks);
}
try{
  const revisions={};
  for(const repository of repositories){
    const data=JSON.parse((await bytes(`https://api.github.com/repos/${repository}/commits/main`)).toString('utf8'));
    if(typeof data.sha!=='string'||!/^[0-9a-f]{40}$/.test(data.sha))throw new Error('REVISION_UNAVAILABLE');
    revisions[repository]=data.sha;
  }
  const candidates=[],changes=[];
  for(const row of deploymentRegistry()){
    const artifacts=[];
    for(const source of row.sources){
      const revision=revisions[source.repository];
      const raw=await bytes(`https://raw.githubusercontent.com/${source.repository}/${revision}/${source.path}`);
      artifacts.push({source:{...source,revision,rawSha256:digest(raw)},text:raw.toString('utf8')});
    }
    const contracts=row.kind==='lending_pool'?extractAaveDeployment(artifacts[0].text):extractCometDeployment(artifacts[0].text,artifacts[1].text);
    for(const [key,value] of Object.entries(contracts))if(value.toLowerCase()!==row.contracts[key]?.toLowerCase())changes.push({deploymentId:row.id,field:key,before:row.contracts[key],proposed:value});
    candidates.push({...row,contracts,sources:artifacts.map(a=>a.source)});
  }
  if(!validateDeploymentRegistry(candidates))throw new Error('CANDIDATE_REGISTRY_CONFLICT');
  console.log(JSON.stringify({report:'agentplace-r5a-source-review',mode:'proposal_only',currentRegistryHash:PROTOCOL_REGISTRY_HASH,reviewRequired:true,changes,revisions,candidates},null,2));
}catch(error){console.log(JSON.stringify({report:'agentplace-r5a-source-review',status:'incomplete',reason:error instanceof Error&&/^HTTP_\d+$/.test(error.message)?error.message:'source_retrieval_or_validation_failed',reviewRequired:true}));process.exitCode=1;}
