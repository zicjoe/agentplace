export interface RequirementScope {
  kind: 'protocol';
  query: string;
  network: string;
}
export interface ResearchRequirement {
  id: string;
  text: string;
  appliesTo?: RequirementScope[];
}

export const REQUIREMENT_COMPLETENESS_POLICY = 'm17-r4g.1-v1';
const trimLine = (value: string): string => value.replace(/\s+/g, ' ').trim();
const escapePipe = (value: string): string => value.replace(/\|/g, '\\|');
const key = (value: string): string => trimLine(value).toLowerCase();
const scopeKey = (scope: {query:string;network?:string}) => `${key(scope.query)}:${key(scope.network??'')}`;

/** Bound untrusted planner output, but never silently discard overflow. Keep
 * counts in the durable Manager snapshot; the original request remains intact. */
export function normalizePlannerRequirements(planned: readonly string[]) {
  const unique = [...new Map(planned.filter(v=>typeof v==='string').map(trimLine).filter(Boolean).map(v=>[key(v),v])).values()];
  const values:string[]=[];let characters=0;
  for(const value of unique){
    if(values.length>=48||characters+value.length>24000)continue;
    values.push(value);characters+=value.length;
  }
  return {values,diagnostics:{inputCount:planned.length,uniqueCount:unique.length,retainedCount:values.length,omittedCount:unique.length-values.length}};
}
export type PlannerRequirementDiagnostics=ReturnType<typeof normalizePlannerRequirements>['diagnostics'];

const dimensions = [
  {key:'market_identity',text:'Verify market existence and precise supplied asset; distinguish native USDC from bridged USDC.e where relevant. Do not assume a market exists.',pattern:/\b(?:market exists|market existence|asset identity|native USDC|USDC\.e)\b/i,aliases:[]},
  {key:'base_supply_apy',text:'Investigate base USDC supply APY, source and measurement time, separately from reward incentives.',pattern:/\bbase (?:USDC )?supply APY\b/i,aliases:['investigate base USDC supply APY','investigate base supply APY','report base USDC supply APY','report base supply APY']},
  {key:'reward_incentives',text:'Investigate additional reward incentives separately from base APY; establish eligibility and rate where available.',pattern:/\b(?:reward incentives|additional incentives|incentives)\b/i,aliases:['investigate additional reward incentives separately from base APY','investigate additional reward incentives']},
  {key:'withdrawal_liquidity',text:'Investigate available withdrawal liquidity using market-level evidence; do not substitute protocol TVL.',pattern:/\b(?:available )?withdrawal liquidity\b/i,aliases:['investigate available withdrawal liquidity']},
  {key:'utilization',text:'Investigate utilization of the specific lending market.',pattern:/\butili[sz]ation\b/i,aliases:['investigate utilization','investigate utilisation']},
  {key:'withdrawal_conditions',text:'Investigate withdrawal conditions and constraints for the specific market.',pattern:/\bwithdrawal conditions\b/i,aliases:['investigate withdrawal conditions']},
  {key:'material_risks',text:'Assess material lending, asset, protocol, and network risks.',pattern:/\b(?:material risks|material lending risks)\b/i,aliases:['assess material lending, asset, protocol, and network risks','assess material risks']},
] as const;
const networks=new Set(['arbitrum','base','ethereum','bnb','solana']);
function listParts(text:string):string[]{return text.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map(trimLine).filter(Boolean);}

/** Deliberately bounded grammar: only expand a clearly stated Cartesian USDC
 * lending comparison with a positive per-market clause. No inference of market
 * existence, network deployment, or Router authorization from this grammar. */
function explicitLendingTemplates(request:string) {
  const comparison=/(?:^|[.!?]\s+|\r?\n)\s*compare USDC lending on ([a-z0-9 ,.-]{1,120}) across ([a-z0-9 ,-]{1,100})(?=[.!?\n]|$)/i.exec(request);
  const each=/(?:^|[.!?]\s+|\r?\n)\s*for each of the (?:four|six|eight|nine|twelve|\d+) markets,\s*(?:investigate|assess|compare|report) ([^.!?\n]{1,600})/i.exec(request);
  if(!comparison||!each)return null;
  const protocols=listParts(comparison[1]!);const chains=listParts(comparison[2]!).map(key);
  if(protocols.length<2||protocols.length>4||chains.length<2||chains.length>3||chains.some(n=>!networks.has(n))||protocols.some(q=>! /^[a-z0-9][a-z0-9 -]{0,59}$/i.test(q))||new Set(protocols.map(key)).size!==protocols.length||new Set(chains).size!==chains.length)return null;
  const scopes:RequirementScope[]=protocols.flatMap(query=>chains.map(network=>({kind:'protocol',query,network})));
  const declared=/for each of the (four|six|eight|nine|twelve|\d+) markets/i.exec(each[0])?.[1]?.toLowerCase();
  const count=({four:4,six:6,eight:8,nine:9,twelve:12} as Record<string,number>)[declared??'']??Number(declared);
  if(count!==scopes.length)return null;
  const selected=dimensions.filter(d=>d.key==='market_identity'||d.pattern.test(each[1]!));
  // Preserve negated or uncertain metric clauses in original prose, but do not
  // infer a repeated positive template from them.
  if(/\b(?:not|never|except|exclude|without|only|unless)\b/i.test(each[1]!)||selected.length<2)return null;
  return {scopes,selected};
}

