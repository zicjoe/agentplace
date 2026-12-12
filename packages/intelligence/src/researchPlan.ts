import type { IntelligenceEvidence, IntelligenceInvocation, IntelligenceRouteInvocation, IntelligenceSubject } from './index.js';

export const RESEARCH_PLAN_VERSION = 'm17-r4d-v1';

// These are actual connector constraints, not inferred protocol classifications.
// Unknown connectors retain legacy kind matching; the Router is still the
// authority on lifecycle, network eligibility, credentials and permissions.
const connectorScopes: Readonly<Record<string, { networks: readonly string[]; subjects: readonly string[] }>> = {
  'thegraph-uniswap-v3-arbitrum-v1': {
    networks: ['arbitrum'], subjects: ['uniswap', 'uniswap v3', 'uniswap-v3', 'uniswapv3', 'uniswap version 3'],
  },
};

const normalized = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
const subjectKey = (s: IntelligenceSubject) => JSON.stringify([s.kind, s.query.trim(), s.network?.trim() ?? '', s.address?.trim() ?? '']);

export function intelligenceDependencyRank(capabilityId: string): number {
  if (capabilityId === 'token.deployer.analyze') return 0;
  if (capabilityId === 'smartmoney.accumulation.detect') return 3;
  if (capabilityId === 'wallet.activity.analyze') return 2;
  return 1;
}

function kindMatches(capabilityId: string, subject: IntelligenceSubject): boolean {
  if (capabilityId.startsWith('wallet.')) return subject.kind === 'wallet';
  if (capabilityId.startsWith('protocol.')) return subject.kind === 'protocol';
  if (capabilityId.startsWith('stablecoin.')) return subject.kind === 'stablecoin';
  return subject.kind === 'token' || subject.kind === 'stablecoin';
}

export function connectorCompatibility(candidate: IntelligenceInvocation, subject: IntelligenceSubject): string | null {
  if (!kindMatches(candidate.capabilityId, subject)) return 'subject_kind_mismatch';
  if (subject.network && candidate.supportedNetworks?.length && !candidate.supportedNetworks.includes(subject.network)) return 'candidate_network_unsupported';
  const scope = connectorScopes[candidate.implementationId];
  if (!scope) return null;
  if (!scope.subjects.includes(normalized(subject.query))) return 'connector_subject_unsupported';
  if (!subject.network || !scope.networks.includes(normalized(subject.network))) return 'connector_network_unresolved_or_unsupported';
  return null;
}

export interface ResearchPlanStep {
  id: string;
  capabilityId: string;
  subject: IntelligenceSubject;
  candidates: IntelligenceInvocation[];
  rejectedCandidates: { implementationId: string; provider: string; reason: string }[];
  dependsOn: string[];
}
export interface ResearchExecutionPlan {
  policyVersion: string;
  subjects: IntelligenceSubject[];
  steps: ResearchPlanStep[];
  skipped: { capabilityId: string; subject?: IntelligenceSubject; reason: string; rejectedCandidates?: ResearchPlanStep['rejectedCandidates'] }[];
  inputSubjectCount: number;
  inputRouteCount: number;
  omittedSubjects: number;
  omittedRoutes: number;
}

