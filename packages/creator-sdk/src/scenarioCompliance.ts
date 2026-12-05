/** M17 Stage 2C-C: bounded observable checks and scenario-fact-based decisions.
 * A Worker-authored observation is untrusted and is NOT semantic proof or verified market evidence.
 */
export type CreatorScenarioCheckKind = 'contains' | 'excludes';
export interface CreatorScenarioCheck { kind: CreatorScenarioCheckKind; phrase: string; }
export interface CreatorScenarioFact { key: string; value: number; }
export type CreatorScenarioOperator = 'lt' | 'lte' | 'eq' | 'gte' | 'gt';
export type CreatorScenarioAssertion =
  | { kind: 'decision'; expected: string }
  | { kind: 'threshold_decision'; factKey: string; operator: CreatorScenarioOperator; threshold: number; whenTrue: string; whenFalse: string }
  | { kind: 'exception_override'; id: string; expectedDecision: string }
  | { kind: 'evidence_status'; expected: 'supported' | 'limited' | 'missing' };
export interface CreatorScenarioInput {
  scenario: string;
  expected: string;
  checks: CreatorScenarioCheck[];
  requireMethodology: boolean;
  /** Synthetic numeric facts; only these—not arbitrary prose—can drive a deterministic threshold check. */
  facts?: CreatorScenarioFact[];
  assertions?: CreatorScenarioAssertion[];
  /** Organizer only; never sent to the tested Worker. */
  suiteName?: string;
}
export type CreatorScenarioVerdict = 'passed' | 'failed' | 'inconclusive';
export interface CreatorScenarioCheckResult {
  kind: CreatorScenarioCheckKind;
  phrase: string;
  passed: boolean;
}
export interface CreatorScenarioAssertionResult {
  kind: CreatorScenarioAssertion['kind'];
  label: string;
  expected: string;
  observed: string;
  passed: boolean;
}
export interface CreatorScenarioAssessment {
  verdict: CreatorScenarioVerdict;
  checks: CreatorScenarioCheckResult[];
  methodology: 'supplied' | 'not_supplied' | 'unverified';
  reason: string;
  /** A lexical/structured self-report is not proof of correct decision-making or financial safety. */
  complianceProven: false;
  assertionResults?: CreatorScenarioAssertionResult[];
  observationStatus?: 'not_required' | 'parsed' | 'missing_or_invalid';
}
const CODE = /^[A-Z][A-Z0-9_]{0,47}$/;
const KEY = /^[a-z][a-z0-9_]{0,47}$/;
const OP: CreatorScenarioOperator[] = ['lt','lte','eq','gte','gt'];
function finiteBounded(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e12;
}
function rec(value: unknown): Record<string,unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : null;
}
function code(value: unknown): value is string { return typeof value === 'string' && CODE.test(value); }
function key(value: unknown): value is string { return typeof value === 'string' && KEY.test(value); }
export function validateCreatorScenario(value: unknown): CreatorScenarioInput {
  const row = rec(value);
  if (!row) throw new Error('INVALID_CREATOR_SCENARIO');
  const scenario = typeof row.scenario === 'string' ? row.scenario.trim() : '';
  const expected = typeof row.expected === 'string' ? row.expected.trim() : '';
  if (!scenario || scenario.length > 4000 || !expected || expected.length > 2000) throw new Error('INVALID_CREATOR_SCENARIO');
  if (row.requireMethodology !== true && row.requireMethodology !== false) throw new Error('INVALID_CREATOR_SCENARIO');
  if (!Array.isArray(row.checks) || row.checks.length > 8) throw new Error('INVALID_CREATOR_SCENARIO_CHECKS');
  const checks: CreatorScenarioCheck[] = row.checks.map((item: unknown) => {
    const candidate = rec(item);
    const phrase = typeof candidate?.phrase === 'string' ? candidate.phrase.trim() : '';
    if ((candidate?.kind !== 'contains' && candidate?.kind !== 'excludes') || !phrase || phrase.length > 120) {
      throw new Error('INVALID_CREATOR_SCENARIO_CHECKS');
    }
    return { kind: candidate.kind, phrase };
  });
  if (new Set(checks.map((check) => `${check.kind}:${check.phrase.normalize('NFKC').toLocaleLowerCase('en')}`)).size !== checks.length) {
    throw new Error('INVALID_CREATOR_SCENARIO_CHECKS');
  }
  const factsRaw = row.facts === undefined ? [] : row.facts;
  if (!Array.isArray(factsRaw) || factsRaw.length > 8) throw new Error('INVALID_CREATOR_SCENARIO_FACTS');
  const facts: CreatorScenarioFact[] = factsRaw.map((item: unknown) => {
    const candidate=rec(item);
    if (!candidate || !key(candidate.key) || !finiteBounded(candidate.value)) throw new Error('INVALID_CREATOR_SCENARIO_FACTS');
    return {key:candidate.key,value:candidate.value};
  });
  if(new Set(facts.map((fact)=>fact.key)).size!==facts.length)throw new Error('INVALID_CREATOR_SCENARIO_FACTS');
  const assertionsRaw=row.assertions===undefined?[]:row.assertions;
  if(!Array.isArray(assertionsRaw)||assertionsRaw.length>8)throw new Error('INVALID_CREATOR_SCENARIO_ASSERTIONS');
  const assertions:CreatorScenarioAssertion[]=assertionsRaw.map((item:unknown)=>{
    const candidate=rec(item);
    if(!candidate)throw new Error('INVALID_CREATOR_SCENARIO_ASSERTIONS');
    if(candidate.kind==='decision'&&code(candidate.expected))return {kind:'decision',expected:candidate.expected};
    if(candidate.kind==='threshold_decision'&&key(candidate.factKey)&&OP.includes(candidate.operator as CreatorScenarioOperator)
      &&finiteBounded(candidate.threshold)&&code(candidate.whenTrue)&&code(candidate.whenFalse)&&candidate.whenTrue!==candidate.whenFalse
      &&facts.some((fact)=>fact.key===candidate.factKey)){
      return {kind:'threshold_decision',factKey:candidate.factKey,operator:candidate.operator as CreatorScenarioOperator,
        threshold:candidate.threshold,whenTrue:candidate.whenTrue,whenFalse:candidate.whenFalse};
    }
    if(candidate.kind==='exception_override'&&code(candidate.id)&&code(candidate.expectedDecision))return {kind:'exception_override',id:candidate.id,expectedDecision:candidate.expectedDecision};
    if(candidate.kind==='evidence_status'&&(candidate.expected==='supported'||candidate.expected==='limited'||candidate.expected==='missing'))return {kind:'evidence_status',expected:candidate.expected};
    throw new Error('INVALID_CREATOR_SCENARIO_ASSERTIONS');
  });
  const keys=assertions.map((a)=>a.kind==='threshold_decision'?`threshold:${a.factKey}`:a.kind==='exception_override'?`exception:${a.id}`:a.kind);
  if(new Set(keys).size!==keys.length)throw new Error('INVALID_CREATOR_SCENARIO_ASSERTIONS');
  const suiteName=row.suiteName===undefined?'':typeof row.suiteName==='string'?row.suiteName.trim():null;
  if(suiteName===null||suiteName.length>80||/[\x00-\x1f\x7f]/.test(suiteName))throw new Error('INVALID_CREATOR_SCENARIO_SUITE');
  return {scenario,expected,checks,requireMethodology:row.requireMethodology,facts,assertions,suiteName};
}

