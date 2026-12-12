import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID, createHash } from 'node:crypto';

export type ModelProvider = 'openai' | 'gemini' | 'anthropic';
export type ModelProviderPreference = 'auto' | ModelProvider;
export type ModelRole = 'fast' | 'balanced' | 'reasoning';

export interface ModelChoice {
  provider: ModelProvider;
  model: string;
  label: string;
  role: ModelRole;
}

export interface ModelCatalog {
  defaultProvider: ModelProviderPreference;
  autoLabel: 'AgentPlace Auto';
  providers: Array<{ provider: ModelProvider; configured: boolean; models: ModelChoice[] }>;
}

export interface ModelUsage {
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd: number;
}

export interface ModelCallResult<T> {
  provider: ModelProvider;
  model: string;
  value: T;
  usage: ModelUsage;
  latencyMs: number;
  inputHash: string;
  invocationId?: string;
}

export interface ResearchSource { url: string; title: string; }
export interface ResearchResult {
  answer: string;
  sources: ResearchSource[];
  webSearchCalls?: number;
  webSearchCountBasis?: 'provider_reported'|'observed_output_items';
}

export class ModelGatewayError extends Error {
  readonly code:string;
  readonly retryable:boolean;
  constructor(code:string, message:string, retryable=true) { super(message); this.name='ModelGatewayError'; this.code=code; this.retryable=retryable; }
}

function env(name:string, fallback=''):string { return process.env[name]?.trim() || fallback; }
function hasKey(provider:ModelProvider):boolean {
  if(provider==='openai') return !!env('OPENAI_API_KEY');
  if(provider==='gemini') return !!env('GEMINI_API_KEY');
  return !!env('ANTHROPIC_API_KEY');
}

const MODEL_PROVIDERS = ['gemini','openai','anthropic'] as const;
export function isModelProviderEnabled(provider:ModelProvider):boolean {
  const allowlist=process.env.AGENTPLACE_ENABLED_MODEL_PROVIDERS;
  return allowlist===undefined||allowlist.split(',').map(value=>value.trim()).includes(provider);
}
function eligibleProvider(provider:ModelProvider):boolean { return isModelProviderEnabled(provider)&&hasKey(provider); }

function configuredModels(provider:ModelProvider):ModelChoice[] {
  const values: ModelChoice[] = provider==='openai'
    ? [
        {provider,model:env('OPENAI_MODEL_FAST','gpt-6-luna'),label:'OpenAI · Fast',role:'fast'},
        {provider,model:env('OPENAI_MODEL_BALANCED','gpt-6-sol'),label:'OpenAI · Balanced',role:'balanced'},
        {provider,model:env('OPENAI_MODEL_REASONING','gpt-6-astra'),label:'OpenAI · Reasoning',role:'reasoning'},
      ]
    : provider==='gemini'
      ? [
          {provider,model:env('GEMINI_MODEL_FAST','gemini-3.5-flash-lite'),label:'Gemini · Fast',role:'fast'},
          {provider,model:env('GEMINI_MODEL_BALANCED','gemini-3.8-flash'),label:'Gemini · Balanced',role:'balanced'},
          {provider,model:env('GEMINI_MODEL_REASONING','gemini-3.8-flash'),label:'Gemini · Reasoning',role:'reasoning'},
        ]
      : [
          {provider,model:env('ANTHROPIC_MODEL_FAST','claude-haiku-4-5-20251001'),label:'Claude · Fast',role:'fast'},
          {provider,model:env('ANTHROPIC_MODEL_BALANCED','claude-sonnet-5'),label:'Claude · Balanced',role:'balanced'},
          {provider,model:env('ANTHROPIC_MODEL_REASONING','claude-opus-5'),label:'Claude · Reasoning',role:'reasoning'},
        ];
  return values;
}

export function getModelCatalog():ModelCatalog {
  const raw=env('AGENTPLACE_DEFAULT_MODEL_PROVIDER','auto');
  const defaultProvider:ModelProviderPreference = raw==='openai'||raw==='gemini'||raw==='anthropic'?raw:'auto';
  return {
    defaultProvider, autoLabel:'AgentPlace Auto',
    providers:MODEL_PROVIDERS.map((provider)=>({provider,configured:eligibleProvider(provider),models:configuredModels(provider).filter((item,index,all)=>all.findIndex(candidate=>candidate.model===item.model)===index)})),
  };
}

export function orderedModelProviders(preference:ModelProviderPreference):ModelProvider[] {
  if(preference!=='auto') {
    if(!eligibleProvider(preference))throw new ModelGatewayError('provider_not_configured',`${preference} is not enabled and configured for AgentPlace.`,false);
    return [preference];
  }
  const preferred=env('AGENTPLACE_DEFAULT_MODEL_PROVIDER','gemini');
  const providers=MODEL_PROVIDERS.filter(eligibleProvider);
  return [...providers].sort((a,b)=>Number(b===preferred)-Number(a===preferred));
}
/** Rank equivalent structured fallback roles only with complete, versioned
 * token tariffs. This synthetic workload is a ranking hint, not a cost quote. */