/** H.2 only merges explicitly recognized full planner sentences into an
 * existing matrix template. No fuzzy similarity, negation stripping or
 * inference of new scopes. Unique qualifiers are carried into the template. */
function matrixMerge(text:string, templates:NonNullable<ReturnType<typeof explicitLendingTemplates>>) {
  const value=key(text);
  const rules:Array<{match:string;parts:Array<{dimension:string;qualifier:string}>}>=[
    {match:'For each verified market, report base supply APY separately from any additional reward incentives, including the observation time and source for each figure.',parts:[
      {dimension:'base_supply_apy',qualifier:'For verified markets, report the base figure separately, with its observation time and source.'},
      {dimension:'reward_incentives',qualifier:'For verified markets, report the separate incentive figure with its observation time and source.'}]},
    {match:'For each verified market, investigate available withdrawal liquidity; do not substitute protocol-wide or chain-wide TVL for market-level liquidity.',parts:[{dimension:'withdrawal_liquidity',qualifier:'Do not substitute chain-wide TVL either.'}]},
    {match:'For each verified market, investigate utilization and state the metric\'s market-level definition and observation time.',parts:[{dimension:'utilization',qualifier:'For verified markets, state the metric\'s market-level definition and observation time.'}]},
    {match:'For each verified market, explain withdrawal conditions, including relevant liquidity or protocol constraints.',parts:[{dimension:'withdrawal_conditions',qualifier:'For verified markets, explain relevant liquidity or protocol constraints.'}]},
    {match:'For each verified market, assess material lending, smart-contract, asset, and liquidity risks, distinguishing verified conditions from uncertainty.',parts:[{dimension:'material_risks',qualifier:'For verified markets, include smart-contract and liquidity risks; distinguish verified conditions from uncertainty.'}]},
    {match:'Distinguish native USDC from bridged USDC.e wherever relevant, including whether cited observations refer to the same asset and market.',parts:[{dimension:'market_identity',qualifier:'Check whether cited observations refer to the same asset and market.'}]},
  ];
  const found=rules.find(rule=>key(rule.match)===value);
  if(found&&found.parts.every(part=>templates.selected.some(d=>d.key===part.dimension)))return found.parts;
  const identity=/^verify whether each requested (.+) usdc supply market exists; identify the precise asset and market before comparing figures\.$/i.exec(text);
  if(identity){
    const pairs=listParts(identity[1]!).map(key);
    const expected=templates.scopes.map(scope=>key(`${scope.query}/${scope.network}`));
    if(pairs.length===expected.length&&new Set(pairs).size===expected.length&&expected.every(pair=>pairs.includes(pair)))return [{dimension:'market_identity',qualifier:'Identify the precise market before comparing figures.'}];
  }
  return null;
}

export const REQUIREMENT_CONTEXT_POLICY='m17-r4h.2-v1';
/** Shared scope labels are local to this prompt; stable requirement IDs and
 * full appliesTo arrays remain in the contract and verification manifest. */
export function compactResearchRequirementRows(requirements:readonly ResearchRequirement[]):string {
  const groups=new Map<string,{label:string;scopes:RequirementScope[]}>();
  const counts=new Map<string,number>();
  for(const r of requirements){if(r.appliesTo?.length){const k=JSON.stringify(r.appliesTo);counts.set(k,(counts.get(k)??0)+1);}}
  const rows=requirements.map(r=>{
    if(!r.appliesTo?.length)return `${r.id}: ${r.text}`;
    const groupKey=JSON.stringify(r.appliesTo);
    if((counts.get(groupKey)??0)<2)return `${r.id}: ${formatResearchRequirement(r)}`;
    let group=groups.get(groupKey);
    if(!group){group={label:`SCOPE_GROUP_${groups.size+1}`,scopes:r.appliesTo};groups.set(groupKey,group);}
    return `${r.id} [${group.label}]: ${r.text}`;
  });
  return [...Array.from(groups.values(),g=>`${g.label} (each scope independently): ${g.scopes.map(s=>`${s.query} on ${s.network}`).join('; ')}`),...rows].join('\n');
}

export function formatResearchRequirement(r:ResearchRequirement):string {
  return r.appliesTo?.length?`${r.text} [Each scope: ${r.appliesTo.map(s=>`${s.query} on ${s.network}`).join('; ')}]`:r.text;
}