/** Plan only from Router-approved candidates; no new calls or authority. */
export function buildResearchExecutionPlan(subjects: readonly IntelligenceSubject[], routes: readonly IntelligenceRouteInvocation[]): ResearchExecutionPlan {
  const unique = [...new Map(subjects.map(s => [subjectKey(s), s])).values()];
  const bounded = unique.slice(0, 12);
  const plan: ResearchExecutionPlan = { policyVersion: RESEARCH_PLAN_VERSION, subjects: bounded, steps: [], skipped: [], inputSubjectCount: subjects.length, inputRouteCount: routes.length, omittedSubjects: unique.length - bounded.length, omittedRoutes: Math.max(0, routes.length - 24) };
  const ordered = routes.slice(0, 24).sort((a,b) => intelligenceDependencyRank(a.capabilityId) - intelligenceDependencyRank(b.capabilityId));
  for (const route of ordered) {
    const matching = bounded.filter(subject => kindMatches(route.capabilityId, subject));
    if (!matching.length) plan.skipped.push({ capabilityId: route.capabilityId, reason: 'no_matching_subject_kind' });
    for (const subject of matching.slice(6)) plan.skipped.push({ capabilityId: route.capabilityId, subject, reason: 'subject_limit' });
    // Keep existing limits; rejected candidates do not consume paid attempts.
    for (const subject of matching.slice(0, 6)) {
      const candidates: IntelligenceInvocation[] = [];
      const rejectedCandidates: ResearchPlanStep['rejectedCandidates'] = [];
      for (const candidate of route.candidates.filter(c => c.capabilityId === route.capabilityId).slice(0, 8)) {
        const reason = connectorCompatibility(candidate, subject);
        if (reason) rejectedCandidates.push({ implementationId: candidate.implementationId, provider: candidate.provider, reason });
        else candidates.push(candidate);
      }
      if (!candidates.length) {
        plan.skipped.push({ capabilityId: route.capabilityId, subject, reason: 'no_compatible_candidate', rejectedCandidates });
        continue;
      }
      const dependsOn = plan.steps.filter(prior => {
        if (route.capabilityId === 'wallet.activity.analyze' && prior.capabilityId === 'token.deployer.analyze') return /\b(?:creator|deployer)\b/i.test(subject.query) && !subject.address;
        return route.capabilityId === 'smartmoney.accumulation.detect' && ['smartmoney.flow.read','token.smartmoney.read'].includes(prior.capabilityId) && subjectKey(prior.subject) === subjectKey(subject);
      }).map(prior => prior.id);
      plan.steps.push({ id: `S${plan.steps.length + 1}`, capabilityId: route.capabilityId, subject, candidates, rejectedCandidates, dependsOn });
    }
  }
  return plan;
}

// Association is deliberately lexical and advisory. An observed provider row
// (even verified) never proves that a natural-language requirement is satisfied.
export function researchPlanDiagnostics(plan: ResearchExecutionPlan, requirements: readonly ResearchRequirementInput[], evidence: readonly IntelligenceEvidence[], nonLiveCapabilities: readonly string[]) {
  const steps = plan.steps.map(step => {
    const rows = evidence.filter(row => row.capabilityId === step.capabilityId && row.subjectKind === step.subject.kind && row.subjectQuery === step.subject.query && (!step.subject.network || row.network === step.subject.network) && (!step.subject.address || row.address === step.subject.address) && step.candidates.some(c => c.implementationId === row.implementationId && c.provider === row.provider));
    const observationStatus = rows.some(row => row.status === 'verified') ? 'verified_record_present' : rows.some(row => row.status === 'partial') ? 'partial_record_present' : rows.length ? 'unavailable_or_error_records' : 'no_matching_record';
    const observations = rows.map(row => {
      const telemetry = row.data?.requestTelemetry as {outboundAttempts?: unknown;cacheReuses?: unknown} | undefined;
      return { evidenceId: row.id, implementationId: row.implementationId, status: row.status,
        outboundAttempts: typeof telemetry?.outboundAttempts === 'number' ? telemetry.outboundAttempts : null,
        cacheReuses: typeof telemetry?.cacheReuses === 'number' ? telemetry.cacheReuses : null };
    });
    return { ...step, evidenceIds: rows.map(row => row.id), observations, observationStatus };
  });
  return { ...plan, steps, requirementAssociationPolicy: REQUIREMENT_ASSOCIATION_POLICY, nonLiveCapabilities: [...nonLiveCapabilities], requirements: requirements.map(requirement => requirementAssociation(requirement, steps)) };
}

export function researchPlanGapNote(plan: ResearchExecutionPlan): string {
  const skipped = plan.skipped.slice(0, 12).map(s => `${s.capabilityId}${s.subject ? ` / ${s.subject.query} / ${s.subject.network || 'network unresolved'}` : ''}: ${s.reason}`);
  if (!skipped.length && !plan.omittedRoutes && !plan.omittedSubjects) return '';
  return `Structured retrieval planning gaps (not provider failures or proof a market does not exist): ${skipped.join('; ')}. Additional skipped pairs: ${Math.max(0, plan.skipped.length - skipped.length)}; omitted routes: ${plan.omittedRoutes}; omitted subjects: ${plan.omittedSubjects}. Investigate relevant gaps using eligible evidence; explicitly disclose anything not established.`;
}


