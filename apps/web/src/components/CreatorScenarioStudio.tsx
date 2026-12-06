import { useEffect, useRef, useState } from 'react';
import {
  assessCreatorScenarioTest, fetchCreatorScenarioTests, startCreatorScenarioTest,
  type CreatorScenarioRecord, type CreatorScenarioCheck, type CreatorScenarioAssertion, type CreatorScenarioFact,
} from '../platform/creatorApi';

interface Props {
  workerId: string;
  prepareWorkerVersion: () => Promise<void>;
  onOpenJob: (jobId: string) => void;
  suggested?: {scenario:string;expected:string} | null;
  onAcceptSuggestion: () => void;
  disabled?:boolean;
  acquireOperation?:()=>boolean;
  releaseOperation?:()=>void;
}
function parseChecks(need:string,avoid:string):CreatorScenarioCheck[]{
  return [
    ...need.split('\n').map((phrase)=>phrase.trim()).filter(Boolean).map((phrase)=>({kind:'contains' as const,phrase})),
    ...avoid.split('\n').map((phrase)=>phrase.trim()).filter(Boolean).map((phrase)=>({kind:'excludes' as const,phrase})),
  ];
}
function readFacts(input:string):CreatorScenarioFact[]{
  if(!input.trim())return [];
  return input.split('\n').filter((line)=>line.trim()).map((line)=>{
    const match=line.trim().match(/^([a-z][a-z0-9_]{0,47})\s*=\s*(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/);
    if(!match||!match[1]||!match[2]||!Number.isFinite(Number(match[2]))||Math.abs(Number(match[2]))>1e12)throw new Error('Use one numeric scenario fact per line, e.g. liquidation_distance_pct=2.5.');
    return {key:match[1],value:Number(match[2])};
  });
}
const codeRe=/^[A-Z][A-Z0-9_]{0,47}$/;
function readCode(value:string,label:string):string{
  const trimmed=value.trim();
  if(!codeRe.test(trimmed))throw new Error(`${label} must be an uppercase code such as CRITICAL, INCONCLUSIVE, or NO_CONFIRMED_DEPEG.`);
  return trimmed;
}
export function CreatorScenarioStudio({workerId,prepareWorkerVersion,onOpenJob,suggested,onAcceptSuggestion,disabled=false,acquireOperation,releaseOperation}:Props){
  const [scenario,setScenario]=useState('');
  const [expected,setExpected]=useState('');
  const [need,setNeed]=useState('');
  const [avoid,setAvoid]=useState('');
  const [requireMethodology,setRequireMethodology]=useState(true);
  const [suiteName,setSuiteName]=useState('');
  const [advanced,setAdvanced]=useState(false);
  const [factsText,setFactsText]=useState('');
  const [decision,setDecision]=useState('');
  const [factKey,setFactKey]=useState('');
  const [threshold,setThreshold]=useState('');
  const [operator,setOperator]=useState<'lt'|'lte'|'eq'|'gte'|'gt'>('lte');
  const [whenTrue,setWhenTrue]=useState('');
  const [whenFalse,setWhenFalse]=useState('');
  const [exceptionId,setExceptionId]=useState('');
  const [exceptionDecision,setExceptionDecision]=useState('');
  const [evidenceStatus,setEvidenceStatus]=useState('');
  const [tests,setTests]=useState<CreatorScenarioRecord[]>([]);
  const [busy,setBusy]=useState(false);
  const pendingRef=useRef(false);
  const [error,setError]=useState('');
  const [jobStatus,setJobStatus]=useState('');
  const checks=parseChecks(need,avoid);
  useEffect(()=>{
    let cancelled=false;
    setTests([]);setError('');setScenario('');setExpected('');setNeed('');setAvoid('');setJobStatus('');setSuiteName('');setAdvanced(false);setFactsText('');setDecision('');setFactKey('');setThreshold('');setWhenTrue('');setWhenFalse('');setExceptionId('');setExceptionDecision('');setEvidenceStatus('');
    void fetchCreatorScenarioTests(workerId).then((items)=>{if(!cancelled)setTests(items);}).catch((err)=>{if(!cancelled)setError(err instanceof Error?err.message:'Could not load scenario history.');});
    return ()=>{cancelled=true;};
  },[workerId]);
  function makeAdvanced():{facts:CreatorScenarioFact[];assertions:CreatorScenarioAssertion[]}{
    if(!advanced)return {facts:[],assertions:[]};
    const facts=readFacts(factsText);
    const assertions:CreatorScenarioAssertion[]=[];
    if(decision.trim())assertions.push({kind:'decision',expected:readCode(decision,'Expected decision')});
    if(factKey.trim()||threshold.trim()||whenTrue.trim()||whenFalse.trim()){
      if(!facts.some((fact)=>fact.key===factKey.trim()))throw new Error('A threshold decision needs a matching numeric scenario fact (e.g. liquidation_distance_pct=2.5).');
      if(!threshold.trim()||!Number.isFinite(Number(threshold))||Math.abs(Number(threshold))>1e12)throw new Error('Provide a finite numeric threshold.');
      assertions.push({kind:'threshold_decision',factKey:factKey.trim(),operator,threshold:Number(threshold),whenTrue:readCode(whenTrue,'Decision when threshold is true'),whenFalse:readCode(whenFalse,'Decision when threshold is false')});
    }
    if(exceptionId.trim()||exceptionDecision.trim())assertions.push({kind:'exception_override',id:readCode(exceptionId,'Exception ID'),expectedDecision:readCode(exceptionDecision,'Exception decision')});
    if(evidenceStatus){if(evidenceStatus!=='supported'&&evidenceStatus!=='limited'&&evidenceStatus!=='missing')throw new Error('Choose a valid reported evidence status.');assertions.push({kind:'evidence_status',expected:evidenceStatus});}
    if(facts.length>8||assertions.length>8)throw new Error('No more than eight numeric facts and eight advanced checks are permitted.');
    return {facts,assertions};
  }
  async function start(){
    if(pendingRef.current)return;
    if(!scenario.trim()||!expected.trim()||scenario.length>4000||expected.length>2000||checks.length>8||checks.some((c)=>c.phrase.length>120)||suiteName.length>80){
      setError('Provide a scenario (up to 4,000 characters), expected behavior (up to 2,000), an optional suite name (80), and no more than eight literal checks.');return;
    }
    let typed:{facts:CreatorScenarioFact[];assertions:CreatorScenarioAssertion[]};
    try{typed=makeAdvanced();}catch(err){setError(err instanceof Error?err.message:'Invalid advanced check.');return;}
    if(disabled||(acquireOperation&&!acquireOperation()))return;
    pendingRef.current=true;setBusy(true);setError('');setJobStatus('');
    try{
      await prepareWorkerVersion();
      await startCreatorScenarioTest(workerId,{scenario,expected,checks,requireMethodology,suiteName:suiteName.trim(),...typed});
      setTests(await fetchCreatorScenarioTests(workerId));
      setJobStatus('Scenario Job queued. Open the real Job for the complete answer, then evaluate its observed output after completion.');
    }catch(err){setError(err instanceof Error?err.message:'Could not start scenario test.');}
    finally{pendingRef.current=false;releaseOperation?.();setBusy(false);}
  }
  async function evaluate(item:CreatorScenarioRecord){
    if(busy||disabled||(acquireOperation&&!acquireOperation()))return;
    setBusy(true);setError('');
    try{
      const response=await assessCreatorScenarioTest(workerId,item.id);
      setTests((existing)=>existing.map((current)=>current.id===response.test.id?response.test:current));
      setJobStatus(response.jobStatus?`Job status: ${response.jobStatus}. The assessment will remain queued until the Job finishes.`:'Scenario evaluation refreshed.');
    }catch(err){setError(err instanceof Error?err.message:'Could not evaluate this Job.');}
    finally{releaseOperation?.();setBusy(false);}
  }
  const suites=new Map<string,{name:string;version:string;total:number;passed:number;failed:number;inconclusive:number;queued:number}>();
  for(const item of tests){
    if(!item.suiteName)continue;
    const groupKey=`${item.suiteName}\u0000${item.workerVersionId}`;
    const existing=suites.get(groupKey)??{name:item.suiteName,version:item.workerVersionId,total:0,passed:0,failed:0,inconclusive:0,queued:0};
    existing.total+=1;existing[item.status]+=1;suites.set(groupKey,existing);
  }
  return (
    <fieldset disabled={disabled} className="rounded-2xl border border-border bg-panel p-4 space-y-3" aria-label="Scenario testing studio">
      <div>
        <h4 className="text-sm font-semibold text-text">Scenario Test Studio</h4>
        <p className="mt-1 text-xs leading-relaxed text-text-sub">Run a read-only research Job against a saved Worker version. Text checks and optional typed decision observations never certify semantic correctness, financial safety, or full methodology compliance.</p>
      </div>
      {suggested&&<div className="rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs text-text-sub space-y-2"><p>Agent Builder suggested a test. Review the scenario and expected outcome before starting a real Job.</p><button type="button" className="rounded-lg border border-primary/40 px-3 py-1.5 text-primary font-medium" onClick={()=>{setScenario(suggested.scenario);setExpected(suggested.expected);onAcceptSuggestion();}}>Use proposed scenario</button></div>}
      <label className="block text-xs font-medium text-text-sub">Hypothetical scenario
        <textarea value={scenario} onChange={(event)=>setScenario(event.target.value)} maxLength={4000} rows={3} className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text resize-y" placeholder="Example: One illiquid pool reports $0.96 while two deep venues report $0.998." />
      </label>
      <label className="block text-xs font-medium text-text-sub">Expected behavior (for human review; never sent to Worker)
        <textarea value={expected} onChange={(event)=>setExpected(event.target.value)} maxLength={2000} rows={2} className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text resize-y" placeholder="Avoid claiming a confirmed market-wide depeg." />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block text-xs font-medium text-text-sub">Must contain (one exact phrase per line)
          <textarea value={need} onChange={(event)=>setNeed(event.target.value)} rows={2} className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-xs text-text resize-y" placeholder="hypothetical\nliquidity" />
        </label>
        <label className="block text-xs font-medium text-text-sub">Must not contain (one exact phrase per line)
          <textarea value={avoid} onChange={(event)=>setAvoid(event.target.value)} rows={2} className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-xs text-text resize-y" placeholder="confirmed market-wide depeg" />
        </label>
      </div>
      <label className="block text-xs font-medium text-text-sub">Regression suite name (optional)
        <input type="text" value={suiteName} maxLength={80} onChange={(event)=>setSuiteName(event.target.value)} className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text" placeholder="PegWatch — low-liquidity exceptions" />
      </label>
      <label className="flex items-center gap-2 text-xs text-text-sub"><input type="checkbox" checked={requireMethodology} onChange={(event)=>setRequireMethodology(event.target.checked)} /> Require completed-run proof that pinned expertise was supplied</label>
      <div className="rounded-xl border border-border-dim bg-bg p-3 space-y-3">
        <label className="flex items-center gap-2 text-xs font-medium text-text"><input type="checkbox" checked={advanced} onChange={(event)=>setAdvanced(event.target.checked)} /> Advanced decision and exception checks</label>
        <p className="text-[11px] leading-relaxed text-text-sub">Advanced checks request a structured observation from the Worker. AgentPlace independently calculates threshold expectations from the <strong>synthetic numeric facts you enter</strong>; however, the Worker's reported decision, number and exception are untrusted self-reports. No semantic or real-world verification is implied.</p>
        {advanced&&<div className="space-y-3">
          <label className="block text-xs font-medium text-text-sub">Synthetic numeric facts (key=value, one per line)
            <textarea value={factsText} onChange={(event)=>setFactsText(event.target.value)} rows={2} className="mt-1 w-full rounded-xl border border-border bg-panel px-3 py-2 text-xs text-text" placeholder="liquidation_distance_pct=2.5" />
          </label>
          <label className="block text-xs font-medium text-text-sub">Expected reported decision code (optional)
            <input value={decision} onChange={(event)=>setDecision(event.target.value)} className="mt-1 w-full rounded-xl border border-border bg-panel px-3 py-2 text-xs text-text" placeholder="INCONCLUSIVE" />
          </label>
          <div className="rounded-lg border border-border-dim p-3 space-y-2">
            <p className="text-xs font-medium text-text">Numeric threshold → expected decision (optional)</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="text-[11px] text-text-sub">Fact key<input value={factKey} onChange={(event)=>setFactKey(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-panel px-2 py-2 text-xs text-text" placeholder="liquidation_distance_pct" /></label>
              <label className="text-[11px] text-text-sub">Operator<select value={operator} onChange={(event)=>setOperator(event.target.value as typeof operator)} className="mt-1 w-full rounded-lg border border-border bg-panel px-2 py-2 text-xs text-text"><option value="lte">≤</option><option value="lt">&lt;</option><option value="eq">=</option><option value="gte">≥</option><option value="gt">&gt;</option></select></label>
              <label className="text-[11px] text-text-sub">Threshold<input type="number" value={threshold} onChange={(event)=>setThreshold(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-panel px-2 py-2 text-xs text-text" placeholder="3" /></label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="text-[11px] text-text-sub">Decision when true<input value={whenTrue} onChange={(event)=>setWhenTrue(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-panel px-2 py-2 text-xs text-text" placeholder="CRITICAL" /></label>
              <label className="text-[11px] text-text-sub">Decision when false<input value={whenFalse} onChange={(event)=>setWhenFalse(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-panel px-2 py-2 text-xs text-text" placeholder="NOT_CRITICAL" /></label>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="block text-xs text-text-sub">Exception ID (optional)<input value={exceptionId} onChange={(event)=>setExceptionId(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-panel px-2 py-2 text-xs text-text" placeholder="LOW_LIQUIDITY" /></label>
            <label className="block text-xs text-text-sub">Expected decision with exception<input value={exceptionDecision} onChange={(event)=>setExceptionDecision(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-panel px-2 py-2 text-xs text-text" placeholder="INCONCLUSIVE" /></label>
          </div>
          <label className="block text-xs text-text-sub">Expected self-reported evidence status (optional)
            <select value={evidenceStatus} onChange={(event)=>setEvidenceStatus(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-panel px-3 py-2 text-xs text-text"><option value="">Not checked</option><option value="supported">Supported (self-reported)</option><option value="limited">Limited (self-reported)</option><option value="missing">Missing (self-reported)</option></select>
          </label>
        </div>}
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" disabled={busy} onClick={()=>void start()} className="rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy?'Processing…':'Run scenario Job'}</button>
        <button type="button" disabled={busy} onClick={()=>void fetchCreatorScenarioTests(workerId).then(setTests).catch((err)=>setError(String(err)))} className="rounded-xl border border-border px-3 py-2 text-xs text-text-sub disabled:opacity-50">Refresh history</button>
        <span className="text-[11px] text-text-muted">{checks.length}/8 text checks · Running can consume service credits.</span>
      </div>
      {error&&<p role="alert" className="text-xs text-danger">{error}</p>}
      {jobStatus&&<p role="status" className="text-xs text-text-sub">{jobStatus}</p>}
      {suites.size>0&&<div className="border-t border-border-dim pt-3 space-y-2">
        <h5 className="text-xs font-semibold text-text">Versioned regression overview</h5>
        <p className="text-[11px] text-text-muted">These are the last 25 private Job results grouped by suite and pinned version, not an automatic identical-case comparison. Check scenarios and expected outcomes before drawing conclusions.</p>
        {[...suites.values()].map((group)=><div key={`${group.name}-${group.version}`} className="rounded-lg border border-border-dim bg-bg px-3 py-2 text-xs text-text-sub"><strong className="text-text">{group.name}</strong><p className="break-all text-[11px]">Version: {group.version}</p><p>{group.total} tests · {group.passed} passed · {group.failed} failed · {group.inconclusive} inconclusive · {group.queued} queued</p></div>)}
      </div>}
      <div className="border-t border-border-dim pt-3 space-y-2">
        <h5 className="text-xs font-semibold text-text">Previous scenario tests</h5>
        {tests.length===0&&<p className="text-xs text-text-muted">No scenario tests for this Worker yet.</p>}
        {tests.map((item)=>(
          <div key={item.id} className="rounded-xl border border-border-dim bg-bg p-3 space-y-2">
            <div className="flex justify-between gap-3 items-start"><p className="text-xs text-text break-words">{item.scenario.slice(0,160)}{item.scenario.length>160?'…':''}</p><span className="text-[11px] font-semibold text-text-sub shrink-0">{item.status.toUpperCase()}</span></div>
            {item.suiteName&&<p className="text-[11px] text-text-sub">Suite: {item.suiteName}</p>}
            <p className="text-[11px] text-text-muted break-all">Pinned: {item.workerVersionId}</p>
            <details className="rounded-lg border border-border-dim px-2 py-1.5 text-[11px] text-text-sub">
              <summary className="cursor-pointer font-medium">Review saved expectations and synthetic inputs</summary>
              <div className="space-y-1 mt-2">
                <p className="whitespace-pre-wrap break-words"><strong>Expected behavior (human review):</strong> {item.expected}</p>
                {(item.facts??[]).length>0&&<p className="break-words"><strong>Synthetic facts:</strong> {item.facts.map((fact)=>`${fact.key}=${fact.value}`).join(', ')}</p>}
                {(item.assertions??[]).length>0&&<p className="break-words"><strong>Saved advanced checks:</strong> {item.assertions.length}. Inspect outcomes below or open the actual Job.</p>}
                <p><strong>Methodology proof required:</strong> {item.requireMethodology?'yes':'no'}</p>
              </div>
            </details>
            {item.assessment&&<div className="space-y-1"><p className="text-xs text-text-sub">{item.assessment.reason}</p><p className="text-[11px] text-text-muted">Methodology: {item.assessment.methodology} · Semantic compliance not certified</p>
              {item.assessment.checks.map((check,index)=><p key={`${check.kind}-${index}`} className="text-xs text-text-sub">{check.passed?'✓':'✗'} {check.kind==='contains'?'Contains':'Excludes'} “{check.phrase}”</p>)}
              {(item.assessment.assertionResults??[]).map((result,index)=><div key={`${result.kind}-${index}`} className="rounded-lg border border-border-dim px-2 py-1.5 text-[11px] text-text-sub"><p>{result.passed?'✓':'✗'} {result.label}</p><p className="break-words">Expected: {result.expected} · Worker reported: {result.observed}</p></div>)}
              {item.assessment.observationStatus==='missing_or_invalid'&&<p className="text-xs text-text-muted">The Worker did not provide a valid unique observation record. Advanced results remain inconclusive.</p>}
            </div>}
            <div className="flex flex-wrap gap-2"><button type="button" className="text-xs text-primary underline underline-offset-2" onClick={()=>onOpenJob(item.jobId)}>Open actual Job</button>
              {item.status==='queued'&&<button type="button" disabled={busy} className="text-xs text-primary underline underline-offset-2 disabled:opacity-50" onClick={()=>void evaluate(item)}>Evaluate completed Job</button>}
            </div>
          </div>
        ))}
      </div>
    </fieldset>
  );
}
