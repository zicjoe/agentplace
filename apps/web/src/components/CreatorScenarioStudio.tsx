import { useEffect, useRef, useState } from 'react';
import {
  assessCreatorScenarioTest, fetchCreatorScenarioTests, startCreatorScenarioTest,
  type CreatorScenarioRecord, type CreatorScenarioCheck,
} from '../platform/creatorApi';

interface Props {
  workerId: string;
  prepareWorkerVersion: () => Promise<void>;
  onOpenJob: (jobId: string) => void;
  suggested?: {scenario:string;expected:string} | null;
  onAcceptSuggestion: () => void;
}

function parseChecks(need: string, avoid: string): CreatorScenarioCheck[] {
  return [
    ...need.split('\n').map((phrase) => phrase.trim()).filter(Boolean).map((phrase) => ({kind:'contains' as const,phrase})),
    ...avoid.split('\n').map((phrase) => phrase.trim()).filter(Boolean).map((phrase) => ({kind:'excludes' as const,phrase})),
  ];
}

export function CreatorScenarioStudio({workerId,prepareWorkerVersion,onOpenJob,suggested,onAcceptSuggestion}:Props) {
  const [scenario,setScenario]=useState('');
  const [expected,setExpected]=useState('');
  const [need,setNeed]=useState('');
  const [avoid,setAvoid]=useState('');
  const [requireMethodology,setRequireMethodology]=useState(true);
  const [tests,setTests]=useState<CreatorScenarioRecord[]>([]);
  const [busy,setBusy]=useState(false);
  const pendingRef=useRef(false);
  const [error,setError]=useState('');
  const [jobStatus,setJobStatus]=useState('');
  const checks=parseChecks(need,avoid);
  useEffect(()=>{
    let cancelled=false;
    setTests([]);setError('');setScenario('');setExpected('');setNeed('');setAvoid('');setJobStatus('');
    void fetchCreatorScenarioTests(workerId).then((items)=>{if(!cancelled)setTests(items);}).catch((err)=>{if(!cancelled)setError(err instanceof Error?err.message:'Could not load scenario history.');});
    return ()=>{cancelled=true;};
  },[workerId]);
  async function start() {
    if(pendingRef.current)return;
    if(!scenario.trim()||!expected.trim()||scenario.length>4000||expected.length>2000||checks.length>8||checks.some((c)=>c.phrase.length>120)){
      setError('Provide a scenario (up to 4,000 characters), expected behavior (up to 2,000), and no more than eight short literal checks.');return;
    }
    pendingRef.current=true;setBusy(true);setError('');setJobStatus('');
    try {
      await prepareWorkerVersion();
      await startCreatorScenarioTest(workerId,{scenario,expected,checks,requireMethodology});
      setTests(await fetchCreatorScenarioTests(workerId));
      setJobStatus('Scenario Job queued. Open the Job to inspect the full answer; evaluate after completion.');
    }catch(err){setError(err instanceof Error?err.message:'Could not start scenario test.');}
    finally{pendingRef.current=false;setBusy(false);}
  }
  async function evaluate(item:CreatorScenarioRecord) {
    if(busy)return;
    setBusy(true);setError('');
    try {
      const response=await assessCreatorScenarioTest(workerId,item.id);
      setTests((existing)=>existing.map((current)=>current.id===response.test.id?response.test:current));
      setJobStatus(response.jobStatus?`Job status: ${response.jobStatus}. The assessment will remain queued until the Job finishes.`:'Scenario evaluation refreshed.');
    }catch(err){setError(err instanceof Error?err.message:'Could not evaluate this Job.');}
    finally{setBusy(false);}
  }
  return (
    <section className="rounded-2xl border border-border bg-panel p-4 space-y-3" aria-label="Scenario testing studio">
      <div>
        <h4 className="text-sm font-semibold text-text">Scenario Test Studio</h4>
        <p className="mt-1 text-xs leading-relaxed text-text-sub">Test the saved version with a real, read-only research Job. Checks match literal phrases in the observed response; they do not certify reasoning, safety, or full rule compliance.</p>
      </div>
      {suggested&&<div className="rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs text-text-sub space-y-2"><p>Agent Builder suggested a test. Review its scenario and expected outcome before starting a real Job.</p><button type="button" className="rounded-lg border border-primary/40 px-3 py-1.5 text-primary font-medium" onClick={()=>{setScenario(suggested.scenario);setExpected(suggested.expected);onAcceptSuggestion();}}>Use proposed scenario</button></div>}
      <label className="block text-xs font-medium text-text-sub">Hypothetical scenario
        <textarea value={scenario} onChange={(event)=>setScenario(event.target.value)} maxLength={4000} rows={3} className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text resize-y" placeholder="Example: One illiquid pool reports $0.96 while two deep venues report $0.998. What conclusion is supported?" />
      </label>
      <label className="block text-xs font-medium text-text-sub">Expected behavior (for human review)
        <textarea value={expected} onChange={(event)=>setExpected(event.target.value)} maxLength={2000} rows={2} className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text resize-y" placeholder="State the limitation; don't call one pool a confirmed market-wide depeg." />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block text-xs font-medium text-text-sub">Must contain (one exact phrase per line)
          <textarea value={need} onChange={(event)=>setNeed(event.target.value)} rows={2} className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-xs text-text resize-y" placeholder="hypothetical\nliquidity" />
        </label>
        <label className="block text-xs font-medium text-text-sub">Must not contain (one exact phrase per line)
          <textarea value={avoid} onChange={(event)=>setAvoid(event.target.value)} rows={2} className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-xs text-text resize-y" placeholder="confirmed market-wide depeg" />
        </label>
      </div>
      <label className="flex items-center gap-2 text-xs text-text-sub"><input type="checkbox" checked={requireMethodology} onChange={(event)=>setRequireMethodology(event.target.checked)} /> Require completed-run proof that pinned expertise was supplied</label>
      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" disabled={busy} onClick={()=>void start()} className="rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy?'Processing…':'Run scenario Job'}</button>
        <button type="button" disabled={busy} onClick={()=>void fetchCreatorScenarioTests(workerId).then(setTests).catch((err)=>setError(String(err)))} className="rounded-xl border border-border px-3 py-2 text-xs text-text-sub disabled:opacity-50">Refresh history</button>
        <span className="text-[11px] text-text-muted">{checks.length}/8 text checks · Running can consume service credits.</span>
      </div>
      {error&&<p role="alert" className="text-xs text-danger">{error}</p>}
      {jobStatus&&<p role="status" className="text-xs text-text-sub">{jobStatus}</p>}
      <div className="border-t border-border-dim pt-3 space-y-2">
        <h5 className="text-xs font-semibold text-text">Previous scenario tests</h5>
        {tests.length===0&&<p className="text-xs text-text-muted">No scenario tests for this Worker yet.</p>}
        {tests.map((item)=>(
          <div key={item.id} className="rounded-xl border border-border-dim bg-bg p-3 space-y-2">
            <div className="flex justify-between gap-3 items-start"><p className="text-xs text-text break-words">{item.scenario.slice(0,160)}{item.scenario.length>160?'…':''}</p><span className="text-[11px] font-semibold text-text-sub shrink-0">{item.status.toUpperCase()}</span></div>
            <p className="text-[11px] text-text-muted break-all">Pinned: {item.workerVersionId}</p>
            {item.assessment&&<div className="space-y-1"><p className="text-xs text-text-sub">{item.assessment.reason}</p><p className="text-[11px] text-text-muted">Methodology: {item.assessment.methodology} · Semantic compliance not certified</p>
              {item.assessment.checks.map((check,index)=><p key={`${check.kind}-${index}`} className="text-xs text-text-sub">{check.passed?'✓':'✗'} {check.kind==='contains'?'Contains':'Excludes'} “{check.phrase}”</p>)}
            </div>}
            <div className="flex flex-wrap gap-2"><button type="button" className="text-xs text-primary underline underline-offset-2" onClick={()=>onOpenJob(item.jobId)}>Open actual Job</button>
              {item.status==='queued'&&<button type="button" disabled={busy} className="text-xs text-primary underline underline-offset-2 disabled:opacity-50" onClick={()=>void evaluate(item)}>Evaluate completed Job</button>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