export const CAPABILITY_FIRST_POLICY = 'm17-r4e-v1';
export const REQUIREMENT_ASSOCIATION_POLICY = 'm17-r4h.2-v1';
export type ResearchRequirementInput = {id:string;text:string;appliesTo?:readonly {kind:'protocol';query:string;network:string}[]};

const families: readonly {key:string;pattern:RegExp;capabilities:readonly string[]}[] = [
  {key:'perps',pattern:/\b(?:perps|perpetuals?|perpetual[- ]futures|perpetual[- ]swaps)\b/i,capabilities:['perps.market.resolve','perps.market.read','perps.funding.read','perps.openinterest.read','perps.liquidity.read','perps.fees.read','perps.margin.calculate','perps.liquidation.calculate','perps.pnl.calculate','perps.risk.assess']},
  {key:'yield',pattern:/\b(?:apy|apr|yield[s]?|supply rate[s]?|lending rate[s]?|interest rate[s]?|base[ -]+(?:rate[s]?|reward[s]?)|earnings|returns|incentives?)\b/i,capabilities:['protocol.yield.read','lending.market.read','lending.yield.read']},
  {key:'market',pattern:/\b(?:market exists|market existence|supply market[s]?|lending market[s]?|eligible market[s]?|native usdc|bridged variants?)\b/i,capabilities:['lending.market.read','protocol.yield.read','token.identity.resolve']},
  {key:'withdrawal',pattern:/\b(?:withdraw\w*|utilization|utilisation|borrowed assets|supplied assets|available liquidity)\b/i,capabilities:['lending.market.read','lending.liquidity.read','protocol.yield.read']},
  {key:'dex',pattern:/\b(?:dex|uniswap|liquidity provid\w*|pool[s]?|fee tier[s]?|trading fees|impermanent loss|concentrated.liquidity)\b/i,capabilities:['protocol.dex.metrics.read','protocol.yield.read','token.liquidity.analyze']},
  {key:'tvl',pattern:/\b(?:tvl|total value locked)\b/i,capabilities:['protocol.tvl.read','protocol.metrics.read']},
  {key:'stablecoin',pattern:/\b(?:depeg|peg risk|issuer risk|issuer and|reserves|stablecoin supply|stablecoin price)\b/i,capabilities:['stablecoin.market.read','stablecoin.supply.read','token.identity.resolve']},
  {key:'risk',pattern:/\b(?:risk[s]?|security|governance|smart.contract)\b/i,capabilities:['token.security.assess','protocol.metrics.read','stablecoin.market.read']},
  {key:'price',pattern:/\b(?:token price|market price|price of|price in usd)\b/i,capabilities:['token.market.read','stablecoin.market.read']},
  {key:'wallet',pattern:/\b(?:wallet|portfolio|holder[s]?|deployer|smart money|accumulation)\b/i,capabilities:['wallet.activity.analyze','wallet.profile','wallet.cluster.analyze','wallet.performance.analyze','token.holders.analyze','token.deployer.analyze','smartmoney.flow.read','token.smartmoney.read','smartmoney.accumulation.detect']},
];
function mentions(text:string,value:string):boolean {
  const safe=value.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return !!safe&&new RegExp(`(?:^|[^a-z0-9])${safe}(?=$|[^a-z0-9])`,'i').test(text);
}
/** Base is an overloaded financial word. Require positive chain syntax,
 * not a bare lexical hit. Uncertain scope stays broad, never silently narrows.
 * Other names retain the existing advisory matching behavior. */