export function buildResearchRequirementContract(originalRequest:string,planned:readonly string[],subjects:readonly {kind:string;query:string;network?:string}[]=[],plannerDiagnostics?:PlannerRequirementDiagnostics, options:{optimize?:boolean}={}){
  const normalized=normalizePlannerRequirements(planned);
  const optimize=options.optimize!==false;
  const templates=explicitLendingTemplates(originalRequest);
  const rows:Array<Omit<ResearchRequirement,'id'>>=[];
  const redundant=new Set<string>();
  if(templates){
    for(const d of templates.selected){
      rows.push({text:d.text,appliesTo:templates.scopes});
      for(const alias of d.aliases){
        for(const scope of templates.scopes)redundant.add(key(`For ${scope.query} on ${scope.network}, ${alias}.`));
        for(const prefix of ['For each requested market','For each verified market','For each market'])redundant.add(key(`${prefix}, ${alias}.`));
      }
    }
    // Do not drop distinct Planner qualifiers by fuzzy matching. The exact
    // production per-market rows above are subsumed; all others remain.
    if(/\bboth Workers must contribute\b/i.test(originalRequest))rows.push({text:'Identify actual contributions of both selected Workers; reuse shared evidence without unnecessary duplication, cite verifiable evidence, and disclose unresolved information.'});
    if(/\bdo not (?:substitute either Worker|execute any transactions)\b/i.test(originalRequest))rows.push({text:'Respect explicit Worker selection and the original read-only transaction restriction.'});
  }
  const merges:Array<{plannerOrdinal:number;targetRequirementIds:string[];rule:string}>=[];
  let compacted=0,overflow=0,characters=rows.reduce((sum,r)=>sum+formatResearchRequirement({...r,id:''}).length,0);
  for(const [index,text] of normalized.values.entries()){
    if(redundant.has(key(text))){compacted++;continue;}
    if(optimize&&templates){
      const parts=matrixMerge(text,templates);
      const updates=parts?.map(part=>({index:templates.selected.findIndex(d=>d.key===part.dimension),qualifier:part.qualifier}));
      if(updates?.length&&updates.every(update=>update.index>=0)){
        const additions=updates.filter(update=>!rows[update.index]!.text.includes(update.qualifier));
        const extra=additions.reduce((sum,update)=>sum+1+update.qualifier.length,0);
        if(characters+extra<=16000){
          for(const update of additions)rows[update.index]!.text+=` ${update.qualifier}`;
          characters+=extra;compacted++;
          merges.push({plannerOrdinal:index+1,targetRequirementIds:updates.map(update=>`R${update.index+1}`),rule:'exact_matrix_qualifier_merge'});
          continue;
        }
      }
      // The exact transaction prohibition is subsumed by the existing global
      // restriction only when the original request explicitly prohibits it.
      const restrictionIndex=rows.findIndex(r=>!r.appliesTo&&r.text==='Respect explicit Worker selection and the original read-only transaction restriction.');
      if(key(text)==='do not execute transactions.'&&restrictionIndex>=0&&/\bdo not execute any transactions\b/i.test(originalRequest)){
        // Retain the explicit prohibition verbatim in its existing row.
        const extra=` ${text}`;
        if(characters+extra.length<=16000){
          rows[restrictionIndex]!.text+=extra;characters+=extra.length;
          compacted++;merges.push({plannerOrdinal:index+1,targetRequirementIds:[`R${restrictionIndex+1}`],rule:'explicit_transaction_restriction'});continue;
        }
      }
    }
    if(rows.some(r=>!r.appliesTo&&key(r.text)===key(text)))continue;
    if(rows.length>=24||characters+text.length>16000){overflow++;continue;}
    rows.push({text});characters+=text.length;
  }
  if(!rows.length&&trimLine(originalRequest))rows.push({text:trimLine(originalRequest)});
  const omittedPlannerRequirementCount=(plannerDiagnostics?.omittedCount??0)+normalized.diagnostics.omittedCount+overflow;
  const missingSubjectScopes=templates?.scopes.filter(scope=>!subjects.some(s=>s.kind==='protocol'&&scopeKey(s)===scopeKey(scope)))??[];
  const requirements=rows.map((row,index)=>({...row,id:`R${index+1}`}));
  const diagnostics={policyVersion:REQUIREMENT_COMPLETENESS_POLICY,assessment:'bounded_request_pattern_not_semantic_completeness',
    profile:templates?'explicit_lending_matrix':'general_original_request',originalRequestPreserved:true,
    plannerInputCount:plannerDiagnostics?.inputCount??normalized.diagnostics.inputCount,plannerUniqueCount:plannerDiagnostics?.uniqueCount??normalized.diagnostics.uniqueCount,
    compactedPlannerRequirements:compacted,omittedPlannerRequirementCount,requirementCount:requirements.length,
    scopedTemplateCount:templates?.selected.length??0,scopedObligationCount:templates?templates.selected.length*templates.scopes.length:0,
    scopeCount:templates?.scopes.length??0,dimensions:templates?.selected.map(d=>d.key)??[],missingSubjectScopes,
    completenessStatus:omittedPlannerRequirementCount||missingSubjectScopes.length?'known_gaps':templates?'explicit_matrix_represented':'not_independently_established'};
  const note=omittedPlannerRequirementCount||missingSubjectScopes.length
    ? `Requirement planning limitations: ${omittedPlannerRequirementCount} distinct planner requirement(s) exceeded the representation budget; ${missingSubjectScopes.length} requested protocol/network scope(s) are missing from the Manager's structured subjects. The full original request remains authoritative; address or disclose missing checks. No new provider routes are authorized by this assessment.`
    : templates?'The scoped requirements explicitly apply to EACH listed market, including unavailable markets. Do not claim the entire investigation is verified from a single market. The original request remains authoritative.':'';
  const legacyRows= requirements.map(r=>`${r.id}: ${formatResearchRequirement(r)}`).join('\n');
  const compactRows=compactResearchRequirementRows(requirements);
  const contextOptimization={policyVersion:REQUIREMENT_CONTEXT_POLICY,enabled:optimize,mergeDecisions:merges,
    expandedRowCharacters:legacyRows.length,compactRowCharacters:compactRows.length,
    scopedRows:requirements.filter(r=>r.appliesTo?.length).length,originalRequestPreserved:true};
  return {requirements,diagnostics,note,contextOptimization};
}