function rankedStructuredProviders(preference:ModelProviderPreference,role:ModelRole):ModelProvider[]{
  const ordered=orderedModelProviders(preference);
  if(ordered.length<3)return ordered;
  let pricing:Record<string,unknown>={};
  try{pricing=object(JSON.parse(env('AI_MODEL_PRICING_JSON','{}')));}catch{return ordered;}
  if(!diagnosticId(pricing.version))return ordered;
  const score=(provider:ModelProvider):number|undefined=>{
    const entry=object(object(pricing.models)[`${provider}/${selectModel(provider,undefined,role==='fast'?'balanced':role)}`]);
    const input=num(entry.inputPerMillion),output=num(entry.outputPerMillion);
    return input!==undefined&&output!==undefined&&input>=0&&output>=0?4000*input+1000*output:undefined;
  };
  const [first,...alternates]=ordered;
  if(!alternates.every(provider=>score(provider)!==undefined))return ordered;
  return [first!,...alternates.sort((a,b)=>score(a)!-score(b)!)];
}
function chooseProvider(preference:ModelProviderPreference):ModelProvider {
  const provider=orderedModelProviders(preference)[0];
  if(!provider)throw new ModelGatewayError('no_provider_configured','No enabled AgentPlace model provider is configured.',false);
  return provider;
}

/** Local capability policy, not a claim about remote account entitlements.
 * Keep fast restricted to explicitly supported standalone educational intent. */
