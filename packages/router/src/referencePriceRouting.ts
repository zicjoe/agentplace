/** Narrow selection for an already code-canonicalized shared-data lookup.
 * This is not a marketplace-wide origin preference or a name-based ranking. */
export const REFERENCE_PRICE_ROUTING_POLICY='m17-r5b.1-v1';
export function referencePriceTeam(args:{canonical:boolean;automatic:boolean;forced:boolean;networks:readonly string[];required:readonly string[];optional:readonly string[];proposalLead:string;proposalSupporting:readonly string[];candidates:readonly {workerId:string;eligible:boolean;matchedCapabilityIds:readonly string[];evaluatedVersionId?:string}[];workers:readonly {id:string;origin:string;versionId:string}[]}){
  const allowed=['research.web.search','research.web.read','research.source.extract','token.market.read'];
  if(!args.canonical||!args.automatic||args.forced||args.networks.length!==1||!['arbitrum','base'].includes(args.networks[0]!)||args.required.length!==allowed.length||!allowed.every(id=>args.required.includes(id))||args.optional.length||args.proposalLead!=='w-researcher'||args.proposalSupporting.length)return null;
  const worker=args.workers.find(w=>w.id==='w-researcher'&&w.origin==='agentplace-original'&&w.versionId==='wv-researcher-1');
  const candidate=args.candidates.find(c=>c.workerId===worker?.id&&c.eligible&&c.evaluatedVersionId===worker?.versionId&&allowed.every(id=>c.matchedCapabilityIds.includes(id)));
  return worker&&candidate?{leadWorkerId:worker.id,supportingWorkerIds:[] as string[],policyVersion:REFERENCE_PRICE_ROUTING_POLICY,reason:'bounded_shared_market_lookup_not_specialized_judgment'}:null;
}
