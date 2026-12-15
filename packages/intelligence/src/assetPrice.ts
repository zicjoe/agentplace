import {isDeepStrictEqual} from 'node:util';
import {canonicalAssetEvidence,resolveCanonicalAsset} from './assetIdentity.ts';
import type {IntelligenceEvidence,IntelligenceSubject} from './index.js';

export const ASSET_PRICE_POLICY='m17-r5b.1-v1';
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const lower=(v:unknown)=>typeof v==='string'?v.toLowerCase():'';
const fresh=(e:IntelligenceEvidence,now:number)=>Number.isFinite(Date.parse(e.observedAt))&&Date.parse(e.observedAt)>=now-120000&&Date.parse(e.observedAt)<=Date.parse(e.fetchedAt)&&Date.parse(e.fetchedAt)<=now;
const sameTask=(e:IntelligenceEvidence,taskId:string,jobId:string)=>e.taskId===taskId&&e.jobId===jobId;

// Never interpret open-ended instructions as a deterministic request. The
// exact optional suffix is the accepted production benchmark, not a general
// parser for natural-language requirements.
export function canonicalPriceIntent(request:string){
  const match=/^what is (?:the )?(?:current |latest )?(?:usd )?price of (native usdc|usdc|usdc\.e|usdbc|bridged usdc) on (arbitrum|base)\?(?: Use contract-specific market evidence, cite the source and disclose any limitations\. Do not substitute USDC\.e or global USDC market data\.)?$/i.exec(request.trim());
  if(!match)return null;
  const subject=match[1]!,network=match[2]!.toLowerCase();
  const asset=resolveCanonicalAsset(subject,network).selected;
  if(!asset)return null;
  // The suffix excludes USDC.e; enforce the same restriction regardless of case.
  if(/do not substitute usdc\.e/i.test(request)&&asset.representation!=='issuer_native')return null;
  const rows=[{id:'R1',text:`Report the USD price of ${subject} on ${network} for the exact canonical token contract only.`},{id:'R2',text:'Attribute the contract-specific pool source and retrieval time; disclose unknown provider measurement time.'},{id:'R3',text:'Disclose pool-specific limitations and lack of independent corroboration; do not substitute broader market data or execute transactions.'}];
  return {policyVersion:ASSET_PRICE_POLICY,scope:{subject,network,assetId:asset.assetId,address:asset.address},metric:'token_price_usd' as const,authority:'read_only' as const,localPrerequisites:['token.identity.resolve'],rows};
}
export type CanonicalPriceIntent=NonNullable<ReturnType<typeof canonicalPriceIntent>>;
export function canonicalPricePlan(request:string,context:{fresh:boolean;firstAttempt:boolean;autoProvider:boolean;boundReasons:readonly string[];availableCapabilityIds:readonly string[];researcherAvailable:boolean}){
  const intent=canonicalPriceIntent(request);
  const required=['research.web.search','research.web.read','research.source.extract','token.market.read'];
  const blockers=[...(!intent?['unsupported_request_shape']:[]),...(!context.fresh?['not_fresh_conversation']:[]),...(!context.firstAttempt?['recovered_task']:[]),...(!context.autoProvider?['explicit_provider']:[]),...context.boundReasons.map(v=>`bound_${v}`),...(!context.researcherAvailable?['reference_worker_unavailable']:[]),...(![...required,'token.identity.resolve'].every(id=>context.availableCapabilityIds.includes(id))?['canonical_capability_missing']:[])];
  if(!intent||blockers.length)return {intent:null,plan:null,blockers};
  return {intent,blockers,plan:{responseMode:'job' as const,title:`${intent.scope.subject} price on ${intent.scope.network}`,goal:request,researchQuery:request,leadWorkerId:'w-researcher',supportingWorkerIds:[] as string[],researchRequirements:intent.rows.map(r=>r.text),directAnswer:'',clarifyingQuestion:'',stages:['Plan route','Gather current sources','Render or synthesize evidence','Validate research coverage'],intentDomain:'token-intelligence',requestedNetworks:[intent.scope.network],requiredCapabilities:required,optionalCapabilities:[] as string[],intelligenceSubjects:[{kind:'token' as const,query:intent.scope.subject,network:intent.scope.network,address:intent.scope.address}],capabilityGraph:[{id:'price',capabilityId:'token.market.read',dependsOn:[] as string[],purpose:'Read contract-bound base-token price after local identity resolution.'}]}};
}
export function matchesCanonicalPriceRequirements(request:string,requirements:readonly {id:string;text:string;appliesTo?:readonly unknown[]}[]){
  const intent=canonicalPriceIntent(request);
  return intent&&requirements.length===intent.rows.length&&intent.rows.every((r,i)=>requirements[i]?.id===r.id&&requirements[i]?.text===r.text&&!requirements[i]?.appliesTo?.length)?intent:null;
}