export function buildResearchRequirements(originalRequest: string, planned: readonly string[]): ResearchRequirement[] {
  return buildResearchRequirementContract(originalRequest,planned).requirements;
}

export function researchCoverageInstructions(
  requirements: readonly ResearchRequirement[],
  unavailableRequestedCapabilities: readonly string[],
  options:{rowsInUserBundle?:boolean}={},
): string {
  const rows = options.rowsInUserBundle?'Use every requirement ID and its scope mapping in the RESEARCH REQUIREMENTS section of the user bundle.':compactResearchRequirementRows(requirements);
  const unavailable = unavailableRequestedCapabilities.length > 0
    ? unavailableRequestedCapabilities.join(', ')
    : 'none explicitly identified';
  return `Research coverage contract:\n${rows}\n\nLead with a concise \"## Bottom line\" directly answering the user and the most important evidence-qualified findings. Then include a section headed exactly \"## Coverage\" with a Markdown table whose first column contains every requirement ID defined in the contract exactly once. Use only these status phrases: \"Verified from available evidence\", \"Partially verified\", or \"Not verified / capability unavailable\". For scoped templates, address every listed protocol/network independently in the analysis and Basis; distinguish per-market missing information rather than claiming the entire template is verified. The Basis column must say what evidence supports the status or why verification is unavailable. Do not omit a requested requirement simply because a specialist capability is unavailable.\n\nRequested capabilities that are currently non-live: ${options.rowsInUserBundle?'See REQUESTED BUT NON-LIVE CAPABILITIES in the user bundle':unavailable}.\n\nThe coverage table is a detailed audit, not the opening user-facing answer. Give the source-grounded analysis before the table. If preserved evidence cannot establish a requested point, say so explicitly rather than inventing a metric, wallet classification, deployer conclusion, security score, or onchain state. Do not add a final Sources section; AgentPlace appends preserved provider URLs separately.`;
}

export function hasResearchCoverage(answer: string, requirements: readonly ResearchRequirement[]): boolean {
  if (!/^#{1,6}\s+Coverage\s*$/im.test(answer)) return false;
  return requirements.every((item) => {
    const escaped = item.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|\\|\\s*)${escaped}(?=\\s*\\||\\b)`, 'im').test(answer);
  });
}

export function appendCoverageFallback(
  answer: string,
  requirements: readonly ResearchRequirement[],
  unavailableRequestedCapabilities: readonly string[],
): string {
  const capabilityNote = unavailableRequestedCapabilities.length > 0
    ? ` Requested non-live capabilities: ${unavailableRequestedCapabilities.join(', ')}.`
    : '';
  const rows = requirements.map((item) => `| ${item.id} | ${escapePipe(formatResearchRequirement(item))} | Not verified / capability unavailable | The preserved research output did not explicitly establish this requirement.${capabilityNote} |`);
  const coverage = [
    '## Coverage',
    '',
    '| Requirement | Requested analysis | Status | Basis |',
    '| --- | --- | --- | --- |',
    ...rows,
  ].join('\n');
  return `${answer.trim()}\n\n${coverage}`.trim();
}
