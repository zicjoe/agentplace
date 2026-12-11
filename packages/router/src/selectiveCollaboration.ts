/** R4-F: advisory capability overlap, not evidence sufficiency or authority.
 * Only apply to a narrow automatic research profile before a Job is created.
 */
export const COLLABORATION_POLICY = 'm17-r4f-v1';
export interface CollaborationCapability { worker_id:string; canonical_capability_id:string; suitability:'primary'|'supporting' }
export interface CollaborationWorker { id:string; name:string; origin:string; category?:string }
export interface CollaborationSelection {
  workerId:string;
  decision:'retained'|'not_selected';
  reason:'distinct_capability'|'distinct_primary_expertise'|'distinct_domain_expertise'|'overlapping_registered_capabilities'|'protected_team';
  distinctCapabilityIds:string[];
  distinctPrimaryCapabilityIds:string[];
}

export function plainAutomaticResearch(request:string,workers:readonly CollaborationWorker[]):boolean {
  const text=request.trim();
  // Respect explicit team requests, independent checks and named Workers even
  // if they were not resolved into installed object IDs by the Manager.
  const stripped=text.replace(/\b(?:do not|don't|never)\s+(?:prepare or )?execute\s+(?:any\s+)?transactions?\b/gi,'');
  if(/\b(?:workers?|agents?|team|crew|specialists?|researcher|scout|operator|delegate|collaborat\w*|independent\w*|cross.check|second (?:opinion|perspective|review)|different perspectives|parallel|separate reports|separately verify|hire|assign|wallet|portfolio|transfer|sign|swap|bridge|execute|trade|buy|sell|install|create|routine|workflow|perps?|prediction|smart money)\b/i.test(stripped))return false;
  if(workers.some(w=>[w.name,w.id].some(name=>name.length>2&&text.toLowerCase().includes(name.toLowerCase()))))return false;
  return /^what is (?:the )?(?:current |latest )?(?:tvl|total value locked) (?:of|for) [a-z0-9][a-z0-9 -]{1,60} on (?:arbitrum|base|ethereum|bnb|solana)\??$/i.test(text)
    || /^(?:compare|investigate|research|assess)\b/i.test(text)&&/\b(?:lending|liquidity provision|providing liquidity|liquidity pool|supply apy|stablecoin yields?)\b/i.test(text);
}

export function selectAutomaticSpecialists(args:{leadWorkerId:string;supportingWorkerIds:readonly string[];workers:readonly CollaborationWorker[];compatibility:readonly CollaborationCapability[];requestedReadCapabilities:readonly string[];enabled:boolean}): {supportingWorkerIds:string[];decisions:CollaborationSelection[];profile:'selective_automatic'|'protected_or_general'} {
  const supporting=[...new Set(args.supportingWorkerIds.filter(id=>id!==args.leadWorkerId))];
  const workers=new Map(args.workers.map(w=>[w.id,w]));
  // Creator or community expertise may not be represented by capability IDs.
  // Do not reduce such a team, even when registered capabilities overlap.
  const domain=new Set(args.requestedReadCapabilities.filter(id=>!id.startsWith('research.')));
  const enabled=args.enabled&&domain.size>0&&[args.leadWorkerId,...supporting].every(id=>workers.get(id)?.origin==='agentplace-original');
  const rows=(id:string)=>args.compatibility.filter(r=>r.worker_id===id&&domain.has(r.canonical_capability_id));
  const covered=new Set(rows(args.leadWorkerId).map(r=>r.canonical_capability_id));
  const primary=new Set(rows(args.leadWorkerId).filter(r=>r.suitability==='primary').map(r=>r.canonical_capability_id));
  // Some first-party domain specialists have sparse compatibility metadata.
  // Preserve one relevant declared DeFi/stablecoin specialist even if the
  // generalist shares its registered capabilities. This is not a finding of
  // sufficiency or a claim that the specialist's methodology is equivalent.
  const domainCategory=(id:string):string=>{
    const category=workers.get(id)?.category?.toLowerCase()??'';
    if(category==='defi'&&[...domain].some(c=>c.startsWith('protocol.')||c.startsWith('lending.')))return category;
    if(category==='stablecoins'&&[...domain].some(c=>c.startsWith('stablecoin.')))return category;
    return '';
  };
  const coveredCategories=new Set([domainCategory(args.leadWorkerId)].filter(Boolean));
  const retained:string[]=[];const decisions:CollaborationSelection[]=[];
  for(const workerId of supporting){
    const matches=rows(workerId);
    const distinctCapabilityIds=[...new Set(matches.filter(r=>!covered.has(r.canonical_capability_id)).map(r=>r.canonical_capability_id))];
    const distinctPrimaryCapabilityIds=[...new Set(matches.filter(r=>r.suitability==='primary'&&!primary.has(r.canonical_capability_id)).map(r=>r.canonical_capability_id))];
    const category=domainCategory(workerId);
    const distinctDomain=!!category&&!coveredCategories.has(category);
    const keep=!enabled||distinctCapabilityIds.length>0||distinctPrimaryCapabilityIds.length>0||distinctDomain;
    decisions.push({workerId,decision:keep?'retained':'not_selected',reason:!enabled?'protected_team':distinctCapabilityIds.length?'distinct_capability':distinctPrimaryCapabilityIds.length?'distinct_primary_expertise':distinctDomain?'distinct_domain_expertise':'overlapping_registered_capabilities',distinctCapabilityIds,distinctPrimaryCapabilityIds});
    if(keep){retained.push(workerId);if(category)coveredCategories.add(category);for(const r of matches){covered.add(r.canonical_capability_id);if(r.suitability==='primary')primary.add(r.canonical_capability_id);}}
  }
  return {supportingWorkerIds:retained,decisions,profile:enabled?'selective_automatic':'protected_or_general'};
}
