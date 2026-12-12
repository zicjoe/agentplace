/** Narrow, deterministic planning contract. The original user request is the
 * sole source of the scope; no model-generated declaration grants eligibility. */
export const CANONICAL_TVL_PLAN_POLICY='m17-r4h.4.2-v1';
export type TvlObligation='amount_usd'|'exact_scope'|'source_attribution'|'retrieval_time_or_unknown_measurement_time'|'conditional_disclosure'|'no_broader_substitution'|'read_only';
export const TVL_RESEARCH_CAPABILITIES=['research.web.search','research.web.read','research.source.extract','protocol.tvl.read'] as const;

export function canonicalTvlIntent(request:string){
  // Explicit version only in this reference implementation. Whole-request
  // matching, no conjunctions, trailing instructions or user-supplied tools.
  const match=/^what is (?:the )?(?:current |latest )?(?:tvl|total value locked) (?:of|for) ([a-z][a-z0-9]*(?: [a-z][a-z0-9]*){0,2} v[0-9]{1,3}) on (arbitrum|base|ethereum|bnb|solana)\??$/i.exec(request.trim());
  if(!match||match[1]!.length>60||/\b(?:and|or|not|without|except|compare|verify|explain|include|exclude|ignore|use|with|from|on|worker|agent|team|wallet|sign|swap|trade|execute|transfer|buy|sell)\b/i.test(match[1]!))return null;
  const subject=match[1]!,network=match[2]!.toLowerCase();
  const rows:Array<{id:string;text:string;obligations:TvlObligation[]}>= [
    {id:'R1',text:`Report the current TVL of ${subject} on ${network}, in USD, for this exact protocol version and network only.`,obligations:['amount_usd','exact_scope','no_broader_substitution']},
    {id:'R2',text:'Attribute the source and retrieval timestamp; disclose when the provider measurement time is unknown.',obligations:['source_attribution','retrieval_time_or_unknown_measurement_time']},
    {id:'R3',text:'If the exact scoped figure cannot be verified, disclose the limitation; do not substitute broader TVL or execute transactions.',obligations:['conditional_disclosure','no_broader_substitution','read_only']},
  ];
  return {policyVersion:CANONICAL_TVL_PLAN_POLICY,objective:'retrieve_current_protocol_tvl' as const,scope:{subject,network},metric:'protocol_tvl_usd' as const,authority:'read_only' as const,rows,obligations:[...new Set(rows.flatMap(row=>row.obligations))],structuredCapabilities:['protocol.tvl.read'],fallbackResearchCapabilities:TVL_RESEARCH_CAPABILITIES.slice(0,3)};
}
export type CanonicalTvlIntent=NonNullable<ReturnType<typeof canonicalTvlIntent>>;

export function canonicalTvlPlan(request:string,context:{fresh:boolean;firstAttempt:boolean;autoProvider:boolean;boundReasons:readonly string[];availableCapabilityIds:readonly string[];researcherAvailable:boolean}){
  const intent=canonicalTvlIntent(request);
  const blockers=[...(!intent?['unsupported_request_shape']:[]),...(!context.fresh?['not_fresh_conversation']:[]),...(!context.firstAttempt?['recovered_task']:[]),...(!context.autoProvider?['explicit_provider']:[]),...context.boundReasons.map(reason=>`bound_${reason}`),...(!context.researcherAvailable?['reference_worker_unavailable']:[]),...(!TVL_RESEARCH_CAPABILITIES.every(id=>context.availableCapabilityIds.includes(id))?['canonical_capability_missing']:[])];
  if(!intent||blockers.length)return {intent:null,plan:null,blockers};
  const plan={responseMode:'job' as const,title:`${intent.scope.subject} TVL on ${intent.scope.network}`,goal:request,researchQuery:request,leadWorkerId:'w-researcher',supportingWorkerIds:[] as string[],researchRequirements:intent.rows.map(row=>row.text),directAnswer:'',clarifyingQuestion:'',stages:['Plan route','Gather current sources','Render or synthesize evidence','Validate research coverage'],intentDomain:'research',requestedNetworks:[intent.scope.network],requiredCapabilities:[...TVL_RESEARCH_CAPABILITIES],optionalCapabilities:[] as string[],intelligenceSubjects:[{kind:'protocol' as const,query:intent.scope.subject,network:intent.scope.network}],capabilityGraph:[{id:'tvl',capabilityId:'protocol.tvl.read',dependsOn:[] as string[],purpose:'Read exact protocol-version and chain TVL.'}]};
  return {intent,plan,blockers};
}

/** Recompute rather than trusting a persisted/model-supplied flag. Exact row
 * equality here is against code-generated rows, not natural-language variants. */
export function matchesCanonicalTvlRequirements(request:string,requirements:readonly {id:string;text:string;appliesTo?:readonly unknown[]}[]){
  const intent=canonicalTvlIntent(request);
  return intent&&requirements.length===intent.rows.length&&intent.rows.every((row,i)=>requirements[i]?.id===row.id&&requirements[i]?.text===row.text&&!requirements[i]?.appliesTo?.length)?intent:null;
}
