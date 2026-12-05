import { useState, useRef, useEffect } from 'react';
import { useAppState, useDispatch, uid } from '../state/AppContext';
import { ExecutionTimeline } from './ExecutionTimeline';
import type { ExecutionStatus } from '../state/types';
import { WEB_RUNTIME_SETTINGS } from '../platform/runtime';
import { submitIntelligence, type ModelSelection } from '../platform/intelligenceApi';
import { fetchJobEvidence, fetchJobIntelligenceEvidence, fetchJobMethodologyProvenance, fetchJobRoute, type JobEvidenceSource, type JobIntelligenceEvidence, type JobRouteDecision, type JobWorkerMethodologyProvenance } from '../platform/workApi';
import { evidenceRequestMetrics, summarizeJobRequestMetrics } from '../platform/providerRequestSummary';
import { ModelSelector } from './ModelSelector';
import { IntelligenceTaskStatus } from './IntelligenceTaskStatus';
import { ResearchMarkdown } from './ResearchMarkdown';
import { ConversationResearchAnswer } from './ConversationResearchAnswer';
import { ResearchReport } from './ResearchReport';
import { scrollConversationToEnd } from '../platform/scroll';
import { AgentPlaceMark } from './AgentPlaceBrand';
import { makeJobRecurring } from '../platform/routineApi';
import { fetchJobCosts, money, type JobCostSnapshot } from '../platform/billingApi';
import { ServiceCostReviewPanel } from './ServiceCostReviewPanel';

/** Separate read-only view: existing activity events alone are not methodology proof. */
function JobMethodologyPanel({jobId,jobStatus}:{jobId:string;jobStatus:string}) {
  const [workers,setWorkers]=useState<JobWorkerMethodologyProvenance[]|null>(null);
  const [error,setError]=useState(false);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let cancelled=false;
    setWorkers(null);
    setError(false);
    void fetchJobMethodologyProvenance(jobId).then(result=>{
      if(!cancelled)setWorkers(result);
    }).catch(()=>{if(!cancelled)setError(true);});
    return ()=>{cancelled=true;};
  },[jobId,jobStatus,revision]);
  const messages:Record<JobWorkerMethodologyProvenance['reason'],string>={
    completed_model_run:'A completed research model call recorded this pinned version’s full structured methodology in its input. This proves supply, not rule compliance.',
    no_expertise_in_pinned_version:'This pinned Worker version contains no structured expertise. Changes in the Builder are not automatically applied to installed versions.',
    invalid_expertise:'The pinned methodology was invalid, so the runtime omitted it entirely.',
    expertise_over_context_budget:'The saved methodology exceeded this run’s context budget. The runtime omitted it rather than silently dropping rules.',
    missing_completed_research_run:'No completed research model run is recorded for this assigned Worker. It may have been skipped or restored from an earlier checkpoint.',
    missing_or_legacy_model_manifest:'A completed research run exists, but it did not record enough methodology provenance to verify what was supplied.',
    model_manifest_version_mismatch:'The completed run’s stored methodology manifest does not match this Job’s pinned Worker version.',
    research_not_yet_completed:'No completed research model run for this Worker has been recorded yet.',
  };
  return <section className="rounded-lg border border-border bg-panel/60 px-4 py-4" aria-label="Worker methodology provenance">
    <div className="flex items-center justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold text-text">Worker methodology</h3>
        <p className="text-xs text-text-muted mt-1">Pinned version · completed model-run evidence · private rule text protected</p>
      </div>
      <button type="button" className="text-xs text-primary hover:underline" onClick={()=>setRevision(value=>value+1)}>Refresh</button>
    </div>
    {workers===null&&!error&&<p className="text-xs text-text-sub mt-3">Checking recorded methodology evidence…</p>}
    {error&&<p role="status" className="mt-3 text-xs text-warn">Methodology proof could not be loaded. No conclusion about this Job’s methodology can be drawn yet. Select Refresh to retry.</p>}
    {workers?.length===0&&<p className="mt-3 text-xs text-text-sub">No pinned Worker assignment was found. Methodology supply is not verified.</p>}
    {workers&&workers.length>0&&<div className="mt-3 space-y-3">
      {workers.map(worker=><div key={`${worker.workerId}:${worker.workerVersionId}`} className="rounded-md border border-border-dim p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-text">{worker.workerName} <span className="text-text-muted font-normal">· {worker.role==='lead'?'Lead':'Supporting Worker'}</span></p>
            <p className="mt-1 text-[11px] text-text-muted break-all">Pinned version: {worker.workerVersionId}</p>
          </div>
          <span className={`text-[11px] font-medium shrink-0 ${worker.state==='supplied'?'text-accent':worker.state==='not_supplied'?'text-warn':'text-text-sub'}`}>
            {worker.state==='supplied'?'Supplied to model':worker.state==='not_supplied'?'Not supplied':worker.state==='pending'?'Pending':'Not verifiable'}
          </span>
        </div>
        <p className="mt-2 text-xs text-text-sub leading-relaxed">{messages[worker.reason]}</p>
        <p className="mt-1 text-[11px] text-text-muted">{worker.entryCount} structured entries in the pinned version · AI guidance only; no deterministic enforcement</p>
      </div>)}
    </div>}
  </section>;
}

type JobWorkspaceTab = 'conversation' | 'team' | 'result' | 'activity';

interface JobMessage {
  id: string;
  role: 'user' | 'manager';
  content: string;
  isStreaming?: boolean;
}

function ProgressBar({ stages, unverifiedTeamClaims = false }: { stages: { id: string; label: string; status: 'done' | 'active' | 'pending' }[]; unverifiedTeamClaims?: boolean }) {
  // Earlier Job stages came from a model plan. Do not render unverified
  // multi-Worker claims as completed actual execution.
  const visibleStages=unverifiedTeamClaims ? stages.map(stage=>
    /\b(?:worker|researcher|scout|compare|reconcile|their evidence|specialist)\b/i.test(stage.label)
      ? {...stage,status:'pending' as const,label:'Proposed collaboration · not verified'} : stage) : stages;
  if (visibleStages.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-[11px] uppercase tracking-wide font-medium text-text-sub">Job progress</p>
      <div role="group" aria-label="Job stages" className="overflow-x-auto max-w-full pb-2" tabIndex={0}>
        <ol className="flex min-w-max gap-2">
          {visibleStages.map((stage, i) => <li key={stage.id} className="w-32 sm:w-36 shrink-0">
            <div className={`h-1 rounded-full mb-2 ${stage.status === 'done' ? 'bg-accent' : stage.status === 'active' ? 'bg-primary' : 'bg-border'}`} />
            <span className={`text-xs font-medium ${stage.status === 'done' ? 'text-accent' : stage.status === 'active' ? 'text-text' : 'text-text-muted'}`}>
              {stage.status === 'done' ? '✓' : i + 1} {stage.status === 'done' ? 'Complete' : stage.status === 'active' ? 'In progress' : 'Pending'}
            </span>
            <p title={stage.label} className="text-xs text-text-sub mt-1 leading-snug break-words line-clamp-2">{stage.label}</p>
          </li>)}
        </ol>
      </div>
      <details className="text-xs text-text-sub group">
        <summary className="cursor-pointer w-fit py-1 text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">View all stage details</summary>
        <ol className="mt-2 space-y-2 border-l border-border pl-3">
          {visibleStages.map((stage) => <li key={stage.id}><span className="text-text font-medium">{stage.status === 'done' ? 'Done' : stage.status === 'active' ? 'Current' : 'Pending'}:</span> {stage.label}</li>)}
        </ol>
      </details>
    </div>
  );
}