export function explicitRequirementNetworks(text:string,steps:readonly ResearchPlanStep[]):string[] {
  const known=[...new Set(steps.flatMap(s=>s.subject.network?[s.subject.network]:[]))];
  const other=known.filter(n=>n.toLowerCase()!=='base').map(n=>n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
  const financial=/\bbase(?:[ -]+(?:supply|borrow(?:ing)?|lending|deposit|interest|incentive|reward|gross|net|variable|annual|trading)){0,3}[ -]+(?:apy[s]?|apr[s]?|yield[s]?|rate[s]?|return[s]?|reward[s]?|fee[s]?|interest)\b/gi;
  const networkText=text.replace(financial,' ');
  // Slash-delimited known protocol/chain pairs are explicit network syntax.
  // Test the original text: "Aave/Base supply APY" otherwise loses Base
  // when the financial phrase is stripped. This is advisory, not a route.
  const protocolSlashBase=steps.some(s=>s.subject.kind==='protocol'&&new RegExp(`(?:^|[^a-z0-9])${s.subject.query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\s*/\\s*base\\b`,'i').test(text));
  const baseScope=protocolSlashBase||/\b(?:on|across|within|onto|from|to|in)\s+(?:the\s+)?base\b|\bbase\s+(?:chain|network|blockchain|mainnet|deployment|markets?)\b|\bbase['’]s\b/i.test(networkText)
    || (!!other&&new RegExp(`\\b(?:base\\s*(?:,|and|or|/)\\s*(?:${other})|(?:${other})\\s*(?:,|and|or|/)\\s*base)\\b`,'i').test(networkText));
  return known.filter(n=>n.toLowerCase()==='base'?baseScope:mentions(networkText,n));
}
export function requirementAssociation(requirement:ResearchRequirementInput,steps:readonly ResearchPlanStep[]) {
  const text=requirement.text;
  // Do not promote a metric merely because the user expressly forbade substituting it.
  const positive=text.split(/\b(?:do not substitute|never substitute|not substitute|rather than substituting)\b/i)[0]??text;
  const namedProtocols=[...new Set(steps.filter(s=>s.subject.kind==='protocol'&&mentions(positive,s.subject.query)).map(s=>s.subject.query))];
  const detected=families.filter(f=>f.pattern.test(positive));
  // A standalone perpetuals requirement is not a lending or DEX requirement.
  // Future perps capability IDs are discovery hints only, not live routes.
  const matched=detected.some(f=>f.key==='perps')&&!namedProtocols.length
    ?detected.filter(f=>f.key==='perps'):detected;
  const capabilities=[...new Set(matched.flatMap(f=>f.capabilities))];
  const namedNetworks=explicitRequirementNetworks(positive,steps);
  const inScope=(s:ResearchPlanStep)=>requirement.appliesTo?.length
    ?requirement.appliesTo.some(scope=>scope.kind===s.subject.kind&&normalized(scope.query)===normalized(s.subject.query)&&scope.network===s.subject.network)
    :(!namedProtocols.length||s.subject.kind!=='protocol'||namedProtocols.includes(s.subject.query))&&(!namedNetworks.length||!!s.subject.network&&namedNetworks.includes(s.subject.network));
  const candidateSteps=steps.filter(s=>capabilities.includes(s.capabilityId)&&inScope(s));
  // Unknown vocabulary remains advisory; never treat an unmatched requirement as satisfied.
  const fallback=matched.length?[]:steps.filter(s=>inScope(s)&&mentions(positive,s.subject.query));
  const candidates=matched.length?candidateSteps:fallback;
  return {id:requirement.id,families:matched.map(f=>f.key),candidateCapabilityIds:capabilities,candidateStepIds:candidates.map(s=>s.id),coverage:'not_assessed_by_planner' as const};
}

export function evidencePriorities(requirements:readonly ResearchRequirementInput[],plan:ResearchExecutionPlan):string[] {
  const matches=requirements.flatMap(r=>requirementAssociation(r,plan.steps).families);
  const primary=['perps','yield','market','withdrawal','dex','price','stablecoin','wallet','tvl','risk'];
  return [...new Set(primary.filter(k=>matches.includes(k)).flatMap(k=>families.find(f=>f.key===k)?.capabilities??[]))];
}

const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const record=(x:unknown):Record<string,unknown>=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
export function annualYieldIllustration(principalUsd:number,apyPercent:number):number|null {
  if(!finite(principalUsd)||principalUsd<0||!finite(apyPercent)||apyPercent< -100)return null;
  const result=principalUsd*apyPercent/100;
  return Number.isFinite(result)&&Math.abs(result)<=Number.MAX_SAFE_INTEGER/100?Math.round(result*100)/100:null;
}
export function candidateYieldIllustrations(request:string,evidence:readonly IntelligenceEvidence[],includedIds:readonly string[]) {
  // Only a single explicit USD principal and exact single-symbol candidate pool.
  // This is arithmetic, NOT confirmation of the market, available liquidity, or net earnings.
  const amounts=[...request.matchAll(/\$\s*(\d[\d,]*(?:\.\d{1,2})?)(?![\d.])/g)];
  if(amounts.length!==1||!/\b(?:earn|return[s]?|yield|apy|lending)\b/i.test(request))return [];
  const principal=Number(amounts[0]![1]!.replace(/,/g,''));
  if(!finite(principal)||principal<=0||principal>1e12)return [];
  const symbols=[...new Set(evidence.filter(e=>e.subjectKind==='stablecoin'&&mentions(request,e.subjectQuery)).map(e=>e.subjectQuery.toUpperCase()))];
  if(symbols.length!==1)return [];
  const results:Array<{evidenceId:string;subject:string;network:string;pool:string;symbol:string;principalUsd:number;apyPercent:number;annualGrossUsd:number}>=[];
  for(const e of evidence){
    if(!includedIds.includes(e.id)||e.capabilityId!=='protocol.yield.read'||!['verified','partial'].includes(e.status)||!e.network||!Array.isArray(e.data.pools))continue;
    for(const value of e.data.pools){
      const pool=record(value);
      if(pool.symbol!==symbols[0]||typeof pool.pool!=='string'||!pool.pool||typeof pool.chain!=='string'||pool.chain.toLowerCase()!==e.network||!finite(pool.apy))continue;
      const annualGrossUsd=annualYieldIllustration(principal,pool.apy);
      if(annualGrossUsd===null)continue;
      results.push({evidenceId:e.id,subject:e.subjectQuery,network:e.network,pool:pool.pool,symbol:symbols[0]!,principalUsd:principal,apyPercent:pool.apy,annualGrossUsd});
      if(results.length>=6)return results;
    }
  }
  return results;
}

/** Very narrow synthesis eligibility: exact provider protocol/version, chain,
 * verified scoped TVL and fresh retrieval. No lending, risk, comparison or follow-up.
 * Optional web is never enabled based solely on an LLM-generated requirement.
 */
export function assessCapabilityFirst(args:{request:string;requirements:readonly ResearchRequirementInput[];plan:ResearchExecutionPlan;evidence:readonly IntelligenceEvidence[];includedIds:readonly string[];allowNarrowSynthesis:boolean;now?:number}) {
  const assessments=args.requirements.map(r=>{
    const association=requirementAssociation(r,args.plan.steps);
    const relevant=args.plan.steps.filter(s=>association.candidateStepIds.includes(s.id));
    const records=args.evidence.filter(e=>relevant.some(s=>s.capabilityId===e.capabilityId&&s.subject.kind===e.subjectKind&&s.subject.query===e.subjectQuery&&(!s.subject.network||s.subject.network===e.network)&&(!s.subject.address||s.subject.address===e.address)&&s.candidates.some(c=>c.implementationId===e.implementationId&&c.provider===e.provider)));
    return {...association,verifiedRecords:records.filter(e=>e.status==='verified').length,partialRecords:records.filter(e=>e.status==='partial').length,unavailableRecords:records.filter(e=>e.status==='unavailable'||e.status==='error').length,assessment:records.length?'candidate_evidence_not_sufficiency':'no_candidate_evidence'};
  });
  const requestMatch=/^what is (?:the )?(?:current |latest )?(?:tvl|total value locked) (?:of|for) ([a-z0-9][a-z0-9 -]{1,60}) on (arbitrum|base|ethereum|bnb|solana)\??$/i.exec(args.request.trim());
  const now=args.now??Date.now();
  const subject=requestMatch?.[1]?.trim().toLowerCase();const network=requestMatch?.[2]?.toLowerCase();
  // The Manager may generate a conditional disclosure rather than repeat the
  // metric name. Accept that exact auxiliary obligation, not arbitrary prose.
  const conditionalDisclosure=(text:string)=>{
    if(!requestMatch)return false;
    const expected=`State clearly if an ${requestMatch[1]}-specific ${requestMatch[2]} figure cannot be verified.`;
    const normalize=(value:string)=>value.trim().toLowerCase().replace(/[–—]/g,'-').replace(/\s+/g,' ').replace(/\.$/,'');
    return normalize(text)===normalize(expected);
  };
  const requirementSafe=args.requirements.length>0&&args.requirements.every(r=>!r.appliesTo?.length&&(/\b(?:tvl|total value locked|source|citation|observation time|timestamp|read.only|do not execute)\b/i.test(r.text)||conditionalDisclosure(r.text))&&! /\b(?:yield|apy|liquidity|risk|compare|borrow|withdraw|trend|history|historical|change|forecast|transaction cost|fees|multiple sources|independent|cross.check)\b/i.test(r.text));
  const scoped=args.evidence.filter(e=>{
    const metric=record(e.data.scopedProtocolTvl);
    return !!subject&&e.status==='verified'&&e.provider==='defillama'&&e.capabilityId==='protocol.tvl.read'&&e.subjectQuery.toLowerCase()===subject&&e.network===network&&metric.network===network&&metric.match==='exact'&&finite(metric.tvlUsd)&&metric.tvlUsd>=0&&!!e.sourceUrl&&args.includedIds.includes(e.id)&&now-Date.parse(e.observedAt)>=0&&now-Date.parse(e.observedAt)<=120000;
  });
  const optionalSearchBlockers=[
    ...(!args.allowNarrowSynthesis?['context_not_eligible']:[]),
    ...(!requestMatch?['request_not_narrow_tvl']:[]),
    ...(!requirementSafe?['requirements_outside_tvl_policy']:[]),
    ...(args.plan.subjects.length!==1?['subject_count_not_one']:[]),
    ...(scoped.length!==1?['eligible_evidence_count_not_one']:[]),
  ];
  const eligible=optionalSearchBlockers.length===0;
  const calculations=candidateYieldIllustrations(args.request,args.evidence,args.includedIds);
  const gaps=assessments.map(a=>`${a.id}: ${a.assessment}; candidate records verified=${a.verifiedRecords}, partial=${a.partialRecords}, unavailable/error=${a.unavailableRecords}`).join('\n');
  const note=[`CAPABILITY-FIRST ASSESSMENT (${CAPABILITY_FIRST_POLICY}): Candidate evidence counts are NOT verification of requirement sufficiency. Reuse material structured facts; do not rediscover them unnecessarily. Check exact asset, market, scope and freshness. Target web investigation at missing, partial, conflicting or insufficient requirements; never use protocol TVL as available withdrawal liquidity.`,gaps,
    ...(eligible?['Narrow exact chain TVL observation is available. Web search is optional only for this narrow request; use it if evidence is insufficient. Attribute the source and retrieval time.']:[]),
    ...(calculations.length?[`DETERMINISTIC HYPOTHETICAL CALCULATIONS: ${JSON.stringify(calculations)}. Formula principal USD × displayed annual APY / 100; assumes USD value and APY stay constant for one year. Candidate pools are not confirmed native-asset or lending markets; exclude fees, changes in rates and losses. Use only if the exact market is independently established; otherwise disclose uncertainty.`]:[])].join('\n');
  return {policyVersion:CAPABILITY_FIRST_POLICY,mode:eligible?'optional_web_exact_tvl':'targeted_web_required',assessments,calculations,optionalSearchBlockers,candidateExactTvlEvidenceCount:scoped.length,eligibleEvidenceIds:eligible?scoped.map(e=>e.id):[],note} as const;
}