export interface ManagerRoutingInput {
  request:string; preference:ModelProviderPreference; fresh:boolean; hasBoundContext:boolean;
  boundReasons?:readonly string[]; recentMessageCount?:number; userMessageCount?:number;
  // Actual prior user dialogue is inspected locally; never written to routing diagnostics.
  priorMessages?:readonly {role:string;content:string}[];
  historyWindowComplete?:boolean;
}
export function managerRoutingConfiguration(){
  const safeModel=(role:ModelRole)=>routingModelId(selectModel('openai',undefined,role));
  const configuredDefault=env('AGENTPLACE_DEFAULT_MODEL_PROVIDER','gemini');
  return {policyVersion:'m17-r4ab',fastEnabled:env('AGENTPLACE_FAST_MANAGER_ENABLED')==='true',
    defaultProvider:MODEL_PROVIDERS.find(provider=>provider===configuredDefault)??'auto',
    providers:MODEL_PROVIDERS.map(provider=>({provider,enabled:isModelProviderEnabled(provider),configured:hasKey(provider)})),
    eligibleProviders:orderedModelProviders('auto'),fastModel:safeModel('fast'),balancedModel:safeModel('balanced'),reasoningModel:safeModel('reasoning'),
    fastProfile:'compact-standalone-education',balancedProfile:'full-manager-planning',reasoningProfile:'explicit-stronger-reasoning'};
}
export function managerRoutingDecision(args:ManagerRoutingInput){
  const configuration=managerRoutingConfiguration();
  const request=args.request.trim().toLowerCase().replace(/\s+/g,' ').replace(/[?.!]+$/,'');
  const subject='(?:bitcoin|ethereum|a blockchain|blockchain|a stablecoin|stablecoins|a smart contract|smart contracts|aave|uniswap|proof of stake|proof of work)';
  const simple=new RegExp(`^(?:(?:what is|what are|explain) ${subject}|how does (?:bitcoin|ethereum|aave|uniswap|a blockchain|proof of stake|proof of work) work|what is bitcoin,? and why does (?:it|bitcoin) have a limited supply|what is aave and how does its lending protocol work)$`);
  const educational=request.length<=160&&simple.test(request);
  // A standalone question names its own subject and does not ask for live
  // evidence, advice or work. Prior dialogue alone is not a dependency. Be
  // conservative if the available user history is incomplete or contains instructions
  // that might govern the answer (including preferences for language/format).
  const priorInstruction=!!args.priorMessages?.some(message=>message.role==='user'&&
    /\b(?:always|never|from now|going forward|for the rest|for every|all (?:future|subsequent)|remember|keep in mind|my preference|i prefer|(?:answer|respond|reply|explain|write|speak) (?:only|always|in|using|with|like|as)|keep (?:it|your answers|responses)|use (?:only|the same|simple|plain|short|brief|english|french|spanish|hausa|yoruba)|in (?:english|french|spanish|hausa|yoruba|bullet points|one sentence)|do not|don't)\b/i.test(message.content));
  const historyAssessed=args.fresh||(args.priorMessages!==undefined&&args.historyWindowComplete===true);
  const contextIndependent=educational&&historyAssessed&&!priorInstruction;
  const blockers:string[]=[];
  if(!configuration.fastEnabled)blockers.push('fast_feature_disabled');
  if(args.preference!=='auto')blockers.push('explicit_provider');
  if(!args.fresh&&!contextIndependent)blockers.push('conversation_not_fresh');
  if(priorInstruction)blockers.push('prior_instruction_context');
  if(args.hasBoundContext)blockers.push('bound_context');
  if(configuration.eligibleProviders[0]!=='openai')blockers.push('openai_not_primary_eligible');
  if(!educational)blockers.push('outside_educational_policy');
  if(configuration.fastModel===configuration.balancedModel)blockers.push('fast_and_balanced_same_model');
  if(configuration.fastModel==='unrecognized')blockers.push('invalid_fast_model_identifier');
  const role:ModelRole=blockers.length?'balanced':'fast';
  return {role,classification:educational?'standalone_education':'full_planning_required',blockers,preference:args.preference,
    fresh:args.fresh,hasBoundContext:args.hasBoundContext,boundReasons:[...(args.boundReasons??[])],
    contextDependency:contextIndependent?'standalone':'contextual_or_unverified',
    contextProfile:role==='fast'?'compact_education':'full_manager_planning',historyAssessed,priorInstruction,
    recentMessageCount:args.recentMessageCount??null,userMessageCount:args.userMessageCount??null,configuration};
}
export function managerModelRole(args:ManagerRoutingInput):ModelRole {return managerRoutingDecision(args).role;}

function selectModel(provider:ModelProvider, requested:string|undefined, role:ModelRole):string {
  if (requested?.trim()) return requested.trim();
  return configuredModels(provider).find((x)=>x.role===role)?.model ?? configuredModels(provider)[0]!.model;
}

function timeoutMs():number { return Math.max(5_000,Number.parseInt(env('AI_MODEL_TIMEOUT_MS','90000'),10)||90_000); }
function maxOutputTokens():number { return Math.max(128,Number.parseInt(env('AI_MAX_OUTPUT_TOKENS','2500'),10)||2500); }
// Research needs space for reasoning, tool calls and the visible report. Keep
// its ceiling independent of ordinary planning and never silently escalate it.
function boundedInteger(name:string, fallback:number, min:number, max:number):number {
  const value=Number(env(name,String(fallback)));
  return Number.isInteger(value)?Math.max(min,Math.min(max,value)):fallback;
}
function openAIResearchBudget():{outputTokens:number;toolCalls:number} {
  return {outputTokens:boundedInteger('OPENAI_RESEARCH_MAX_OUTPUT_TOKENS',8000,128,16000),
    toolCalls:boundedInteger('OPENAI_RESEARCH_MAX_TOOL_CALLS',4,1,8)};
}
export class IncompleteResearchError extends ModelGatewayError {
  readonly run:Omit<ModelCallResult<never>,'value'>;
  readonly reason:string;
  readonly outputLimit:number|undefined;
  readonly reasoningTokens:number|undefined;
  readonly webSearchCalls:number|undefined;
  readonly responseId:string|undefined;
  constructor(run:Omit<ModelCallResult<never>,'value'>, reason:string,
    outputLimit:number|undefined, reasoningTokens:number|undefined,
    webSearchCalls:number|undefined, responseId:string|undefined) {
    super('research_output_truncated',`research_output_truncated; provider=${run.provider}; model=${run.model}; operation=web-research; reason=${reason}; output_limit=${outputLimit??'unknown'}; output_tokens=${run.usage.outputTokens??'unknown'}; reasoning_tokens=${reasoningTokens??'unknown'}; web_search_calls=${webSearchCalls??'unknown'}${responseId?`; response_id=${responseId}`:''}. Partial output was not published as a complete report.`,false);
    this.run=run; this.reason=reason; this.outputLimit=outputLimit; this.reasoningTokens=reasoningTokens;
    this.webSearchCalls=webSearchCalls; this.responseId=responseId;
  }
}

/** Keep only safe diagnostic identifiers, never raw provider bodies or credentials. */
function diagnosticId(value:unknown):string|undefined {
  return typeof value==='string' && /^[a-zA-Z0-9_.:-]{1,160}$/.test(value) ? value : undefined;
}
export function providerResponseError(status:number, body:unknown, context:string, requestId?:string):ModelGatewayError {
  const root=object(body); const detail=object(root.error);
  const code=diagnosticId(detail.code); const type=diagnosticId(detail.type);
  const providerMessage=str(detail.message)??'';
  const billing=code==='credit_balance_exhausted'||code==='insufficient_quota'||type==='insufficient_quota'||
    (type==='invalid_request_error'&&/credit balance is too low/i.test(providerMessage));
  const failureCode=billing?'provider_billing_unavailable':`provider_http_${status}`;
  const retryable=!billing&&![400,401,403,404,422].includes(status);
  const id=diagnosticId(requestId)??diagnosticId(root.request_id);
  return new ModelGatewayError(failureCode,
    `${failureCode}; ${context}; http=${status}${code?`; code=${code}`:''}${type?`; type=${type}`:''}${id?`; request_id=${id}`:''}`,retryable);
}
/** Provider failover is allowed only for availability failures or an exhausted
 * generation budget, never a content filter, bad schema or metering failure. */
export function canFallbackModelProvider(error:unknown):boolean {
  if(error instanceof IncompleteResearchError)return error.reason==='max_output_tokens';
  return error instanceof ModelGatewayError&&/^(provider_billing_unavailable|provider_cooldown|provider_not_configured|provider_http_(401|404|429|5[0-9]{2})|provider_timeout|provider_error)$/.test(error.code);
}
export function isTerminalModelFailure(error:unknown):boolean {
  return error instanceof ModelGatewayError && !error.retryable;
}

/** R2 records provider invocations separately from application-level model runs.
 * Only sanitized numeric usage and identifiers leave the gateway. */
export interface InvocationMeter {
  checkAvailability?(provider:ModelProvider,model:string):Promise<{reason:string;retryAt:string;scope:'provider'|'model'}|null>;
  start(record:{id:string;provider:ModelProvider;model:string;operation:string;inputHash:string}):Promise<void>;
  finish(record:{id:string;status:'completed'|'failed'|'incomplete';latencyMs:number;usage:Record<string,unknown>;estimatedCostUsd:number|null;estimateStatus:'estimated'|'partial'|'unknown';pricing:Record<string,unknown>;errorCode:string|null;requestId:string|null;responseId:string|null;httpStatus:number|null;reportedModel:string|null}):Promise<void>;
}
interface MeterObservation { payload?:unknown; requestId?:string; httpStatus?:number; }
const invocationObservation=new AsyncLocalStorage<MeterObservation>();
function count(value:unknown):number|undefined { return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:undefined; }
export function invocationUsage(provider:ModelProvider,payload:unknown,research:boolean):Record<string,unknown> {
  const root=object(payload), u=object(root.usage??root.usage_metadata??root.usageMetadata);
  const out:Record<string,unknown>={};
  const set=(key:string,value:unknown)=>{const n=count(value);if(n!==undefined)out[key]=n;};
  if(provider==='openai'){
    const input=object(u.input_tokens_details), output=object(u.output_tokens_details);
    set('inputTokens',u.input_tokens);set('outputTokens',u.output_tokens);
    set('cachedInputTokens',input.cached_tokens);set('cacheWriteTokens',input.cache_write_tokens);
    const writes=object(input.cache_write_tokens_details);
    set('cacheWrite30mTokens',writes.ttl_30m_tokens);set('cacheWrite12hTokens',writes.ttl_12h_tokens);
    set('reasoningTokens',output.reasoning_tokens);
    const billed=count(object(object(root.tool_usage).web_search).num_requests);
    if(billed!==undefined){set('webSearchCalls',billed);out.webSearchCountBasis='provider_reported';}
    else if(Array.isArray(root.output)){set('webSearchCalls',array(root.output).filter(x=>object(x).type==='web_search_call').length);out.webSearchCountBasis='observed_output_items';}
  }else if(provider==='anthropic'){
    const base=count(u.input_tokens), cached=count(u.cache_read_input_tokens), written=count(u.cache_creation_input_tokens);
    set('uncachedInputTokens',base);set('cachedInputTokens',cached);set('cacheWriteTokens',written);
    if(base!==undefined)set('inputTokens',base+(cached??0)+(written??0));
    set('outputTokens',u.output_tokens);const creation=object(u.cache_creation);
    set('cacheWrite5mTokens',creation.ephemeral_5m_input_tokens);set('cacheWrite1hTokens',creation.ephemeral_1h_input_tokens);
    const tools=object(u.server_tool_use);set('webSearchCalls',tools.web_search_requests);set('webFetchCalls',tools.web_fetch_requests);
    if(out.webSearchCalls!==undefined)out.webSearchCountBasis='provider_reported';
  }else{
    set('inputTokens',u.total_input_tokens??u.prompt_token_count??u.promptTokenCount??u.input_tokens);
    set('outputTokens',u.total_output_tokens??u.candidates_token_count??u.candidatesTokenCount??u.output_tokens);
    set('cachedInputTokens',u.total_cached_tokens??u.cachedContentTokenCount);
    set('reasoningTokens',u.total_thought_tokens??u.thoughtsTokenCount);
    set('toolUseTokens',u.total_tool_use_tokens??u.toolUsePromptTokenCount);
    // Grounded responses do not necessarily reveal the billable query count.
    set('webSearchCalls',object(u.tool_usage).google_search_requests);
    if(out.webSearchCalls!==undefined)out.webSearchCountBasis='provider_reported';
  }
  if(!research&&out.webSearchCalls===undefined&&Object.keys(u).length>0){out.webSearchCalls=0;out.webSearchCountBasis='no_search_requested';}
  return out;
}
/** Exact model rates must be explicitly configured. Legacy provider-wide rates
 * are useful only as a labeled partial estimate, never as a reconciled bill. */
export function estimateInvocation(provider:ModelProvider,model:string,usage:Record<string,unknown>,research:boolean):{estimatedCostUsd:number|null;estimateStatus:'estimated'|'partial'|'unknown';pricing:Record<string,unknown>} {
  let config:Record<string,unknown>={};try{config=object(JSON.parse(env('AI_MODEL_PRICING_JSON','{}')));}catch{/* Unknown pricing, never zero by default. */}
  const version=diagnosticId(config.version), exact=object(object(config.models)[`${provider}/${model}`]);
  const rate=(key:string):number|undefined=>{const n=version?exact[key]:undefined;return typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1_000_000?n:undefined;};
  const legacy=(suffix:string):number|undefined=>{const v=Number(env(`${provider.toUpperCase()}_${suffix}`,'0'));return Number.isFinite(v)&&v>0&&v<=1_000_000?v:undefined;};
  const hasExact=!!version&&Object.keys(exact).length>0;
  const inputRate=hasExact?rate('inputPerMillion'):legacy('INPUT_USD_PER_MILLION');
  const outputRate=hasExact?rate('outputPerMillion'):legacy('OUTPUT_USD_PER_MILLION');
  const pricing:Record<string,unknown>={basis:hasExact?'exact_model_config':'legacy_provider_or_missing',version:hasExact?version:null,provider,model};
  let total=0,known=0,missing=!hasExact;
  const add=(key:string,n:number|undefined,r:number|undefined,divisor=1_000_000)=>{if(n===0)return;if(n===undefined||r===undefined){missing=true;return;}total+=n*r/divisor;known++;pricing[key]=r;};
  const input=count(usage.inputTokens), output=count(usage.outputTokens), cached=count(usage.cachedInputTokens), written=count(usage.cacheWriteTokens);
  if(provider==='anthropic'){
    add('inputPerMillion',count(usage.uncachedInputTokens),inputRate);
    add('cachedInputPerMillion',cached,hasExact?rate('cachedInputPerMillion'):undefined);
    const w5=count(usage.cacheWrite5mTokens),w1=count(usage.cacheWrite1hTokens);
    if(written===0){}else if(written!==undefined&&w5!==undefined&&w1!==undefined&&w5+w1===written){add('cacheWrite5mPerMillion',w5,rate('cacheWrite5mPerMillion'));add('cacheWrite1hPerMillion',w1,rate('cacheWrite1hPerMillion'));}else missing=true;
  }else{
    if(input!==undefined&&cached!==undefined&&cached<=input){
      // OpenAI cache-write tokens may use a separate rate. Avoid counting them twice.
      const write30=count(usage.cacheWrite30mTokens),write12=count(usage.cacheWrite12hTokens);
      const writes=provider==='openai'?(written??0):0;
      if(writes>input-cached){missing=true;}else{
        add('inputPerMillion',input-cached-writes,inputRate);add('cachedInputPerMillion',cached,rate('cachedInputPerMillion'));
        if(writes>0){if(write30!==undefined&&write12!==undefined&&write30+write12===writes){add('cacheWrite30mPerMillion',write30,rate('cacheWrite30mPerMillion'));add('cacheWrite12hPerMillion',write12,rate('cacheWrite12hPerMillion'));}else missing=true;}
      }
    }else {add('inputPerMillion',input,inputRate);missing=true;}
    if(provider==='gemini')add('toolInputPerMillion',count(usage.toolUseTokens),inputRate);
  }
  add('outputPerMillion',output,outputRate);
  // OpenAI reasoning is included in output; Gemini reports thoughts separately.
  if(provider==='gemini')add('reasoningPerMillion',count(usage.reasoningTokens),outputRate);
  if(research){add('webSearchPerCall',count(usage.webSearchCalls),rate('webSearchPerCall'),1);if(usage.webSearchCountBasis!=='provider_reported')missing=true;
    // Search content/grounding charges and other native tools can differ by model.
    // Do not claim completeness without an operator-verified tariff declaration.
    if(exact.researchTariffComplete!==true)missing=true;
    if(provider==='anthropic'&&count(usage.webFetchCalls)!==undefined)add('webFetchPerCall',count(usage.webFetchCalls),rate('webFetchPerCall'),1);
  }
  if(input===undefined||output===undefined)missing=true;
  if(!Number.isFinite(total)||total>=1e10)return {estimatedCostUsd:null,estimateStatus:'unknown',pricing};
  return {estimatedCostUsd:known>0?Math.round(total*1e8)/1e8:(!missing&&input===0&&output===0?0:null),estimateStatus:known>0?(missing?'partial':'estimated'):(!missing&&input===0&&output===0?'estimated':'unknown'),pricing};
}
async function meteredCall<T>(meter:InvocationMeter|undefined,provider:ModelProvider,model:string,operation:string,inputHash:string,call:()=>Promise<ModelCallResult<T>>):Promise<ModelCallResult<T>>{
  if(!meter)return call(); // Pure gateway consumers/tests may opt out; both deployed call sites supply a meter.
  if(meter.checkAvailability){
    let blocked:Awaited<ReturnType<NonNullable<InvocationMeter['checkAvailability']>>>;
    try{blocked=await meter.checkAvailability(provider,model);}catch{throw new ModelGatewayError('metering_health_failed','Intelligence usage ledger is unavailable; no provider request was sent.',false);}
    if(blocked)throw new ModelGatewayError('provider_cooldown',`provider_cooldown; provider=${provider}; model=${model}; scope=${blocked.scope}; reason=${blocked.reason}; retry_at=${blocked.retryAt}`,false);
  }
  const id=`mi_${randomUUID()}`,started=Date.now(),observation:MeterObservation={};
  try{await meter.start({id,provider,model,operation,inputHash});}catch{throw new ModelGatewayError('metering_start_failed','Intelligence usage ledger unavailable; no provider request was sent.',false);}
  let result:ModelCallResult<T>|undefined;let failure:unknown;
  try{result=await invocationObservation.run(observation,call);}catch(error){failure=error;}
  const payload=object(observation.payload),reportedModel=diagnosticId(payload.model)??null;
  const usage=invocationUsage(provider,observation.payload,operation==='web-research');
  const cost=estimateInvocation(provider,reportedModel??model,usage,operation==='web-research');
  const incomplete=failure instanceof IncompleteResearchError||(failure instanceof ModelGatewayError&&failure.code==='structured_output_incomplete')||payload.status==='incomplete'||payload.stop_reason==='max_tokens';
  try{await meter.finish({id,status:incomplete?'incomplete':result?'completed':'failed',latencyMs:Date.now()-started,usage,...cost,
    errorCode:failure instanceof ModelGatewayError?failure.code:failure?'unclassified_gateway_failure':null,
    requestId:observation.requestId??diagnosticId(payload.request_id)??null,responseId:diagnosticId(payload.id)??null,httpStatus:observation.httpStatus??null,reportedModel});}
  catch{throw new ModelGatewayError('metering_finalize_failed','Provider invocation was recorded but its final usage needs reconciliation. No automatic replay.',false);}
  if(failure){if(failure instanceof IncompleteResearchError)failure.run.invocationId=id;throw failure;}
  if(!result)throw new ModelGatewayError('metering_missing_result','No model result was returned.',false);
  return {...result,invocationId:id};
}

async function fetchJson(url:string, init:RequestInit):Promise<unknown> {
  const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),timeoutMs());
  const provider=url.includes('api.openai.com')?'openai':url.includes('api.anthropic.com')?'anthropic':'gemini';
  const request=object(JSON.parse(String(init.body??'{}')));
  const format=object(object(request.text).format);
  const operation=diagnosticId(format.name)??(array(request.tools).length?'web-research':'structured');
  const context=`provider=${provider}; model=${diagnosticId(request.model)??'unknown'}; operation=${operation}`;
  try {
    const response=await fetch(url,{...init,signal:controller.signal});
    const observation=invocationObservation.getStore();
    if(observation){observation.httpStatus=response.status;const id=diagnosticId(response.headers.get('x-request-id')??response.headers.get('request-id'));if(id)observation.requestId=id;}
    const text=await response.text();
    if(!response.ok) {
      let body:unknown={}; try{body=JSON.parse(text);}catch{/* Non-JSON responses are not safe diagnostic text. */}
      if(observation)observation.payload=body;
      throw providerResponseError(response.status,body,context,response.headers.get('x-request-id')??response.headers.get('request-id')??undefined);
    }
    const payload=text ? JSON.parse(text) as unknown : {};
    if(observation)observation.payload=payload;
    return payload;
  } catch(error) {
    if(error instanceof ModelGatewayError) throw error;
    if(error instanceof Error && error.name==='AbortError') throw new ModelGatewayError('provider_timeout',`provider_timeout; ${context}`);
    throw new ModelGatewayError('provider_error',`provider_error; ${context}`);
  } finally { clearTimeout(timer); }
}