function JobCostPanel({ jobId }: { jobId: string }) {
  const state = useAppState();
  const [snapshot,setSnapshot]=useState<JobCostSnapshot|null>(null);
  const [error,setError]=useState<string|null>(null);

  useEffect(()=>{
    if(WEB_RUNTIME_SETTINGS.dataMode!=='api'||!state.user){setSnapshot(null);setError(null);return;}
    let cancelled=false;
    void fetchJobCosts(jobId).then((value)=>{if(!cancelled){setSnapshot(value);setError(null);}}).catch((value)=>{if(!cancelled)setError(value instanceof Error?value.message:'Cost attribution unavailable');});
    return ()=>{cancelled=true;};
  },[jobId,state.user]);

  if(WEB_RUNTIME_SETTINGS.dataMode!=='api'||!state.user)return null;
  const receiptCosts=(snapshot?.receiptCosts??[]).filter((entry)=>entry.category!=='capital');
  return (
    <details className="mt-4 rounded-lg border border-border bg-panel/40 px-3 py-2 text-xs">
      <summary className="cursor-pointer text-text-sub hover:text-text">Job cost details{snapshot?` · ${money(snapshot.totalCents)} USD-attributed`:''}</summary>
      <div className="mt-3 space-y-2">
        {error&&<p className="text-danger">{error}</p>}
        {!error&&snapshot&&<>
          <p className="text-text-muted">USD-attributed service costs are kept separate from transferred capital and exact onchain fee assets.</p>
          {snapshot.modelEstimatedUsd>0&&<div className="flex justify-between gap-4"><span className="text-text-muted">Model usage estimate</span><span className="font-mono text-text">${snapshot.modelEstimatedUsd.toFixed(6)}</span></div>}
          {snapshot.entries.map((entry)=><div key={entry.id} className="flex justify-between gap-4"><span className="text-text-sub">{entry.description}</span><span className="font-mono text-text">{money(entry.amountCents)}</span></div>)}
          {receiptCosts.map((entry,index)=><div key={`${entry.category}-${index}`} className="flex justify-between gap-4"><span className="text-text-sub">{entry.label}{entry.note?` · ${entry.note}`:''}</span><span className="font-mono text-text">{entry.amount}{entry.asset?` ${entry.asset}`:''}</span></div>)}
          {snapshot.entries.length===0&&snapshot.modelEstimatedUsd===0&&receiptCosts.length===0&&<p className="text-text-muted">No attributable cost evidence has been recorded for this Job yet.</p>}
        </>}
        {!error&&!snapshot&&<p className="text-text-muted">Loading cost attribution…</p>}
      </div>
    </details>
  );
}

function getExecutionSteps(executionStatus?: ExecutionStatus): { label: string; status: 'done' | 'active' | 'pending' | 'error' | 'unknown' }[] {
  if (!executionStatus) return [];
  const statuses: ExecutionStatus[] = ['approved', 'submitting', 'submitted', 'confirming', 'settling', 'verifying', 'completed'];
  const idx = statuses.indexOf(executionStatus);
  return [
    { label: 'Authorized', status: idx > 0 ? 'done' : executionStatus === 'approved' ? 'active' : 'pending' },
    { label: 'Submitted', status: idx > 1 ? 'done' : idx === 1 ? 'active' : 'pending' },
    { label: 'Source transaction confirmed', status: idx > 3 ? 'done' : idx >= 2 ? 'active' : 'pending' },
    { label: 'Destination settlement', status: idx > 4 ? 'done' : idx === 4 ? 'active' : 'pending' },
    { label: 'Outcome verification', status: executionStatus === 'completed' ? 'done' : executionStatus === 'verifying' ? 'active' : executionStatus === 'unknown' ? 'unknown' : 'pending' },
  ];
}

function jobStatusLabel(status: string): string {
  const map: Record<string, string> = {
    'needs-approval': 'Needs your approval',
    'executing': 'Executing',
    'settling': 'Settling',
    'verifying': 'Transaction confirmed · Verifying outcome',
    'completed': 'Completed · AgentPlace Verified',
    'recovering': 'Recovering',
    'unknown': 'Confirming transaction status',
    'failed': 'Failed',
    'needs-you': 'Needs you',
    'planning': 'Planning',
    'working': 'Working',
    'blocked': 'Blocked',
  };
  return map[status] ?? status;
}