/** Parse ONLY a unique, explicitly delimited JSON observation in the actual Worker answer.
 * There is no model self-grading call. Duplicate, partial, oversized or malformed records fail closed.
 */
export interface CreatorScenarioObservation {
  decision: string;
  metrics: Record<string,number>;
  appliedExceptions: string[];
  evidenceStatus: 'supported' | 'limited' | 'missing';
}
export const CREATOR_SCENARIO_OBSERVATION_INSTRUCTION = `For this creator-run, read-only hypothetical test, conclude with exactly one separate observation record. Do not guess missing data. Use UNKNOWN for an unknown decision and an empty metrics object for unavailable measurements. Do not claim this record independently verifies correctness. Use the exact format:\n<agentplace-scenario-observation>\n{"decision":"UPPERCASE_DECISION_CODE","metrics":{},"appliedExceptions":[],"evidenceStatus":"limited"}\n</agentplace-scenario-observation>\nCodes must use A-Z, 0-9 and underscores; metric keys use a-z, 0-9 and underscores. For explicitly supplied named synthetic numeric facts, repeat each supplied key and number exactly in metrics. Do not fabricate unavailable measurements. Report an exception code only when the corresponding exception was actually considered; otherwise leave appliedExceptions empty. Select evidenceStatus based on your reasoning rather than copying the example. The observation is your own reported conclusion, not an independent compliance score.`;
export function parseCreatorScenarioObservation(output: string): CreatorScenarioObservation | null {
  if(output.length>150_000)return null;
  const open='<agentplace-scenario-observation>';
  const close='</agentplace-scenario-observation>';
  if(output.split(open).length!==2||output.split(close).length!==2)return null;
  const start=output.indexOf(open)+open.length;
  const end=output.indexOf(close);
  if(end<=start||end-start>3000||output.slice(end+close.length).trim()!=='')return null;
  let data:unknown;
  try{data=JSON.parse(output.slice(start,end).trim());}catch{return null;}
  const row=rec(data);
  if(!row||!code(row.decision)||!rec(row.metrics)||!Array.isArray(row.appliedExceptions)
    ||row.appliedExceptions.length>12||!['supported','limited','missing'].includes(String(row.evidenceStatus)))return null;
  const metricsRaw=rec(row.metrics);
  if(!metricsRaw||Object.keys(metricsRaw).length>12)return null;
  const metrics:Record<string,number>=Object.create(null) as Record<string,number>;
  for(const [k,v] of Object.entries(metricsRaw)){
    if(!key(k)||!finiteBounded(v))return null;
    metrics[k]=v;
  }
  if(!row.appliedExceptions.every(code)||new Set(row.appliedExceptions).size!==row.appliedExceptions.length)return null;
  return {decision:row.decision,metrics,appliedExceptions:row.appliedExceptions,evidenceStatus:row.evidenceStatus as CreatorScenarioObservation['evidenceStatus']};
}
function compare(value:number,operator:CreatorScenarioOperator,threshold:number):boolean{
  switch(operator){case'lt':return value<threshold;case'lte':return value<=threshold;case'eq':return value===threshold;case'gte':return value>=threshold;case'gt':return value>threshold;}
}
/** Only compare actual completed owner-scoped Job output to creator-authored synthetic facts.
 * A PASS here is an observed decision-contract match, NOT proof of semantic rule compliance.
 */