function object(value:unknown):Record<string,unknown> { return value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : {}; }
function array(value:unknown):unknown[] { return Array.isArray(value)?value:[]; }
function str(value:unknown):string|undefined { return typeof value==='string'?value:undefined; }
function num(value:unknown):number|undefined { return typeof value==='number'&&Number.isFinite(value)?value:undefined; }

function openAIOutputText(payload:unknown):string {
  const root=object(payload); if(typeof root.output_text==='string') return root.output_text;
  const parts:string[]=[];
  for(const item of array(root.output)) for(const content of array(object(item).content)) {
    const c=object(content); if(c.type==='output_text' && typeof c.text==='string') parts.push(c.text);
  }
  return parts.join('\n').trim();
}
function geminiOutputText(payload:unknown):string {
  const root=object(payload); if(typeof root.output_text==='string') return root.output_text;
  for(const step of array(root.steps)) for(const content of array(object(step).content)) {
    const c=object(content); if(typeof c.text==='string') return c.text;
  }
  for(const candidate of array(root.candidates)) {
    const content=object(object(candidate).content); for(const part of array(content.parts)) if(typeof object(part).text==='string') return object(part).text as string;
  }
  return '';
}
function anthropicOutputText(payload:unknown):string {
  const root=object(payload);
  const parts:string[]=[];
  for(const content of array(root.content)) {
    const c=object(content);
    if(c.type==='text' && typeof c.text==='string') parts.push(c.text);
  }
  return parts.join('\n').trim();
}

