import { matchesCanonicalTvlRequirements, type TvlObligation } from './canonicalTvlIntent.ts';
import type { ResearchRequirementInput } from './researchPlan.js';

export const TVL_REQUIREMENT_CONTRACT_POLICY='m17-r4h.4.1-v1';
type Obligation=TvlObligation;
const normalize=(s:string)=>s.trim().toLowerCase().replace(/[–—]/g,'-').replace(/\s+/g,' ').replace(/\.$/,'');
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function narrowTvlRequest(request:string){
  const match=/^what is (?:the )?(?:current |latest )?(?:tvl|total value locked) (?:of|for) ([a-z0-9][a-z0-9 -]{1,60}) on (arbitrum|base|ethereum|bnb|solana)\??$/i.exec(request.trim());
  return match?{subject:match[1]!,network:match[2]!.toLowerCase()}:null;
}

/** Compile a bounded grammar of complete clauses to typed obligations. The
 * original request fixes the subject and metric; planner text cannot widen it.
 * No substring matching, model-supplied flags, or ignored trailing qualifiers.
 * This is not general natural-language entailment. Unknown clauses fail closed. */
export function compileTvlRequirementContract(request:string,requirements:readonly ResearchRequirementInput[]){
  const canonical=matchesCanonicalTvlRequirements(request,requirements);
  if(canonical)return {policyVersion:TVL_REQUIREMENT_CONTRACT_POLICY,objective:canonical.objective,scope:canonical.scope,rows:canonical.rows.map(row=>({id:row.id,status:'recognized' as const,obligations:row.obligations})),obligations:canonical.obligations,unsupportedRequirementIds:[] as string[],eligible:true,assessment:'canonical_intent_exact_rows' as const};
  const scope=narrowTvlRequest(request);
  const rows:Array<{id:string;obligations:Obligation[];status:'recognized'|'unsupported'}>=[];
  const seen=new Set<string>();
  for(const r of requirements){
    const obligations=new Set<Obligation>();
    const text=normalize(r.text);
    let supported=!!scope&&!r.appliesTo?.length&&!seen.has(r.id)&&text.length<=1000;
    seen.add(r.id);
    if(scope&&supported){
      const subject=escape(normalize(scope.subject)), network=escape(scope.network),family=escape(normalize(scope.subject).split(' ')[0]!);
      const pair=`${subject} on ${network}`;
      const matches=(pattern:string,value=text)=>new RegExp(`^(?:${pattern})$`).test(value);
      const add=(...atoms:Obligation[])=>atoms.forEach(a=>obligations.add(a));
      const broader=`(?:${family}-wide|other-version|cross-chain)`;
      const noSub=`(?:do not substitute )${broader}(?:, ${broader})*(?:,? or ${broader})? tvl`;
      const scopeOnly=`(?:identify ${pair} specifically|verify that the figure is scoped to ${pair}(?: rather than (?:a broader figure|cross-chain tvl))?)`;
      // A compound scope guard is only accepted when both sides are understood.
      if(matches(scopeOnly)){add('exact_scope');if(text.includes(' rather than '))add('no_broader_substitution');}
      else if(matches(`${scopeOnly}; ${noSub}`))add('exact_scope','no_broader_substitution');
      else if(matches(noSub))add('no_broader_substitution');
      else if(matches(`(?:report|identify|provide|state) (?:the )?(?:(?:latest available|current) )?(?:tvl|total value locked) (?:for|of) ${pair}(?:, (?:not|rather than) ${family}-wide or cross-chain tvl)?`)){
        add('amount_usd','exact_scope');if(text.includes(', '))add('no_broader_substitution');
      }else if(matches('(?:report|provide|state) (?:the )?(?:(?:latest available|current) )?(?:tvl|total value locked)(?: (?:amount|value))?(?: in usd| and (?:its )?(?:currency|unit)|, its currency, observation time, and attributed source| with source(?: and observation time)?)?')){
        add('amount_usd');if(/\bsource\b/.test(text))add('source_attribution');if(text.includes('observation time'))add('retrieval_time_or_unknown_measurement_time');
      }else if(matches('(?:give|provide|state) (?:the )?(?:observation time(?: or date)?|retrieval time) (?:and (?:identify )?(?:the )?source(?: of the figure| for the reported value)?)|(?:provide|state) (?:the )?source and (?:retrieval timestamp|observation time)'))add('source_attribution','retrieval_time_or_unknown_measurement_time');
      else if(matches(`(?:state clearly if an? ${subject}-specific ${network} figure cannot be verified|if a current ${network}-specific ${subject} figure cannot be verified, state that limitation rather than substituting another tvl figure|if the available data cannot distinguish ${pair}, state that limitation rather than reporting a broader figure as the answer)`)){add('conditional_disclosure');if(text.includes(' rather than '))add('no_broader_substitution');}
      else if(matches('do not execute transactions'))add('read_only');
      else supported=false;
    }
    rows.push({id:r.id,status:supported?'recognized':'unsupported',obligations:supported?[...obligations]:[]});
  }
  const obligations=[...new Set(rows.flatMap(r=>r.obligations))];
  const unsupportedRequirementIds=rows.filter(r=>r.status==='unsupported').map(r=>r.id);
  const eligible=!!scope&&rows.length>0&&unsupportedRequirementIds.length===0&&obligations.includes('amount_usd');
  return {policyVersion:TVL_REQUIREMENT_CONTRACT_POLICY,objective:scope?'retrieve_current_protocol_tvl' as const:null,scope,rows,obligations,unsupportedRequirementIds,eligible,assessment:'bounded_clause_grammar_not_semantic_entailment' as const};
}