function FinancialJobWorkspace() {
  const state = useAppState();
  const dispatch = useDispatch();
  const [activeTab, setActiveTab] = useState<'conversation' | 'execution' | 'outcome'>('execution');

  const job = (state.jobs ?? []).find((j) => j.id === state.activeJobId);

  if (!job) {
    return (
      <div className="h-full flex items-center justify-center bg-bg text-text-muted text-sm">
        Job not found
      </div>
    );
  }

  const executionRecord = job.executionId
    ? (state.executionRecords ?? []).find((r) => r.id === job.executionId)
    : (state.executionRecords ?? []).find((r) => r.jobId === job.id);

  const verifiedOutcome = job.verifiedOutcomeId
    ? (state.verifiedOutcomes ?? []).find((v) => v.id === job.verifiedOutcomeId)
    : (state.verifiedOutcomes ?? []).find((v) => v.jobId === job.id) ?? null;

  const receipt = job.receiptId
    ? (state.verifiedReceipts ?? []).find((r) => r.id === job.receiptId)
    : (state.verifiedReceipts ?? []).find((r) => r.jobId === job.id) ?? null;

  const originConv = job.originConversationId
    ? (state.conversations ?? []).find((c) => c.id === job.originConversationId)
    : null;

  const isComplete = job.status === 'completed';
  const steps = getExecutionSteps(executionRecord?.status);

  const statusColor =
    job.status === 'completed' ? 'text-accent' :
    job.status === 'recovering' ? 'text-warn' :
    job.status === 'unknown' ? 'text-warn' :
    job.status === 'failed' ? 'text-danger' :
    'text-primary';

  const dotColor =
    job.status === 'completed' ? 'bg-accent' :
    job.status === 'recovering' ? 'bg-warn' :
    job.status === 'unknown' ? 'bg-warn' :
    job.status === 'failed' ? 'bg-danger' :
    'bg-primary';

  const tabs: Array<'conversation' | 'execution' | 'outcome'> = [
    'conversation',
    'execution',
    ...(isComplete ? ['outcome' as const] : []),
  ];

  return (
    <div className="h-full min-h-0 flex flex-col bg-bg overflow-hidden">
      <div className="px-5 py-4 border-b border-border shrink-0 max-h-[55dvh] overflow-y-auto">
        <div className="flex items-start gap-3">
          <button
            onClick={() => dispatch({ type: 'SET_ACTIVE_JOB', id: null })}
            className="text-text-muted hover:text-text p-1 -ml-1 rounded transition-colors mt-0.5"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 12H5M12 5l-7 7 7 7" />
            </svg>
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-lg sm:text-xl leading-snug font-semibold text-text">{job.title}</h1>
              <div className="flex items-center gap-1.5">
                <span className={`w-1.5 h-1.5 rounded-full ${dotColor} ${job.status !== 'completed' ? 'animate-pulse' : ''}`} />
                <span className={`text-xs ${statusColor}`}>{jobStatusLabel(job.status)}</span>
              </div>
            </div>
            <p className="text-sm text-text-sub leading-relaxed mt-2 max-w-3xl break-words">{job.goal}</p>
            <div className="flex items-center gap-3 mt-1.5 text-xs text-text-muted flex-wrap">
              <span>Lead: <span className="text-text-sub">{job.leadWorkerName}</span></span>
              {originConv && <button type="button" onClick={() => dispatch({ type: 'SET_ACTIVE_CONV', id: originConv.id })} className="text-primary hover:underline">Origin conversation →</button>}
              <button type="button" onClick={() => dispatch({ type: 'SET_VIEW', view: 'activity' })} className="text-primary hover:underline">Activity →</button>
              {job.routineId && (() => {
                const routine = (state.routines ?? []).find((r) => r.id === job.routineId);
                if (!routine) return null;
                return (
                  <>
                    <span className="text-text-dim">·</span>
                    <span>
                      Origin:{' '}
                      <button
                        onClick={() => {
                          dispatch({ type: 'SET_ACTIVE_JOB', id: null });
                          dispatch({ type: 'SET_ACTIVE_ROUTINE', id: routine.id });
                        }}
                        className="text-primary hover:underline"
                      >
                        {routine.title}
                      </button>
                    </span>
                  </>
                );
              })()}
            </div>
          </div>
        </div>

        <JobCostPanel jobId={job.id} />
        <ServiceCostReviewPanel jobId={job.id} />

        <div className="flex gap-0 mt-4 border-b border-border -mb-px">
          {tabs.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 text-sm font-medium capitalize border-b-2 -mb-px transition-colors ${
                activeTab === tab
                  ? 'border-primary text-text'
                  : 'border-transparent text-text-muted hover:text-text-sub'
              }`}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-5">
        {activeTab === 'conversation' && (
          <div className="max-w-2xl mx-auto space-y-4">
            {originConv ? (
              originConv.messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-xl bg-panel-raised border border-border rounded-lg px-4 py-3">
                        <p className="text-sm text-text leading-relaxed">{msg.content}</p>
                      </div>
                    </div>
                  );
                }
                return (
                  <div key={msg.id} className="flex gap-3">
                    <div className="w-6 h-6 rounded border border-border bg-panel-raised flex items-center justify-center shrink-0 mt-0.5 overflow-hidden">
                      <AgentPlaceMark className="w-5 h-5" alt="" />
                    </div>
                    <div className="flex-1 min-w-0 text-text-sub">
                      <p className="text-sm leading-relaxed">{msg.content}</p>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-text-muted py-8 text-center">No linked conversation</p>
            )}
          </div>
        )}

        {activeTab === 'execution' && (
          <div className="max-w-xl space-y-5">
            {job.status === 'needs-approval' && (
              <div className="border border-primary/20 rounded-lg px-4 py-4 bg-primary-dim/5">
                <p className="text-sm font-medium text-text mb-1">Awaiting your approval</p>
                <p className="text-xs text-text-sub leading-relaxed mb-4">Review the action details, quote, and risks before approving.</p>
                {job.actionId && (
                  <button
                    onClick={() => dispatch({ type: 'SET_ACTIVE_ACTION', id: job.actionId! })}
                    className="w-full py-2.5 text-sm font-medium bg-primary text-white rounded hover:bg-primary-hover transition-colors"
                  >
                    Review action
                  </button>
                )}
              </div>
            )}

            {job.status === 'unknown' && (
              <div className="border border-warn/30 rounded-lg px-4 py-4 bg-warn/5 space-y-2">
                <p className="text-sm font-semibold text-warn">Confirming transaction status</p>
                <div className="space-y-1.5">
                  {[
                    ['What happened', 'A broadcast was attempted. AgentPlace cannot yet determine whether the original transaction reached the network.'],
                    ['Affected', 'Confirmation and settlement are pending.'],
                    ['Still known', 'The action was signed. A broadcast was attempted.'],
                    ['AgentPlace', 'Checking the original transaction — not resubmitting.'],
                    ['You', 'No action needed yet. Do not resubmit.'],
                  ].map(([k, v]) => (
                    <div key={k} className="flex gap-3 text-xs">
                      <span className="text-text-dim w-28 shrink-0">{k}</span>
                      <span className="text-text-sub">{v}</span>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-danger font-medium pt-1">DO NOT RESUBMIT — AgentPlace is verifying the original transaction.</p>
              </div>
            )}

            {job.status === 'recovering' && executionRecord?.recovery && (
              <div className="border border-warn/30 rounded-lg px-4 py-4 bg-warn/5 space-y-3">
                <p className="text-sm font-semibold text-warn">Recovering</p>
                <div className="space-y-1.5">
                  {[
                    ['What happened', executionRecord.recovery.completedSteps.join(' Completed. ') + (executionRecord.recovery.incompleteSteps.length > 0 ? ` ${executionRecord.recovery.incompleteSteps[0]} did not complete.` : '')],
                    ['Affected', 'The intended operation is only partially complete.'],
                    ['Verified state', `${executionRecord.recovery.verifiedCurrentAmount} · ${executionRecord.recovery.verifiedCurrentLocation}`],
                    ['AgentPlace', executionRecord.recovery.notes ?? 'Evaluating eligible recovery paths.'],
                  ].map(([k, v]) => (
                    <div key={k} className="flex gap-3 text-xs">
                      <span className="text-text-dim w-28 shrink-0">{k}</span>
                      <span className={k === 'Verified state' ? 'text-accent font-mono' : 'text-text-sub'}>{v}</span>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-text-dim">Recovery starts from the verified current state — the completed steps are recorded as they happened.</p>
              </div>
            )}

            {steps.length > 0 && job.status !== 'needs-approval' && (
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-text-dim mb-3">Execution steps</p>
                <ExecutionTimeline steps={steps} />
              </div>
            )}

            {/* Authority expired before execution */}
            {job.status === 'needs-approval' && job.currentStage === 'Authority expired before execution' && (
              <div className="border border-warn/40 rounded-lg px-4 py-4 bg-warn/5 space-y-2.5">
                <p className="text-sm font-semibold text-warn">Authority expired</p>
                <div className="space-y-1.5">
                  {[
                    ['What happened', 'Stablecoin Manager\'s standing authority expired before this financial action was submitted.'],
                    ['Affected', 'This financial action cannot proceed autonomously.'],
                    ['Still works', 'Stablecoin Manager can continue research and recommendations.'],
                    ['Still safe', 'Nothing was submitted under expired authority.'],
                    ['AgentPlace', 'Holding the discovered opportunity.'],
                  ].map(([k, v]) => (
                    <div key={k} className="flex gap-3 text-xs">
                      <span className="text-text-dim w-28 shrink-0">{k}</span>
                      <span className={k === 'Still works' || k === 'Still safe' ? 'text-accent' : 'text-text-sub'}>{v}</span>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => dispatch({ type: 'SET_VIEW', view: 'security' })}
                    className="px-3.5 py-1.5 text-xs font-medium bg-primary text-white rounded hover:bg-primary-hover transition-colors"
                  >
                    Review authority
                  </button>
                  <button className="px-3.5 py-1.5 text-xs text-text-sub border border-border rounded hover:bg-panel hover:text-text transition-colors">
                    Keep recommendation only
                  </button>
                </div>
                <p className="text-[10px] text-text-dim">Mainnet · Authority will not be silently renewed. Worker, Routine, and history are preserved.</p>
              </div>
            )}

            {executionRecord?.routeAdjusted && executionRecord.routeAdjustmentNote && (
              <div className="border border-border-dim rounded-lg px-4 py-3 bg-panel-raised/40">
                <p className="text-xs font-medium text-text-sub mb-1">Route adjusted automatically</p>
                <p className="text-xs text-text-muted leading-relaxed">{executionRecord.routeAdjustmentNote}</p>
                <p className="text-[10px] text-text-dim mt-1">No action needed · All terms remained within your approved envelope.</p>
              </div>
            )}

            {executionRecord?.transactionEvidence && (
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-text-dim mb-2">Source transaction</p>
                <div className="border border-border rounded-lg px-4 py-3 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-text-muted">Network</span>
                    <span className="text-text-sub">{executionRecord.transactionEvidence.network}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-muted">Hash</span>
                    <span className="text-text-sub font-mono truncate max-w-[200px]">{executionRecord.transactionEvidence.txHash.slice(0, 18)}…</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-muted">Status</span>
                    <span className={`font-mono ${executionRecord.transactionEvidence.confirmationState === 'confirmed' ? 'text-accent' : executionRecord.transactionEvidence.confirmationState === 'unknown' ? 'text-warn' : 'text-text-sub'}`}>
                      {executionRecord.transactionEvidence.confirmationState}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {executionRecord?.settlementObservations && executionRecord.settlementObservations.length > 0 && (
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-text-dim mb-2">Destination settlement</p>
                {executionRecord.settlementObservations.map((obs, i) => (
                  <div key={i} className="border border-border rounded-lg px-4 py-3 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-text-muted">Destination</span>
                      <span className="text-text-sub">{obs.expectedDestination}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-muted">Minimum expected</span>
                      <span className="text-text-sub font-mono">{obs.minimumExpectedAmount}</span>
                    </div>
                    {obs.observedAmount && (
                      <div className="flex justify-between">
                        <span className="text-text-muted">Observed</span>
                        <span className="text-accent font-mono">{obs.observedAmount}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-text-muted">Status</span>
                      <span className={`font-mono ${obs.status === 'observed' ? 'text-accent' : obs.status === 'failed' ? 'text-danger' : 'text-text-sub'}`}>
                        {obs.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'outcome' && isComplete && (
          <div className="max-w-xl space-y-4">
            <div className="flex items-center gap-2 mb-4">
              <svg className="w-4 h-4 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
              </svg>
              <span className="text-sm font-medium text-accent">Completed · AgentPlace Verified</span>
            </div>

            {verifiedOutcome && (
              <div className="border border-accent/20 rounded-lg px-4 py-4 bg-accent-dim/5">
                <p className="text-[10px] font-mono uppercase tracking-wider text-accent mb-2">Actual outcome</p>
                <p className="text-sm text-text leading-relaxed">{verifiedOutcome.actualOutcome}</p>
              </div>
            )}

            {executionRecord?.currentVerifiedState && (
              <div className="border border-border rounded-lg px-4 py-3 text-xs">
                <p className="text-text-muted mb-1">Verified state</p>
                <p className="text-text-sub font-mono">{executionRecord.currentVerifiedState}</p>
              </div>
            )}

            {receipt && (
              <button
                onClick={() => dispatch({ type: 'SET_ACTIVE_RECEIPT', id: receipt.id })}
                className="w-full py-2.5 border border-accent/30 rounded text-sm text-accent hover:bg-accent-dim/10 transition-colors"
              >
                View verified receipt
              </button>
            )}

            <p className="text-[10px] text-text-dim text-center">Prototype · illustrative values</p>
          </div>
        )}
      </div>
    </div>
  );
}

export function JobWorkspace() {
  const state = useAppState();
  const dispatch = useDispatch();
  const [messages, setMessages] = useState<JobMessage[]>([]);
  const [input, setInput] = useState('');
  const [modelSelection, setModelSelection] = useState<ModelSelection>({ provider: 'auto' });
  const [activeTab, setActiveTab] = useState<JobWorkspaceTab>(
    state.activeJobTab === 'result' ? 'result' : 'conversation',
  );
  const [evidenceSources, setEvidenceSources] = useState<JobEvidenceSource[]>([]);
  const [routeDecision, setRouteDecision] = useState<JobRouteDecision | null>(null);
  const [intelligenceEvidence, setIntelligenceEvidence] = useState<JobIntelligenceEvidence[]>([]);
  const messageScrollRef = useRef<HTMLDivElement>(null);
  const lastConversationRef = useRef<string | null>(null);
  const previousMessageCountRef = useRef(0);

  const job = (state.jobs ?? []).find((j) => j.id === state.activeJobId);
  const durableConversation = job ? state.conversations.find((c) => c.scope === 'job' && c.jobId === job.id) : undefined;
  const durableMessages: JobMessage[] = durableConversation?.messages.map((m) => ({ id: m.id, role: m.role === 'user' ? 'user' : 'manager', content: m.content })) ?? [];
  const productionConversation = WEB_RUNTIME_SETTINGS.dataMode === 'api' && !!state.user;
  const displayMessages = productionConversation ? durableMessages : messages;

  useEffect(() => {
    if (activeTab !== 'conversation') return;
    const conversationKey = durableConversation?.id ?? job?.id ?? '';
    const panel = messageScrollRef.current;
    if (lastConversationRef.current !== conversationKey) {
      lastConversationRef.current = conversationKey;
      previousMessageCountRef.current = displayMessages.length;
      if (panel) panel.scrollTop = 0;
      return;
    }
    const previousCount = previousMessageCountRef.current;
    const added = displayMessages.length > previousCount;
    const completedReportArrived = displayMessages.slice(previousCount).some((message) => message.id.startsWith('msg_job_result_'));
    previousMessageCountRef.current = displayMessages.length;
    // A newly published report must not jump directly to its source list.
    // Ordinary follow-ups only autoscroll when the user was already near the end.
    if (added && !completedReportArrived && panel && panel.scrollHeight - panel.scrollTop - panel.clientHeight < 160) {
      scrollConversationToEnd(panel);
    }
  }, [activeTab, durableConversation?.id, job?.id, displayMessages.length]);


  useEffect(() => {
    if (!job || WEB_RUNTIME_SETTINGS.dataMode !== 'api' || !state.user) return;
    let cancelled = false;
    setEvidenceSources([]);
    setRouteDecision(null);
    setIntelligenceEvidence([]);
    void Promise.allSettled([fetchJobEvidence(job.id), fetchJobRoute(job.id), fetchJobIntelligenceEvidence(job.id)])
      .then(([evidenceResult, routeResult, intelligenceResult]) => {
        if (cancelled) return;
        setEvidenceSources(evidenceResult.status === 'fulfilled' ? evidenceResult.value : []);
        setRouteDecision(routeResult.status === 'fulfilled' ? routeResult.value : null);
        setIntelligenceEvidence(intelligenceResult.status === 'fulfilled' ? intelligenceResult.value : []);
      });
    return () => { cancelled = true; };
  }, [job?.id, job?.status, state.user?.id]);

  if (job?.kind === 'financial') {
    return <FinancialJobWorkspace />;
  }

  if (!job) {
    return (
      <div className="h-full flex items-center justify-center bg-bg text-text-muted text-sm">
        Job not found
      </div>
    );
  }

  const isComplete = job.status === 'completed';
  const workspaceTabs: JobWorkspaceTab[] = isComplete
    ? ['conversation', 'team', 'result', 'activity']
    : ['conversation', 'team', 'activity'];
  const leadWorker = state.workers.find((w) => w.id === job.leadWorkerId);
  const originConversation = job.originConversationId ? state.conversations.find((c) => c.id === job.originConversationId) : undefined;
  const researchAnswer = durableConversation?.messages.find((m) => m.id.startsWith('msg_job_result_'))?.content;
  const jobEvents = state.activityEvents.filter((event) => event.jobId === job.id);

  function sendMessage() {
    if (!input.trim()) return;
    if (!job) return;
    const text = input.trim();
    setInput('');

    if (productionConversation && !durableConversation) return;
    if (productionConversation && durableConversation) {
      const userMessage = { id: uid(), role: 'user' as const, content: text, timestamp: new Date() };
      dispatch({ type: 'ADD_MSG', convId: durableConversation.id, msg: userMessage });
      void submitIntelligence(durableConversation.id, userMessage, modelSelection).catch((error) => {
        dispatch({ type: 'ADD_MSG', convId: durableConversation.id, msg: { id: uid(), role: 'manager', content: error instanceof Error ? error.message : 'AgentPlace intelligence request failed.', timestamp: new Date(), jobId: job.id } });
      });
      return;
    }

    const userMsg: JobMessage = { id: uid(), role: 'user', content: text };
    setMessages((prev) => [...prev, userMsg]);

    const managerMsgId = uid();
    setMessages((prev) => [...prev, { id: managerMsgId, role: 'manager', content: '', isStreaming: true }]);

    const lc = text.toLowerCase();
    let response = '';

    if (lc.includes('wif') && (lc.includes('strong') || lc.includes('why') || lc.includes('better'))) {
      response =
        "WIF's advantage is in the combination of signals: the Twitter velocity is the highest of the three (+68k followers this week) and the on-chain accumulation is the most deliberate — 5 distinct wallets above $2M bought in the past 7 days. BONK's smart money signal is milder, and POPCAT has the thinnest institutional-wallet evidence. Smart Money Scout found no notable counter-signals that would undermine the WIF read.";
    } else if (lc.includes('smart money') || lc.includes('smart money scout')) {
      response =
        "Smart Money Scout analysed wallet-quality data across the three assets. For WIF: clear accumulation from 5 wallets >$2M. For BONK: 3 wallets >$5M with mild accumulation, 2 mid-tier holders reducing slightly. For POPCAT: no clear smart-money signal — the movement appears retail-driven.";
    } else if (lc.includes('holder') || lc.includes('risk')) {
      response =
        "Holder risk: BONK has the most distributed supply — top 10 wallets hold ~18%. WIF's concentration is moderate. POPCAT has higher concentration relative to its market cap, which amplifies downside risk if larger holders rotate out. For equivalent position sizes, POPCAT carries the most single-event risk.";
    } else {
      response =
        "That's a good question about this comparison. The analysis is based on market data, smart-money signals, and ecosystem depth as of the time of the job. Meme Scout can refresh any element of this analysis — just say which aspect you want to re-examine.";
    }

    setTimeout(() => {
      setMessages((prev) =>
        prev.map((m) => (m.id === managerMsgId ? { ...m, content: response, isStreaming: false } : m))
      );
    }, 1200);
  }

  const isStreaming = displayMessages.some((m) => m.isStreaming);
  const latestAssistantAt = durableConversation
    ? [...durableConversation.messages]
        .reverse()
        .find((m) => m.role !== 'user' && !m.isStreaming)?.timestamp
    : undefined;

  return (
    <div className="h-full min-h-0 flex flex-col bg-bg overflow-hidden">
      {/* Bounded header stays readable without displacing the workspace at normal zoom. */}
      <div className="px-4 sm:px-6 py-4 border-b border-border shrink-0 max-h-[55dvh] overflow-y-auto">
        <div className="flex items-start gap-3">
          <button
            onClick={() => dispatch({ type: 'SET_ACTIVE_JOB', id: null })}
            className="text-text-muted hover:text-text p-1 -ml-1 rounded transition-colors mt-0.5"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 12H5M12 5l-7 7 7 7" />
            </svg>
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-base font-semibold text-text">{job.title}</h1>
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${isComplete ? 'bg-accent' : 'bg-primary'}`}
                />
                <span className={`text-xs ${isComplete ? 'text-accent' : 'text-primary'}`}>
                  {isComplete ? (job.currentStage.includes('partial Worker') ? 'Research complete · partial team' : 'Research complete') : job.status === 'planning' ? 'Planning' : job.status === 'failed' ? 'Failed' : job.status === 'blocked' ? 'Blocked' : job.status === 'needs-you' ? 'Needs you' : job.status === 'recovering' ? 'Recovering' : 'Working'}
                </span>
              </div>
            </div>
            <p className="text-xs text-text-muted mt-0.5">{job.goal}</p>
            <div className="flex items-center gap-3 mt-1.5 text-xs text-text-muted flex-wrap">
              <span className="inline-flex items-center gap-1">
                <span>Lead:</span>
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'SET_ACTIVE_WORKER', id: job.leadWorkerId })}
                  className="text-text-sub hover:text-primary transition-colors"
                  aria-label={`Open ${job.leadWorkerName} Worker workspace`}
                >
                  {job.leadWorkerName} <span className="text-primary">· Open worker →</span>
                </button>
              </span>
              {originConversation && <button type="button" onClick={() => dispatch({ type: 'SET_ACTIVE_CONV', id: originConversation.id })} className="text-primary hover:underline">Origin conversation →</button>}
              <button type="button" onClick={() => dispatch({ type: 'SET_VIEW', view: 'activity' })} className="text-primary hover:underline">Activity →</button>
              {job.supportingWorkerNames.length > 0 && (
                <span>
                  +{job.supportingWorkerNames.length} specialist
                </span>
              )}
              {job.routineId && (() => {
                const routine = (state.routines ?? []).find((r) => r.id === job.routineId);
                if (!routine) return null;
                return (
                  <>
                    <span className="text-text-dim">·</span>
                    <span>
                      Origin:{' '}
                      <button
                        onClick={() => {
                          dispatch({ type: 'SET_ACTIVE_JOB', id: null });
                          dispatch({ type: 'SET_ACTIVE_ROUTINE', id: routine.id });
                        }}
                        className="text-primary hover:underline"
                      >
                        {routine.title}
                      </button>
                    </span>
                  </>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Historical Jobs created before the orchestration guard may have model-written
            step labels claiming two Workers ran. Those labels are NOT execution proof. */}
        {productionConversation && !job.orchestrationSteps?.length && job.supportingWorkerIds.length===0 &&
          job.stages.some(stage=>/\b(?:researcher|scout|workers?)\b/i.test(stage.label)&&/\b(?:and|both|respective)\b/i.test(stage.label)) && (
          <p role="status" className="mt-3 text-xs text-warn">
            This earlier Job has unverified collaboration claims in its proposed progress labels. Only the Lead Worker is recorded; these labels are not proof of another Worker running.
          </p>
        )}
        {/* Progress */}
        <div className="mt-4">
          <ProgressBar stages={job.stages} unverifiedTeamClaims={productionConversation && !job.orchestrationSteps?.length && job.supportingWorkerIds.length===0 &&
            job.stages.some(stage=>/\b(?:researcher|scout|workers?)\b/i.test(stage.label)&&/\b(?:and|both|respective)\b/i.test(stage.label))} />
          {productionConversation && job.orchestrationSteps?.some(step=>step.kind==='specialist-research'&&step.status!=='completed') && (
            <p role="status" className="mt-2 text-xs text-warn">Research report available with incomplete specialist participation. See Team for exact completed, skipped or unavailable Workers.</p>
          )}
        </div>

        <JobCostPanel jobId={job.id} />
        <ServiceCostReviewPanel jobId={job.id} />

        {/* Tabs */}
        <div className="flex gap-0 mt-4 border-b border-border -mb-px">
          {workspaceTabs.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 text-xs font-medium capitalize border-b-2 -mb-px transition-colors ${
                activeTab === tab
                  ? 'border-primary text-text'
                  : 'border-transparent text-text-muted hover:text-text-sub'
              }`}
            >
              {tab === 'result' ? 'Result' : tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-hidden min-h-0">
        {activeTab === 'conversation' && (
          <div className="h-full flex flex-col">
            <div ref={messageScrollRef} data-workspace-scroll className="flex-1 min-h-0 overflow-y-auto px-5 py-5">
              <div className="max-w-2xl mx-auto space-y-4">
                {displayMessages.length === 0 && (
                  <div className="py-8 text-center">
                    <p className="text-sm text-text-sub mb-1">Ask questions about this job</p>
                    <p className="text-xs text-text-muted mb-5">
                      AgentPlace remains the narrator. Specialists contribute their evidence.
                    </p>
                    <div className="flex flex-wrap gap-2 justify-center">
                      {(productionConversation
                        ? ['What is the current status?', 'Show the evidence and sources.', 'What are the main risks?']
                        : ["Why is WIF ranked highest?", "What did Smart Money Scout find?", "Compare holder risk across the three."]
                      ).map((p) => (
                        <button
                          key={p}
                          onClick={() => setInput(p)}
                          className="text-xs text-text-muted border border-border rounded px-3 py-1.5 hover:text-text hover:bg-panel transition-colors"
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {displayMessages.map((msg) => {
                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-xl bg-panel-raised border border-border rounded-lg px-4 py-3">
                          <p className="text-sm text-text leading-relaxed">{msg.content}</p>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div key={msg.id} className="flex gap-3">
                      <div className="w-6 h-6 rounded border border-border bg-panel-raised flex items-center justify-center shrink-0 mt-0.5 overflow-hidden">
                        <AgentPlaceMark className="w-5 h-5" alt="" />
                      </div>
                      <div className="flex-1 min-w-0 text-text-sub">
                        {msg.isStreaming ? (
                          <span className="inline-flex gap-1 items-center h-4">
                            <span className="w-1 h-1 rounded-full bg-text-muted animate-pulse" />
                            <span className="w-1 h-1 rounded-full bg-text-muted animate-pulse" style={{ animationDelay: '150ms' }} />
                            <span className="w-1 h-1 rounded-full bg-text-muted animate-pulse" style={{ animationDelay: '300ms' }} />
                          </span>
                        ) : (
                          productionConversation && msg.id.startsWith('msg_job_result_') ? (
                            <ConversationResearchAnswer text={msg.content} title={job.title} complete={job.status === 'completed'} onViewWork={() => setActiveTab('result')} />
                          ) : <ResearchMarkdown text={msg.content} />
                        )}
                      </div>
                    </div>
                  );
                })}
                {productionConversation && durableConversation && (
                  <IntelligenceTaskStatus
                    conversationId={durableConversation.id}
                    latestAssistantAt={latestAssistantAt}
                  />
                )}

              </div>
            </div>
            <div className="border-t border-border px-5 py-4 shrink-0">
              <div className="max-w-2xl mx-auto">
                {!productionConversation && WEB_RUNTIME_SETTINGS.dataMode === 'api' ? <p className="text-xs text-text-muted mb-2">Guest preview · sign in to use live AI. Preview replies are not generated by a model.</p> : null}
                {productionConversation && !durableConversation && <p className="text-xs text-text-muted mb-2">The Job conversation is syncing. Please wait for the saved conversation before replying.</p>}
                <div className="relative rounded-lg border border-border bg-panel focus-within:border-primary/40 transition-colors">
                  <textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendMessage();
                      }
                    }}
                    placeholder="Ask about this job..."
                    rows={2}
                    className="w-full bg-transparent resize-none px-4 pt-3 pb-2 text-sm text-text placeholder-text-muted outline-none leading-relaxed"
                  />
                  <div className="flex items-center justify-between px-4 pb-3">
                    <div className="flex items-center gap-2"><span className="text-xs text-text-dim font-mono hidden md:inline">Shift+Enter for new line</span>{productionConversation && durableConversation && <ModelSelector conversationId={durableConversation.id} onChange={setModelSelection} />}</div>
                    <button
                      onClick={sendMessage}
                      disabled={!input.trim() || isStreaming || (productionConversation && !durableConversation)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-medium transition-all ${
                        input.trim() && !isStreaming
                          ? 'bg-primary text-white hover:bg-primary-hover'
                          : 'bg-panel-raised text-text-dim cursor-not-allowed'
                      }`}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14M12 5l7 7-7 7" />
                      </svg>
                      Send
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'activity' && (
          <div data-workspace-scroll className="overflow-y-auto h-full px-5 py-5">
            <div className="max-w-xl space-y-3">
              {productionConversation && <JobMethodologyPanel jobId={job.id} jobStatus={job.status} />}
              <p className="text-xs font-medium text-text-muted uppercase tracking-wider">Job activity</p>
              {jobEvents.length === 0 && <p className="text-xs text-text-muted">No events have been recorded for this Job yet.</p>}
              {jobEvents.map((event) => <div key={event.id} className="rounded-lg border border-border bg-panel px-4 py-3">
                <p className="text-sm text-text">{event.title}</p>
                <p className="mt-1 text-xs text-text-sub">{event.summary}</p>
                <p className="mt-2 text-[11px] text-text-muted">{event.timestamp.toLocaleString()} · {event.status}</p>
              </div>)}
              {originConversation && <button type="button" onClick={() => dispatch({ type: 'SET_ACTIVE_CONV', id: originConversation.id })} className="text-xs text-primary hover:underline">Open origin conversation →</button>}
            </div>
          </div>
        )}

        {activeTab === 'team' && (
          <div data-workspace-scroll className="overflow-y-auto h-full px-5 py-5">
            <div className="max-w-xl space-y-3">
              <p className="text-xs text-text-muted mb-4">
                AgentPlace assembled the smallest competent team for this job. Supporting workers are
                not added to your permanent workforce.
              </p>
              {productionConversation && routeDecision && (
                <details className="border border-border rounded-lg bg-panel px-4 py-3">
                  <summary className="cursor-pointer text-xs font-medium text-primary focus-visible:outline-2 focus-visible:outline-primary">
                    How AgentPlace routed this job
                  </summary>
                  <div className="mt-3 space-y-3">
                    <p className="text-xs text-text-sub leading-relaxed">{routeDecision.routingExplanation}</p>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span className="rounded border border-border px-2 py-1 text-text-muted">{routeDecision.intentDomain}</span>
                      <span className={`rounded border px-2 py-1 ${routeDecision.status === 'routable' ? 'border-accent/30 text-accent' : routeDecision.status === 'partially-routable' ? 'border-warn/30 text-warn' : 'border-danger/30 text-danger'}`}>
                        {routeDecision.status === 'partially-routable' ? 'Partially routable' : routeDecision.status === 'routable' ? 'Routable' : 'Blocked'}
                      </span>
                      <span className="rounded border border-border px-2 py-1 text-text-muted">Read-only · no financial authority</span>
                    </div>
                    <div className="space-y-2">
                      {routeDecision.capabilityRoutes.filter((capability) => capability.required).map((capability) => (
                        <div key={capability.capabilityId} className="rounded border border-border-dim px-3 py-2">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-text">{capability.capabilityName}</p>
                              <p className="text-[11px] text-text-muted mt-0.5 break-words">{capability.capabilityId}</p>
                            </div>
                            <span className={`text-[11px] shrink-0 ${capability.status === 'routable' ? 'text-accent' : capability.status === 'blocked' ? 'text-danger' : 'text-warn'}`}>
                              {capability.status === 'routable' ? 'Routable' : capability.status === 'blocked' ? 'Blocked' : 'Unavailable'}
                            </span>
                          </div>
                          <p className="text-[11px] text-text-sub mt-1.5 leading-relaxed">{capability.reason}</p>
                          {capability.selectedProvider && capability.selectedProvider !== 'agentplace' && (
                            <p className="text-[11px] text-text-muted mt-1">Provider: {capability.selectedProvider}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </details>
              )}
              {productionConversation && intelligenceEvidence.length > 0 && (
                <details className="border border-border rounded-lg bg-panel px-4 py-3">
                  <summary className="cursor-pointer text-xs font-medium text-primary focus-visible:outline-2 focus-visible:outline-primary">
                    Structured crypto intelligence · {intelligenceEvidence.length}
                  </summary>
                  <div className="mt-3 space-y-2">
                    <p className="text-[11px] text-text-muted leading-relaxed">Provider-attributed read-only evidence preserved for this Job. A provider signal is evidence, not an instruction or financial authorization.</p>
                    {(() => {
                      const total=summarizeJobRequestMetrics(intelligenceEvidence);
                      return total ? (
                        <div className="rounded-md border border-border-dim bg-panel/60 px-3 py-2" aria-label="Recorded provider request activity">
                          <p className="text-[11px] font-medium text-text">Provider request activity · this Job</p>
                          <p className="text-[11px] text-text-sub mt-1">
                            {total.outboundAttempts} outbound attempts · {total.cacheReuses} shared reads · {total.scheduledRetries} scheduled retries · {total.errors} HTTP/parse failures
                          </p>
                          <p className="text-[11px] text-text-muted mt-1">Measured within {total.instrumentedEvidence} instrumented evidence records. Attempts are not billed API calls or verified cost savings. Older records may lack telemetry.</p>
                        </div>
                      ) : null;
                    })()}
                    {intelligenceEvidence.slice(0, 24).map((item) => (
                      <div key={item.id} className="rounded border border-border-dim px-3 py-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-text">{item.subjectQuery} · {item.capabilityId}</p>
                            <p className="text-[11px] text-text-muted mt-0.5">{item.provider}{item.network ? ` · ${item.network}` : ''}</p>
                          </div>
                          <span className={`text-[11px] shrink-0 ${item.status === 'verified' ? 'text-accent' : item.status === 'partial' ? 'text-warn' : 'text-danger'}`}>
                            {item.status === 'verified' ? 'Verified evidence' : item.status === 'partial' ? 'Partial' : item.status === 'error' ? 'Provider error' : 'Unavailable'}
                          </span>
                        </div>
                        <p className="text-[11px] text-text-sub mt-1.5 leading-relaxed">{item.summary}</p>
                        {(() => {
                          const usage=evidenceRequestMetrics(item.data);
                          return usage ? <p className="text-[11px] text-text-muted mt-1" aria-label="Provider request count">
                            Outbound attempts: {usage.outboundAttempts} · shared read: {usage.cacheReuses} · retries: {usage.scheduledRetries} · HTTP/parse failures: {usage.errors}
                          </p> : null;
                        })()}
                        {item.limitations.length > 0 && <p className="text-[11px] text-text-muted mt-1">Limit: {item.limitations[0]}</p>}
                        {item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="text-[11px] text-primary hover:underline mt-1 inline-block">Open provider evidence ↗</a>}
                      </div>
                    ))}
                  </div>
                </details>
              )}
              {productionConversation && (job.orchestrationSteps?.length ?? 0)>0 && (
                <section aria-label="Recorded Worker participation" className="rounded-lg border border-border bg-panel/40 p-3 space-y-2">
                  <h3 className="text-sm font-semibold text-text">Executed collaboration plan</h3>
                  <p className="text-xs text-text-muted">These are persisted runtime steps, not an AI-generated description of a team. Skipped or failed Workers made no verified contribution.</p>
                  <ol className="space-y-2">
                    {job.orchestrationSteps?.map(step=>(
                      <li key={step.id} className="rounded border border-border/80 p-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-text">{step.kind === 'lead-synthesis' ? `${job.leadWorkerName} · synthesis` : step.kind === 'provider-evidence' ? 'Structured provider evidence' : `${job.supportingWorkerNames[job.supportingWorkerIds.indexOf(step.workerId ?? '')] ?? 'Supporting Worker'} · independent research`}</span>
                          <span className={step.status === 'completed' ? 'text-accent' : step.status === 'failed' ? 'text-danger' : step.status === 'skipped' ? 'text-warn' : 'text-text-sub'}>{step.status === 'completed' ? 'Completed' : step.status === 'skipped' ? (step.kind === 'provider-evidence' ? 'No usable structured evidence' : 'Not run · budget limit') : step.status === 'failed' ? 'Unavailable' : step.status === 'running' ? 'Working' : 'Pending'}</span>
                        </div>
                        <p className="text-text-muted mt-1">{step.purpose}</p>
                        {step.sourceCount > 0 && <p className="text-text-muted mt-1">{step.sourceCount} source references preserved</p>}
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              <div className="border border-border rounded-lg bg-panel px-4 py-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-semibold text-text">{job.leadWorkerName}</span>
                  <span className="text-xs text-primary border border-primary/30 rounded px-1.5 py-0.5">Lead</span>
                </div>
                <p className="text-xs text-text-sub">{productionConversation ? 'Research and synthesis' : 'Meme coin opportunity analysis · Synthesis'}</p>
                <button
                  onClick={() => dispatch({ type: 'SET_ACTIVE_WORKER', id: job.leadWorkerId })}
                  className="text-xs text-primary hover:underline mt-2 block"
                >
                  Open {job.leadWorkerName} workspace →
                </button>
              </div>
              {job.supportingWorkerNames.map((name, index) => (
                <div key={`${name}-${index}`} className="border border-border rounded-lg bg-panel px-4 py-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-semibold text-text">{name}</span>
                    <span className="text-xs text-text-muted border border-border rounded px-1.5 py-0.5">Supporting</span>
                  </div>
                  {productionConversation ? <p className="text-xs text-text-muted mt-1">Supporting specialist · no additional financial authority</p> : <><p className="text-xs text-text-sub">Wallet-quality analysis · Smart-money signals</p><p className="text-xs text-text-muted mt-1">Temporary · not in your permanent workforce</p></>}
                  {job.supportingWorkerIds[index] && (
                    <button
                      type="button"
                      onClick={() => dispatch({ type: 'SET_ACTIVE_WORKER', id: job.supportingWorkerIds[index]! })}
                      className="text-xs text-primary hover:underline mt-2"
                    >
                      Open {name} workspace →
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'result' && (
          <div className={productionConversation ? 'h-full min-h-0' : 'overflow-y-auto h-full px-5 py-5'}>
            <div className={productionConversation ? 'h-full min-h-0' : 'max-w-xl'}>
              {productionConversation && (researchAnswer ? (
                <ResearchReport key={job.id} title={job.title} answer={researchAnswer} sources={evidenceSources} updatedAt={job.updatedAt} />
              ) : <p className="text-sm text-text-muted">Research output will appear here when the Worker publishes its result.</p>)}
              {job.result && !productionConversation && <>
              <div className="flex items-center gap-2 mb-4">
                <svg className="w-4 h-4 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-sm font-medium text-accent">{job.result.label}</span>
              </div>

              <div className="space-y-3 mb-5">
                {job.result.items.map((item) => (
                  <div key={item.label} className="border border-border rounded-lg bg-panel px-4 py-4">
                    <div className="flex items-start justify-between gap-3 mb-1.5">
                      <span className="text-sm font-semibold text-text font-mono">{item.label}</span>
                    </div>
                    <p className="text-xs font-medium text-text-sub mb-1.5">{item.headline}</p>
                    <p className="text-xs text-text-muted leading-relaxed">{item.detail}</p>
                  </div>
                ))}
              </div>

              <div className="border border-border-dim rounded-lg bg-panel-raised px-4 py-4">
                <p className="text-xs font-medium text-text-muted uppercase tracking-wider mb-2">Synthesis</p>
                <p className="text-sm text-text-sub leading-relaxed">{job.result.summary}</p>
              </div>

              {!productionConversation && <div className="mt-4 flex items-center gap-1.5">
                <svg className="w-3 h-3 text-text-dim" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="9" strokeWidth={1.8} />
                  <path strokeLinecap="round" strokeWidth={1.8} d="M12 8v4M12 16h.01" />
                </svg>
                <p className="text-xs text-text-dim">
                  Illustrative prototype data. Not financial advice.
                </p>
              </div>}

              {!job.routineId && (!productionConversation || leadWorker) && (
                <div className="mt-4 border border-border-dim rounded-lg px-4 py-3">
                  <p className="text-xs text-text-muted mb-2">This type of research could run on a schedule.</p>
                  <button
                    onClick={() => {
                      if (WEB_RUNTIME_SETTINGS.dataMode === 'api') {
                        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
                        void makeJobRecurring(job.id, timeZone)
                          .then((routine) => {
                            dispatch({ type: 'ADD_ROUTINE', routine });
                            dispatch({ type: 'SET_ACTIVE_JOB', id: null });
                            dispatch({ type: 'SET_ACTIVE_ROUTINE', id: routine.id });
                          })
                          .catch((error) => console.error('Make this recurring failed', error));
                        return;
                      }
                      dispatch({ type: 'SET_ACTIVE_JOB', id: null });
                      dispatch({ type: 'SET_ACTIVE_WORKER', id: job.leadWorkerId });
                    }}
                    className="text-xs text-primary hover:underline"
                  >
                    Make this recurring →
                  </button>
                </div>
              )}
              </>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