function identityMatches(e:IntelligenceEvidence,s:IntelligenceSubject,expected:ReturnType<typeof canonicalAssetEvidence>){
  return expected.status==='registry_resolved'&&e.subjectKind===s.kind&&e.subjectQuery===s.query&&e.network===expected.network&&lower(e.address)===lower(expected.address)&&isDeepStrictEqual(e.data.assetIdentity,expected);
}
/** Planning eligibility is not fulfillment. Only exact, current-registry,
 * task-owned identity rows for every requested token/stablecoin count. */
export function localAssetFulfillment(args:{taskId:string;jobId:string;subjects:readonly IntelligenceSubject[];evidence:readonly IntelligenceEvidence[];omittedSubjects:number}){
  const subjects=args.subjects.filter(s=>s.kind==='token'||s.kind==='stablecoin');
  const observations=subjects.map(s=>{
    const expected=canonicalAssetEvidence(s.query,s.network,s.address);
    const rows=args.evidence.filter(e=>sameTask(e,args.taskId,args.jobId)&&e.capabilityId==='token.identity.resolve'&&e.subjectKind===s.kind&&e.subjectQuery===s.query&&e.network===expected.network);
    const valid=rows.filter(e=>e.status==='verified'&&e.provider==='agentplace'&&e.implementationId==='agentplace-token-identity-v1'&&e.data.resolutionMethod==='canonical-registry'&&obj(e.data.requestTelemetry).outboundAttempts===0&&obj(e.data.requestTelemetry).cacheReuses===0&&e.data.network===expected.network&&e.sourceUrl===expected.sourceUrls[0]&&lower(e.data.address)===lower(expected.address)&&identityMatches(e,s,expected));
    return {subject:s.query,network:s.network??null,assetId:expected.assetId,status:valid.length===1&&rows.length===1?'locally_fulfilled':expected.status==='conflicting'?'conflicting':expected.status==='ambiguous'?'ambiguous':'not_established',evidenceIds:valid.map(e=>e.id)};
  });
  const fulfilled=subjects.length>0&&args.omittedSubjects===0&&observations.every(o=>o.status==='locally_fulfilled');
  return {policyVersion:ASSET_PRICE_POLICY,capabilityId:'token.identity.resolve',status:fulfilled?'locally_fulfilled':'not_established',observations,omittedSubjects:args.omittedSubjects};
}

/** Typed fact is about the selected provider snapshot, not an oracle, an
 * executable quote, issuer solvency or a cross-venue market measurement. */
export function verifyAssetPrice(args:{taskId:string;jobId:string;subject:IntelligenceSubject;evidence:readonly IntelligenceEvidence[];now:number;eligibleImplementationIds:readonly string[]}){
  const s=args.subject;const expected=canonicalAssetEvidence(s.query,s.network,s.address);
  const identity=localAssetFulfillment({...args,subjects:[s],omittedSubjects:0});
  const rows=args.evidence.filter(e=>sameTask(e,args.taskId,args.jobId)&&e.subjectKind===s.kind&&e.subjectQuery===s.query&&e.network===expected.network&&['token.market.read','token.liquidity.analyze'].includes(e.capabilityId));
  const valid=rows.flatMap(e=>{
    const p=obj(e.data.requestParameters),t=obj(e.data.requestTelemetry);
    const pair=lower(e.data.pairAddress),value=e.data.priceUsd,fp=e.data.snapshotFingerprint;
    if(!identityMatches(e,s,expected)||e.status!=='verified'||e.provider!=='dexscreener'||e.implementationId!==(e.capabilityId==='token.market.read'?'dexscreener-token-market-v1':'dexscreener-liquidity-v1')||!args.eligibleImplementationIds.includes(e.implementationId)||e.data.assetObservationScope!=='contract_bound_base_token_pool_observation'||p.endpoint!=='/token-pairs/v1/{chainId}/{tokenAddress}'||p.network!==expected.network||lower(p.tokenAddress)!==lower(expected.address)||lower(e.data.tokenAddress)!==lower(expected.address)||!/^0x[0-9a-f]{40}$/.test(pair)||e.sourceUrl?.toLowerCase()!==`https://dexscreener.com/${expected.network}/${pair}`||typeof value!=='number'||!Number.isFinite(value)||value<=0||value>Number.MAX_SAFE_INTEGER||typeof fp!=='string'||! /^[a-f0-9]{64}$/.test(fp)||!fresh(e,args.now)||!((t.outboundAttempts===1&&t.cacheReuses===0)||(t.outboundAttempts===0&&t.cacheReuses===1)))return [];
    // The previously accepted R5-B adapter already enforces base-token and
    // chain matching. New observations additionally record these actual fields.
    if(('observedPairNetwork' in e.data||'observedBaseTokenAddress' in e.data)&&(e.data.observedPairNetwork!==expected.network||lower(e.data.observedBaseTokenAddress)!==lower(expected.address)))return [];
    return [{e,pair,value,fp}];
  });
  const direct=valid.find(v=>obj(v.e.data.requestTelemetry).outboundAttempts===1&&v.e.capabilityId==='token.market.read');
  const conflict=valid.some(v=>direct&&(v.fp!==direct.fp||v.value!==direct.value||v.pair!==direct.pair));
  const freshIdentity=identity.observations.every(o=>o.evidenceIds.every(id=>args.evidence.some(e=>e.id===id&&sameTask(e,args.taskId,args.jobId)&&fresh(e,args.now))));
  const fact=identity.status==='locally_fulfilled'&&freshIdentity&&direct&&valid.length===rows.length&&!conflict?{
    kind:'token_price_usd' as const,assetId:expected.assetId!,subject:s.query,network:expected.network!,address:expected.address!,valueUsd:direct.value,provider:'dexscreener',sourceUrl:direct.e.sourceUrl!,pairAddress:direct.pair,observationScope:'contract_bound_base_token_pool_observation',retrievedAt:direct.e.observedAt,providerObservationTime:null,snapshotFingerprint:direct.fp,evidenceIds:[...identity.observations.flatMap(o=>o.evidenceIds),...valid.map(v=>v.e.id)],independentCorroboration:'not_established',verification:'verified_provider_snapshot',marketEvidenceId:direct.e.id}:null;
  return {policyVersion:ASSET_PRICE_POLICY,status:fact?'verified_provider_snapshot':conflict?'conflicting':'not_established',fact,identity,candidateCount:rows.length,validCount:valid.length,independentCorroboration:'not_established',assessmentScope:'structured_evidence_only',modelReportVerification:'not_performed'};
}