function collectSources(value:unknown, into:Map<string,string>, depth=0):void {
  if(depth>10 || value===null || value===undefined) return;
  if(Array.isArray(value)){ for(const item of value) collectSources(item,into,depth+1); return; }
  if(typeof value!=='object') return;
  const row=value as Record<string,unknown>;
  const directUrl=str(row.url) ?? str(row.uri);
  if(directUrl && /^https?:\/\//i.test(directUrl)) into.set(directUrl,str(row.title)??str(row.name)??new URL(directUrl).hostname);
  if(row.web && typeof row.web==='object') {
    const web=object(row.web); const url=str(web.uri)??str(web.url); if(url && /^https?:\/\//i.test(url)) into.set(url,str(web.title)??new URL(url).hostname);
  }
  for(const child of Object.values(row)) collectSources(child,into,depth+1);
}

function usageFrom(provider:ModelProvider,payload:unknown):ModelUsage {
  const root=object(payload);
  let input:number|undefined; let output:number|undefined;
  if(provider==='openai') {
    const usage=object(root.usage); input=num(usage.input_tokens); output=num(usage.output_tokens);
  } else if(provider==='gemini') {
    const usage=object(root.usage_metadata ?? root.usageMetadata ?? root.usage);
    input=num(usage.prompt_token_count ?? usage.promptTokenCount ?? usage.input_tokens);
    output=num(usage.candidates_token_count ?? usage.candidatesTokenCount ?? usage.output_tokens);
  } else {
    const usage=object(root.usage);
    input=num(usage.input_tokens);
    output=num(usage.output_tokens);
  }
  const ratePrefix=provider==='openai'?'OPENAI':provider==='gemini'?'GEMINI':'ANTHROPIC';
  const inputRate=Number.parseFloat(env(`${ratePrefix}_INPUT_USD_PER_MILLION`,'0'))||0;
  const outputRate=Number.parseFloat(env(`${ratePrefix}_OUTPUT_USD_PER_MILLION`,'0'))||0;
  const estimatedCostUsd=((input??0)*inputRate+(output??0)*outputRate)/1_000_000;
  return { ...(input === undefined ? {} : { inputTokens: input }), ...(output === undefined ? {} : { outputTokens: output }), estimatedCostUsd };
}

async function callOpenAIStructured(model:string,system:string,user:string,schemaName:string,schema:Record<string,unknown>):Promise<unknown> {
  return fetchJson('https://api.openai.com/v1/responses',{
    method:'POST',headers:{authorization:`Bearer ${env('OPENAI_API_KEY')}`,'content-type':'application/json'},
    body:JSON.stringify({model,input:[{role:'system',content:system},{role:'user',content:user}],max_output_tokens:maxOutputTokens(),text:{format:{type:'json_schema',name:schemaName,strict:true,schema}}}),
  });
}
async function callGeminiStructured(model:string,system:string,user:string,schema:Record<string,unknown>):Promise<unknown> {
  return fetchJson('https://generativelanguage.googleapis.com/v1beta/interactions',{
    method:'POST',headers:{'x-goog-api-key':env('GEMINI_API_KEY'),'content-type':'application/json'},
    body:JSON.stringify({model,input:`SYSTEM INSTRUCTIONS:\n${system}\n\nUSER REQUEST:\n${user}`,response_format:{type:'text',mime_type:'application/json',schema}}),
  });
}
async function callAnthropicStructured(model:string,system:string,user:string,schema:Record<string,unknown>):Promise<unknown> {
  return fetchJson('https://api.anthropic.com/v1/messages',{
    method:'POST',
    headers:{'x-api-key':env('ANTHROPIC_API_KEY'),'anthropic-version':'2023-06-01','content-type':'application/json'},
    body:JSON.stringify({
      model,
      max_tokens:maxOutputTokens(),
      system,
      messages:[{role:'user',content:user}],
      output_config:{format:{type:'json_schema',schema}},
    }),
  });
}

function routingModelId(model:string):string {
  if(/^(?:sk[-_]|AIza|gh[pousr]_)/.test(model)||['OPENAI_API_KEY','GEMINI_API_KEY','ANTHROPIC_API_KEY'].some(name=>env(name)===model))return 'unrecognized';
  return diagnosticId(model)??'unrecognized';
}
export interface StructuredRoutingEvent {
  stage:'candidate'|'rejected'|'completed'; provider:ModelProvider; model:string;
  path:'primary'|'provider_fallback'|'fast_model_fallback'; errorCode?:string; invocationId?:string; cooldownScope?:'provider'|'model'; cooldownReason?:string;
}
interface StructuredArgs {
  provider?:ModelProviderPreference;model?:string;role?:ModelRole;system:string;user:string;schemaName:string;schema:Record<string,unknown>;meter?:InvocationMeter;
  beforeAttempt?:()=>Promise<void>;
  onRoutingEvent?:(event:StructuredRoutingEvent)=>Promise<void>;
  validateValue?:(value:unknown)=>boolean;
}
export async function generateStructured<T>(args:StructuredArgs):Promise<ModelCallResult<T>> {
  const preference=args.provider??'auto';
  const providers=rankedStructuredProviders(preference,args.role??'balanced');
  if(!providers.length)throw new ModelGatewayError('no_provider_configured','No enabled AgentPlace model provider is configured.',false);
  const failures:ModelGatewayError[]=[];
  const emit=async(event:StructuredRoutingEvent)=>{
    try{await args.onRoutingEvent?.({...event,model:routingModelId(event.model)});}catch{throw new ModelGatewayError('routing_diagnostics_unavailable','Routing diagnostics could not be persisted; no automatic replay.',false);}
  };
  const attempt=async(provider:ModelProvider,model:string,path:StructuredRoutingEvent['path'])=>{
    await emit({stage:'candidate',provider,model,path});
    let result:ModelCallResult<T>;
    try{await args.beforeAttempt?.();result=await generateStructuredOnce<T>(args,provider,model);}
    catch(error){
      const errorCode=error instanceof ModelGatewayError?error.code:error instanceof Error&&['AI_MAX_CALLS_PER_TASK_REACHED','AI_DAILY_COST_LIMIT_REACHED','INTELLIGENCE_TASK_LEASE_LOST'].includes(error.message)?error.message:'local_preflight_or_runtime_failure';
      const cooldownScope=error instanceof ModelGatewayError&&error.code==='provider_cooldown'?(error.message.includes('scope=provider')?'provider':'model'):undefined;
      const cooldownReason=cooldownScope&&error instanceof Error?diagnosticId(error.message.match(/; reason=([a-zA-Z0-9_.:-]+);/)?.[1]):undefined;
      await emit({stage:'rejected',provider,model,path,errorCode,...(cooldownScope?{cooldownScope}:{}),...(cooldownReason?{cooldownReason}:{})});
      throw error;
    }
    await emit({stage:'completed',provider,model,path,...(result.invocationId?{invocationId:result.invocationId}:{})});
    return result;
  };
  for(const [index,provider] of providers.entries()){
    // Only the approved OpenAI fast Manager canary may use fast automatically.
    // An alternate provider keeps balanced unless the caller explicitly chose a role.
    const role=args.role==='fast'&&preference==='auto'&&index>0?'balanced':args.role??'balanced';
    const model=selectModel(provider,args.model,role);
    try{
      return await attempt(provider,model,index===0?'primary':'provider_fallback');
    }catch(error){
      if(preference!=='auto'||args.model||!canFallbackModelProvider(error))throw error;
      if(!(error instanceof ModelGatewayError))throw error;
      failures.push(error);
      // A missing/cooling fast model may use its distinct balanced model once.
      // Never retry a provider-wide billing/authentication failure on another model.
      if(role==='fast'&&['provider_http_404','provider_http_429','provider_cooldown'].includes(error.code)&&!error.message.includes('scope=provider')){
        const balanced=selectModel(provider,undefined,'balanced');
        if(balanced!==model){
          try{return await attempt(provider,balanced,'fast_model_fallback');}
          catch(fallbackError){if(!(fallbackError instanceof ModelGatewayError)||!canFallbackModelProvider(fallbackError))throw fallbackError;failures.push(fallbackError);}
        }
      }
    }
  }
  if(failures.length===1)throw failures[0]!;
  throw new ModelGatewayError('structured_routing_failed',`structured_routing_failed; ${failures.map(error=>error.message.slice(0,400)).join(' | ')}`,!failures.every(isTerminalModelFailure));
}
async function generateStructuredOnce<T>(args:StructuredArgs,provider:ModelProvider,model:string):Promise<ModelCallResult<T>> {
  const input=`${args.system}\n${args.user}`; const inputHash=createHash('sha256').update(input).digest('hex'); const started=Date.now();
  return meteredCall(args.meter,provider,model,args.schemaName,inputHash,async()=>{
  const payload=provider==='openai'
    ? await callOpenAIStructured(model,args.system,args.user,args.schemaName,args.schema)
    : provider==='gemini'
      ? await callGeminiStructured(model,args.system,args.user,args.schema)
      : await callAnthropicStructured(model,args.system,args.user,args.schema);
  const root=object(payload);
  if(root.status==='incomplete'||root.stop_reason==='max_tokens'||array(root.candidates).some(candidate=>object(candidate).finishReason==='MAX_TOKENS'))throw new ModelGatewayError('structured_output_incomplete','Structured response stopped before completion.',false);
  const text=provider==='openai'?openAIOutputText(payload):provider==='gemini'?geminiOutputText(payload):anthropicOutputText(payload);
  if(!text) throw new ModelGatewayError('empty_model_output','Model returned no structured output.');
  let value:T; try { value=JSON.parse(text) as T; } catch { throw new ModelGatewayError('invalid_structured_output','Model returned invalid JSON.'); }
  if(args.validateValue&&!args.validateValue(value))throw new ModelGatewayError('invalid_structured_output','Model returned an invalid response for the requested output contract.',false);
  return {provider,model,value,usage:usageFrom(provider,payload),latencyMs:Date.now()-started,inputHash};
  });
}

export async function researchWithWeb(args:{provider?:ModelProviderPreference;model?:string;system:string;query:string;meter?:InvocationMeter;webSearchPolicy?:'optional_exact_tvl'}):Promise<ModelCallResult<ResearchResult>> {
  const provider=chooseProvider(args.provider??'auto'); const model=selectModel(provider,args.model,'balanced');
  const budget=provider==='openai'?openAIResearchBudget():undefined;
  const optionalSearch=provider==='openai'&&args.webSearchPolicy==='optional_exact_tvl';
  const researchSystem=budget?`${args.system}\n\nRESEARCH RESOURCE LIMIT: At most ${budget.toolCalls} web-search calls are available. Prioritize primary sources and combine closely related lookups. ${optionalSearch?'Verified, narrowly scoped structured evidence may be sufficient; do not search solely to repeat an established measurement. If any material requirement lacks evidence, use available search.':'Web search is required for this investigation.'} Reserve generation space for a complete answer, aiming for 500–800 words plus required coverage. Address every requested dimension concisely; mark unsupported claims explicitly. Do not invent findings or omit required coverage to save tokens.`:args.system;
  const inputHash=createHash('sha256').update(`${researchSystem}\n${args.query}`).digest('hex'); const started=Date.now(); let payload:unknown;
  return meteredCall(args.meter,provider,model,'web-research',inputHash,async()=>{
  if(provider==='openai') {
    if(!budget)throw new Error('OPENAI_RESEARCH_BUDGET_MISSING');
    payload=await fetchJson('https://api.openai.com/v1/responses',{
      method:'POST',headers:{authorization:`Bearer ${env('OPENAI_API_KEY')}`,'content-type':'application/json'},
      body:JSON.stringify({model,instructions:researchSystem,input:args.query,tools:[{type:'web_search'}],tool_choice:optionalSearch?'auto':'required',max_output_tokens:budget.outputTokens,max_tool_calls:budget.toolCalls}),
    });
  } else if(provider==='gemini') {
    payload=await fetchJson('https://generativelanguage.googleapis.com/v1beta/interactions',{
      method:'POST',headers:{'x-goog-api-key':env('GEMINI_API_KEY'),'content-type':'application/json'},
      body:JSON.stringify({model,input:`SYSTEM INSTRUCTIONS:\n${args.system}\n\nRESEARCH REQUEST:\n${args.query}`,tools:[{type:'google_search'}]}),
    });
  } else {
    payload=await fetchJson('https://api.anthropic.com/v1/messages',{
      method:'POST',
      headers:{'x-api-key':env('ANTHROPIC_API_KEY'),'anthropic-version':'2023-06-01','content-type':'application/json'},
      body:JSON.stringify({
        model,
        max_tokens:maxOutputTokens(),
        system:args.system,
        messages:[{role:'user',content:args.query}],
        tools:[{type:'web_search_20260318',name:'web_search',max_uses:5}],
      }),
    });
  }
  const result=object(payload);
  const truncated=provider==='openai'
    ? result.status==='incomplete'||!!object(result.incomplete_details).reason
    : provider==='anthropic'
      ? result.stop_reason==='max_tokens'
      : array(result.candidates).some((candidate)=>object(candidate).finishReason==='MAX_TOKENS');
  if(truncated) {
    const reason=provider==='openai'?diagnosticId(object(result.incomplete_details).reason)??'unknown_incomplete':'max_output_tokens';
    throw new IncompleteResearchError({provider,model,usage:usageFrom(provider,payload),latencyMs:Date.now()-started,inputHash},
      reason, budget?.outputTokens??(provider==='anthropic'?maxOutputTokens():undefined),
      provider==='openai'?num(object(object(result.usage).output_tokens_details).reasoning_tokens):undefined,
      provider==='openai'?array(result.output).filter(item=>object(item).type==='web_search_call').length:undefined,
      diagnosticId(result.id));
  }
  if(provider==='openai' && result.status && result.status!=='completed') {
    throw new ModelGatewayError('research_response_not_completed',`research_response_not_completed; provider=${provider}; model=${model}; operation=web-research; status=${diagnosticId(result.status)??'unknown'}`,false);
  }
  const answer=(provider==='openai'?openAIOutputText(payload):provider==='gemini'?geminiOutputText(payload):anthropicOutputText(payload)).trim();
  if(!answer) throw new ModelGatewayError('empty_research_output','Research provider returned no answer.');
  const found=new Map<string,string>(); collectSources(payload,found);
  const sources=[...found.entries()].slice(0,24).map(([url,title])=>({url,title}));
  const searchUsage=invocationUsage(provider,payload,true);
  const searchBasis=searchUsage.webSearchCountBasis;
  const searchCalls=count(searchUsage.webSearchCalls);
  return {provider,model,value:{answer,sources,...(searchCalls!==undefined&&(searchBasis==='provider_reported'||searchBasis==='observed_output_items')?{webSearchCalls:searchCalls,webSearchCountBasis:searchBasis}:{})},usage:usageFrom(provider,payload),latencyMs:Date.now()-started,inputHash};
  });
}

export const moduleManifest={name:'models',layer:'controlled-runtime',milestone:4,status:'active'} as const;