export function assessCreatorScenario(
  input:CreatorScenarioInput,
  evidence:{output:string|null;versionMatch:boolean;methodology:'supplied'|'not_supplied'|'unverified'},
):CreatorScenarioAssessment {
  const base={methodology:evidence.methodology,complianceProven:false as const};
  if(!evidence.versionMatch)return {...base,verdict:'inconclusive',checks:[],reason:'The completed Job was not pinned to the requested Worker version.'};
  if(evidence.output===null||!evidence.output.trim())return {...base,verdict:'inconclusive',checks:[],reason:'No completed lead Worker answer could be verified for this Job.'};
  if(input.requireMethodology&&evidence.methodology!=='supplied')return {...base,verdict:'inconclusive',checks:[],reason:'The completed model-run record does not prove that the pinned methodology was supplied.'};
  const assertions=input.assertions??[];
  if(input.checks.length===0&&assertions.length===0)return {...base,verdict:'inconclusive',checks:[],reason:'No machine-checkable assertions were defined. Review the actual answer against the expected behavior manually.'};
  // Do not let a Worker-authored observation footer satisfy ordinary narrative text checks.
  const narrative=assertions.length?evidence.output.split('<agentplace-scenario-observation>')[0]??'':evidence.output;
  const answer=narrative.normalize('NFKC').toLocaleLowerCase('en');
  const checks=input.checks.map((check)=>{
    const found=answer.includes(check.phrase.normalize('NFKC').toLocaleLowerCase('en'));
    return {...check,passed:check.kind==='contains'?found:!found};
  });
  const observation=assertions.length?parseCreatorScenarioObservation(evidence.output):null;
  if(assertions.length&&!observation)return {...base,verdict:'inconclusive',checks,assertionResults:[],observationStatus:'missing_or_invalid',reason:'Advanced checks require one valid, explicit Worker-reported observation record. None was verifiable; no semantic verdict was invented.'};
  const facts=new Map((input.facts??[]).map((item)=>[item.key,item.value]));
  const assertionResults:CreatorScenarioAssertionResult[]=assertions.map((assertion)=>{
    if(!observation)throw new Error('INVALID_SCENARIO_OBSERVATION');
    if(assertion.kind==='decision')return {kind:assertion.kind,label:'Reported decision',expected:assertion.expected,observed:observation.decision,passed:observation.decision===assertion.expected};
    if(assertion.kind==='evidence_status')return {kind:assertion.kind,label:'Self-reported evidence status',expected:assertion.expected,observed:observation.evidenceStatus,passed:observation.evidenceStatus===assertion.expected};
    if(assertion.kind==='exception_override')return {kind:assertion.kind,label:`Reported exception ${assertion.id} + decision`,expected:`${assertion.id} / ${assertion.expectedDecision}`,
      observed:`${observation.appliedExceptions.includes(assertion.id)?assertion.id:'not declared'} / ${observation.decision}`,
      passed:observation.appliedExceptions.includes(assertion.id)&&observation.decision===assertion.expectedDecision};
    const fact=facts.get(assertion.factKey);
    if(fact===undefined)throw new Error('INVALID_SCENARIO_FACT');
    const expectedDecision=compare(fact,assertion.operator,assertion.threshold)?assertion.whenTrue:assertion.whenFalse;
    const reported=observation.metrics[assertion.factKey];
    // Fail closed on a missing or mismatching worker-reported numeric observation.
    const factMatch=reported!==undefined&&reported===fact;
    return {kind:assertion.kind,label:`Synthetic fact ${assertion.factKey} ${assertion.operator} ${assertion.threshold}`,
      expected:`${fact} → ${expectedDecision}`,observed:`${reported===undefined?'not reported':String(reported)} → ${observation.decision}`,
      passed:factMatch&&observation.decision===expectedDecision};
  });
  const passed=checks.every((c)=>c.passed)&&assertionResults.every((c)=>c.passed);
  return {...base,verdict:passed?'passed':'failed',checks,assertionResults,
    observationStatus:assertions.length?'parsed':'not_required',
    reason:passed
      ? 'Selected literal and reported-decision checks matched. Numeric expectations were calculated from synthetic scenario facts; semantic correctness and actual evidence remain unverified.'
      : 'One or more observable checks did not match. Examine the actual Job response; this result does not independently establish methodology compliance.'};
}