export function renderCanonicalPrice(intent:CanonicalPriceIntent,fact:NonNullable<ReturnType<typeof verifyAssetPrice>['fact']>){
  return `**${intent.scope.subject} on ${intent.scope.network}: $${fact.valueUsd} USD.**\n\nThis is a DexScreener provider-reported price for the selected pool, with the requested token as its base asset.\n\n- Contract: \`${fact.address}\`\n- Market source: [DexScreener pool](${fact.sourceUrl})\n- Retrieved: ${fact.retrievedAt} (UTC). Provider measurement/update time is not supplied.\n- Identity: reviewed AgentPlace registry, ${intent.scope.assetId}.\n\n**Limitations:** This observation is pool-specific, not a global price, guaranteed executable quote or independent onchain price verification. Independent corroboration is not established. No other asset or aggregate was substituted. No transaction was executed.\n\n## Coverage\n| Requirement | Result |\n|---|---|\n| R1 — exact asset price | Provider snapshot verified |\n| R2 — source and time | Retrieval time supplied; measurement time unknown |\n| R3 — scope and limitations | Disclosed |\n\nRendered from structured evidence without downstream model research; earlier Manager planning is separate.`;
}

/** A code-generated price contract and its two exact rows are necessary but
 * not sufficient: the caller supplies the existing protected-context guards.
 * This function performs no publication or model metering. */
export function assessCanonicalPriceFastPath(args:{intent:CanonicalPriceIntent|null;verification:ReturnType<typeof verifyAssetPrice>|undefined;evidence:readonly IntelligenceEvidence[];includedIds:readonly string[];contextChecks:Readonly<Record<string,boolean>>}){
  const fact=args.verification?.fact;
  const priceRow=args.evidence.find(e=>e.id===fact?.marketEvidenceId);
  const identityRow=args.evidence.find(e=>e.capabilityId==='token.identity.resolve');
  const complete=!!args.intent&&!!fact&&args.verification?.status==='verified_provider_snapshot'&&!!priceRow&&!!identityRow&&args.evidence.length===2&&fact.evidenceIds.length===2&&fact.evidenceIds.includes(identityRow.id)&&fact.evidenceIds.includes(priceRow.id)&&fact.assetId===args.intent.scope.assetId&&fact.network===args.intent.scope.network&&lower(fact.address)===lower(args.intent.scope.address)&&fact.valueUsd===priceRow.data.priceUsd&&fact.sourceUrl===priceRow.sourceUrl&&priceRow.data.observedPairNetwork===args.intent.scope.network&&lower(priceRow.data.observedBaseTokenAddress)===lower(args.intent.scope.address)&&args.evidence.every(e=>args.includedIds.includes(e.id));
  const blockers=[...Object.entries(args.contextChecks).filter(([,pass])=>!pass).map(([key])=>key),...(!complete?['exact_price_evidence_not_established']:[])];
  return {blockers,result:args.intent&&fact&&priceRow&&identityRow&&complete&&!blockers.length?{fact,priceRow,identityRow,answer:renderCanonicalPrice(args.intent,fact)}:null};
}
