import { createHash } from 'node:crypto';
import { assetRegistry, ASSET_REGISTRY_HASH, ISSUER_SOURCE, ETHEREUM_USDC_REFERENCE } from '../packages/intelligence/src/assetIdentity.ts';
import { deploymentRegistry, extractCometDeployment } from '../packages/intelligence/src/protocolIdentity.ts';

// Proposal-only source capture. The raw HTML digest is a local observation,
// not an immutable upstream revision. No registry mutations or auto-trust.
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
async function capture(url,max=5_000_000){
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{accept:'text/html,application/json,text/plain','user-agent':'AgentPlace-registry-review'}});
  if(!response.ok)throw Error(`HTTP_${response.status}`);
  if(Number(response.headers.get('content-length'))>max)throw Error('SOURCE_TOO_LARGE');
  const reader=response.body?.getReader();if(!reader)throw Error('SOURCE_EMPTY');
  const chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error('SOURCE_TOO_LARGE');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const raw=Buffer.concat(chunks);
  return {url,retrievedAt:new Date().toISOString(),contentSha256:digest(raw),byteCount:raw.length,text:raw.toString('utf8')};
}
const results=[],documents=new Map();
for(const row of assetRegistry()){
  try{
    const documentation=[];
    for(const source of row.documentationSources){
      if(!documents.has(source.url))documents.set(source.url,await capture(source.url));
      const {text,...snapshot}=documents.get(source.url);
      // Presence check only. Human review must establish the address, chain,
      // representation, and provenance in the source context.
      const expectedAddress=source.url===ISSUER_SOURCE&&row.representation==='bridged'?ETHEREUM_USDC_REFERENCE.split(':').at(-1):row.address;
      const addressPresent=text.toLowerCase().includes(expectedAddress.toLowerCase());
      documentation.push({...snapshot,expectedAddress,addressPresent});
    }
    const deployment=deploymentRegistry().find(r=>r.id===row.deploymentId);
    const artifacts=[];
    for(const s of deployment.sources){
      const a=await capture(`https://raw.githubusercontent.com/${s.repository}/${s.revision}/${s.path}`,2_000_000);
      artifacts.push({path:s.path,revision:s.revision,expectedSha256:s.rawSha256,observedSha256:a.contentSha256,matches:s.rawSha256===a.contentSha256,text:a.text});
    }
    const contracts=extractCometDeployment(artifacts[0].text,artifacts[1].text);
    const deploymentAddressMatches=contracts.expectedBaseToken.toLowerCase()===row.address.toLowerCase();
    const matched=documentation.every(s=>s.addressPresent)&&artifacts.every(s=>s.matches)&&deploymentAddressMatches;
    results.push({assetId:row.assetId,representation:row.representation,status:matched?'source_capture_matches_pending_context_review':'source_discrepancy',documentation,deploymentArtifacts:artifacts.map(({text,...s})=>s),deploymentAddressMatches});
  }catch(error){results.push({assetId:row.assetId,status:'incomplete',reason:error instanceof Error&&/^HTTP_\d+$/.test(error.message)?error.message:'source_retrieval_or_validation_failed'});}
}
const captured=results.every(r=>r.status==='source_capture_matches_pending_context_review');
console.log(JSON.stringify({report:'agentplace-r5b-source-review',mode:'proposal_only',registryHash:ASSET_REGISTRY_HASH,captured,reviewRequired:true,results},null,2));
if(!captured)process.exitCode=1;
