import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { useAppState, useDispatch, uid } from '../state/AppContext';
import { ResearchMarkdown } from './ResearchMarkdown';
import { scrollConversationToEnd, scrollPanelToTarget } from '../platform/scroll';
import type { WorkerDraftData, CollaboratorConfig } from '../state/types';
import { createCreatorWorker, createCreatorWorkerVersion, fetchCreatorKnowledge, fetchCreatorBuilderSession, fetchCreatorExpertiseHistory, type CreatorExpertiseHistory, interpretCreatorBuilderTurn, publishCreatorAsset, saveCreatorBuilderSession, testCreatorWorker, type CreatorBuilderTurnResult, CREATOR_BUILDER_MESSAGE_LIMIT } from '../platform/creatorApi';
import { installDurableWorker, updateDurableWorkerVersion } from '../platform/workApi';
import { WorkerCreateStart } from './WorkerCreateStart';
import { initialWorkerJobContract, WORKER_CREATION_STARTERS } from '../platform/workerCreationStart';
import { appendBuilderSuggestion, builderDraftChangeSections, builderInputProblem, builderTemplateInstruction, builderTurnMode } from '../platform/builderConversation';
import { builderProcessingDetail, type BuilderProcessingPhase } from '../platform/builderProcessing';
import { isBuilderConversationNearBottom, showBuilderScrollAwayStatus } from '../platform/builderScroll';
import { CreatorScenarioStudio } from './CreatorScenarioStudio';
import { CreatorKnowledgeLibrary } from './CreatorKnowledgeLibrary';
import { builderLifecycleIntent, builderReadiness, knowledgeSelectionPending, adaptiveBuilderHint, type BuilderAdaptiveHint, type BuilderLifecycleIntent } from '../platform/builderLifecycle';

// ── Draft initial state ───────────────────────────────────────────────────────

const EMPTY_DRAFT: WorkerDraftData = {
  name: '',
  jobContract: '',
  responsibilities: [],
  antiJobs: [],
  method: [],
  collaborators: [],
  capabilities: [],
  routineTemplates: [],
  authorityDefault: 'Research & recommend only · No wallet authority',
  serviceBudget: 'Configured separately per user or Routine',
  testCases: [],
  testResults: [],
  networks: [],
  pricing: { type: 'free' },
};

function seedDraftForBuilder(text:string):WorkerDraftData {
  return {
    ...EMPTY_DRAFT,
    name:'Untitled Creator Worker',
    jobContract:initialWorkerJobContract(text),
    responsibilities:['Research the requested domain using available evidence','Separate observed evidence from inference','Return a concise result with limitations'],
    antiJobs:['Do not move funds or sign transactions','Do not present unsupported claims as facts'],
    capabilities:[],
  };
}

// ── Builder conversation ─────────────────────────────────────────────────────

type BuilderStep = 'idle' | 'initial-response' | 'collaborators-added' | 'teach-prompt' | 'teach-response' | 'testing' | 'runtime-test-launched' | 'editing' | 'private-saved' | 'public-saved';

interface BuilderMessage {
  id: string;
  role: 'user' | 'builder';
  content: string;
}

// ── Live Worker Draft Panel ───────────────────────────────────────────────────

function DraftSection({ title, children, collapsible, defaultOpen = true }: {
  title: string;
  children: React.ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-border-dim last:border-0">
      <button
        onClick={() => collapsible && setOpen(!open)}
        className={`w-full flex items-center justify-between px-5 py-3 text-left ${collapsible ? 'hover:bg-panel-raised cursor-pointer' : 'cursor-default'}`}
      >
        <span className="text-[11px] font-semibold tracking-[0.015em] text-text-muted">{title}</span>
        {collapsible && (
          <svg className={`w-3 h-3 text-text-dim transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        )}
      </button>
      {open && <div className="px-5 pb-4">{children}</div>}
    </div>
  );
}

function CreatorUserMessage({ content }: { content: string }) {
  const [expanded, setExpanded] = useState(false);
  const longBrief = content.length > 450;
  return (
    <div className="rounded-2xl px-4 py-3 text-sm leading-[1.75] bg-primary/90 text-white rounded-br-md min-w-0 shadow-sm">
      <div
        className="whitespace-pre-wrap break-words"
        style={longBrief && !expanded ? { display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : undefined}
      >
        {content}
      </div>
      {longBrief && (
        <button type="button" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded}
          className="text-xs font-medium mt-2 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-white">
          {expanded ? 'Show less' : 'Show full brief'}
        </button>
      )}
    </div>
  );
}

function LiveDraftPanel({ draft, step, testJobId, history, activeRevisionNo }: {
  draft: WorkerDraftData; step: BuilderStep; testJobId?: string;
  history: CreatorExpertiseHistory[]; activeRevisionNo?: number;
}) {
  const [showHistory, setShowHistory] = useState(false);
  const kindNames:Record<string,string>={rule:'Decision rules',exception:'Exceptions',example:'Examples',evidence:'Evidence requirements'};
  const hasContent = draft.name || draft.jobContract || draft.responsibilities.length > 0;

  if (!hasContent) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center px-6">
          <div className="w-10 h-10 rounded-full bg-panel-raised border border-border flex items-center justify-center mx-auto mb-3">
            <svg className="w-5 h-5 text-text-dim" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
          </div>
          <p className="text-xs text-text-dim">Worker Draft appears here</p>
        </div>
      </div>
    );
  }


  return (
    <div className="h-full min-h-0 overflow-y-auto overscroll-contain">
      <div className="px-5 py-5 border-b border-border-dim bg-gradient-to-b from-primary/[0.075] to-transparent">
        <p className="text-[11px] font-medium text-text-muted mb-2">Your Worker · Live draft</p>
        <h2 className="text-lg font-semibold text-text tracking-tight break-words">{draft.name || 'Untitled Worker'}</h2>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <span className="rounded-full border border-accent/25 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent">{draft.authorityDefault.toLowerCase().includes('no wallet authority') ? 'No wallet authority' : 'Review authority'}</span>
          <span className="rounded-full border border-border px-2.5 py-1 text-[11px] text-text-sub">{draft.pricing.type === 'free' ? 'Free' : 'Pricing configured'}</span>
          <span className="rounded-full border border-border px-2.5 py-1 text-[11px] text-text-sub">{testJobId ? 'Test started' : 'Not tested'}</span>
        </div>
        <p className="text-xs text-text-muted leading-relaxed mt-3">This is a creator draft, not an activated Worker. Capabilities are requested, not proof of live provider availability.</p>
      </div>

      <DraftSection title="Job Contract">
        <p className="text-[13px] text-text-sub leading-[1.75]">{draft.jobContract || '—'}</p>
      </DraftSection>

      {draft.responsibilities.length > 0 && (
        <DraftSection title="Responsibilities">
          <ul className="space-y-1">
            {draft.responsibilities.map((r) => (
              <li key={r} className="text-[13px] text-text-sub leading-[1.65] flex items-start gap-2">
                <span className="text-text-dim mt-0.5 shrink-0">·</span>{r}
              </li>
            ))}
          </ul>
        </DraftSection>
      )}

      {draft.antiJobs.length > 0 && (
        <DraftSection title="Anti-jobs" collapsible defaultOpen={false}>
          <ul className="space-y-1">
            {draft.antiJobs.map((a) => (
              <li key={a} className="text-[13px] text-text-sub leading-[1.65] flex items-start gap-2">
                <span className="text-danger mt-0.5 shrink-0">—</span>{a}
              </li>
            ))}
          </ul>
        </DraftSection>
      )}

      {draft.method.length > 0 && (
        <DraftSection title="Method / Expertise">
          {draft.expertise?.length ? (
            <div className="space-y-4">
              <p className="text-[11px] text-text-muted">Private, versioned teaching instructions. These are not deterministic financial controls or verified data sources.</p>
              {(['rule','exception','evidence','example'] as const).map((kind)=>{
                const entries=draft.expertise?.filter((entry)=>entry.kind===kind)??[];
                if(!entries.length)return null;
                return <div key={kind} className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-text-sub">{kindNames[kind]} · {entries.length}</p>
                  {entries.map((entry)=><div key={entry.id} className="rounded-xl border border-border-dim bg-panel-raised/50 p-3">
                    <p className="text-[13px] text-text-sub leading-[1.65] whitespace-pre-wrap break-words">{entry.text}</p>
                    <p className="mt-2 text-[10px] text-text-dim">Revision {entry.revision} · {entry.source==='legacy'?'Imported from existing methodology':'Captured in Builder conversation'} · <span className="font-mono">{entry.id.slice(0,12)}</span></p>
                  </div>)}
                </div>;
              })}
            </div>
          ) : (
            <ul className="space-y-1">
              {draft.method.map((m)=><li key={m} className="text-[13px] text-text-sub leading-[1.65] flex items-start gap-2"><span className="text-accent mt-0.5 shrink-0">→</span>{m}</li>)}
            </ul>
          )}
        </DraftSection>
      )}

      {history.length>0 && (
        <DraftSection title="Draft history" collapsible defaultOpen={false}>
          <button type="button" onClick={()=>setShowHistory((value)=>!value)} aria-expanded={showHistory}
            className="text-xs text-primary underline underline-offset-2">
            {showHistory?'Hide recent revisions':'Show recent revisions'}
          </button>
          <p className="text-[11px] text-text-muted mt-1">Current saved draft revision {activeRevisionNo??'—'}. History is private and read-only here; ask Builder to revise or undo a change.</p>
          {showHistory && <ol className="mt-3 space-y-2">
            {history.slice(0,10).map((revision)=><li key={revision.revisionNo} className="rounded-lg border border-border-dim p-2">
              <span className="text-xs text-text-sub">Draft revision {revision.revisionNo}</span>
              <span className="block text-[11px] text-text-dim">{revision.counts.rules} rules · {revision.counts.exceptions} exceptions · {revision.counts.evidence} evidence · {revision.counts.examples} examples</span>
            </li>)}
          </ol>}
        </DraftSection>
      )}

      {draft.collaborators.length > 0 && (
        <DraftSection title="Collaborators">
          <div className="space-y-2">
            {draft.collaborators.map((c) => (
              <div key={c.id} className="bg-panel-raised border border-border-dim rounded px-3 py-2">
                <p className="text-xs font-medium text-text">{c.pinnedWorkerName ?? c.role}</p>
                <p className="text-[10px] text-text-muted">{c.roleBased ? 'Role-based selection' : 'Pinned'} · {c.whenUsed}</p>
                <p className="text-[10px] text-text-dim mt-0.5">{c.authorityBoundary}</p>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-text-dim mt-2">Collaborators do not inherit this Worker's wallet authority.</p>
        </DraftSection>
      )}

      {draft.capabilities.length > 0 && (
        <DraftSection title="Capabilities" collapsible defaultOpen={false}>
          <div className="flex flex-wrap gap-1.5">
            {draft.capabilities.map((c) => (
              <span key={c} className="text-[10px] font-mono text-text-muted bg-panel border border-border-dim rounded px-2 py-0.5">{c}</span>
            ))}
          </div>
        </DraftSection>
      )}

      <DraftSection title="Routines" collapsible defaultOpen={false}>
        <p className="text-xs text-text-dim">None by default</p>
      </DraftSection>

      <DraftSection title="Authority Default">
        <p className="text-xs text-text-sub">{draft.authorityDefault}</p>
        <p className="text-[10px] text-text-dim mt-1">End-user authority is configured separately and not set by this default.</p>
      </DraftSection>

      <DraftSection title="Budget" collapsible defaultOpen={false}>
        <p className="text-xs text-text-dim">{draft.serviceBudget}</p>
      </DraftSection>

      <DraftSection title="Tests" collapsible defaultOpen={step === 'runtime-test-launched' || step === 'private-saved' || step === 'public-saved'}>
        {testJobId ? (
          <div>
            <p className="text-xs text-accent">Real sandbox Job launched</p>
            <p className="text-[10px] text-text-dim mt-1">Open the Job to inspect routing, evidence and result. A test does not self-certify safety.</p>
          </div>
        ) : (
          <p className="text-xs text-text-dim">Not run yet</p>
        )}
      </DraftSection>

      <DraftSection title="Networks" collapsible defaultOpen={false}>
        <div className="flex flex-wrap gap-1.5">
          {draft.networks.map((n) => (
            <span key={n} className="text-[10px] font-mono text-text-muted bg-panel border border-border-dim rounded px-2 py-0.5">{n}</span>
          ))}
        </div>
      </DraftSection>

      <DraftSection title="Pricing" collapsible defaultOpen={false}>
        <p className="text-xs text-text-dim">{draft.pricing.type === 'free' ? 'Free' : draft.pricing.label ?? 'Paid'}</p>
      </DraftSection>
    </div>
  );
}

// ── Main AgentBuilder component ────────────────────────────────────────────────


function stepForVisibility(visibility: string | undefined): BuilderStep {
  return visibility === 'public' ? 'public-saved' : visibility === 'private' || visibility === 'unlisted' ? 'private-saved' : 'initial-response';
}

function normalizeBuilderStep(value: string, visibility: string | undefined, hasTestJob: boolean): BuilderStep {
  const supported: BuilderStep[] = ['idle','initial-response','collaborators-added','teach-prompt','teach-response','testing','runtime-test-launched','editing','private-saved','public-saved'];
  if (!supported.includes(value as BuilderStep)) return stepForVisibility(visibility);
  if (value === 'testing') return hasTestJob ? 'runtime-test-launched' : stepForVisibility(visibility);
  return value as BuilderStep;
}

function draftSignature(draft: WorkerDraftData): string {
  return JSON.stringify({
    name:draft.name,jobContract:draft.jobContract,responsibilities:draft.responsibilities,antiJobs:draft.antiJobs,method:draft.method,expertise:draft.expertise??null,
    collaborators:draft.collaborators.map((item)=>({role:item.role,pinnedWorkerId:item.pinnedWorkerId??null,roleBased:item.roleBased,whenUsed:item.whenUsed,contextShared:item.contextShared,required:item.required,fallback:item.fallback??null,authorityBoundary:item.authorityBoundary})),
    capabilities:draft.capabilities,authorityDefault:draft.authorityDefault,networks:draft.networks,lineageSourceId:draft.lineageSourceId??null,lineageSourceName:draft.lineageSourceName??null,lineageSourceCreator:draft.lineageSourceCreator??null,
  });
}

export function AgentBuilder({ onDraftCreated }: { onDraftCreated: (id: string) => void }) {
  const state = useAppState();
  const dispatch = useDispatch();
  const initialAsset = state.activeCreationId ? (state.creatorAssets ?? []).find((asset) => asset.id === state.activeCreationId) : undefined;
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<BuilderMessage[]>([]);
  const [draft, setDraft] = useState<WorkerDraftData>(initialAsset?.workerDraft ?? EMPTY_DRAFT);
  const [savedAssetId, setSavedAssetId] = useState<string | undefined>(initialAsset?.id);
  const [testJobId, setTestJobId] = useState<string | undefined>();
  const [step, setStep] = useState<BuilderStep>(initialAsset?.workerDraft ? stepForVisibility(initialAsset.visibility) : 'idle');
  const [teachMode, setTeachMode] = useState(false);
  const [expertiseHistory, setExpertiseHistory] = useState<CreatorExpertiseHistory[]>([]);
  const [activeRevisionNo, setActiveRevisionNo] = useState<number | undefined>();
  const activeRevisionNoRef = useRef<number | undefined>(undefined);
  const [showDetailedSetup, setShowDetailedSetup] = useState(false);
  const [showTemplateLibrary, setShowTemplateLibrary] = useState(false);
  const [showReleasePanel, setShowReleasePanel] = useState(false);
  const [lifecycleProposal,setLifecycleProposal]=useState<BuilderLifecycleIntent|null>(null);
  const [lifecycleNotice,setLifecycleNotice]=useState('');
  const [adaptiveHint,setAdaptiveHint]=useState<BuilderAdaptiveHint>(null);
  const actionMenuRef=useRef<HTMLDetailsElement>(null);
  const [reviewBusy,setReviewBusy]=useState(false);
  const reviewBusyRef=useRef(false);
  function acquireReviewOperation():boolean {
    if(reviewBusyRef.current||pendingTurnRef.current)return false;
    reviewBusyRef.current=true;setReviewBusy(true);return true;
  }
  function releaseReviewOperation(){reviewBusyRef.current=false;setReviewBusy(false);}
  const [suggestedScenario, setSuggestedScenario] = useState<{scenario:string;expected:string} | null>(null);
  const [focusScenario,setFocusScenario]=useState(false);
  const reviewPanelRef=useRef<HTMLDivElement>(null);
  const scenarioStudioRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{setSuggestedScenario(null);setLifecycleProposal(null);setLifecycleNotice('');setAdaptiveHint(null);},[state.activeCreationId]);
  const [restoreIssue, setRestoreIssue] = useState<string | null>(null);
  const [composerNotice, setComposerNotice] = useState('');
  const [saveStatus, setSaveStatus] = useState<'unsaved' | 'saving' | 'saved' | 'error'>('unsaved');
  const [mobileTab, setMobileTab] = useState<'chat' | 'draft'>('chat');
  useLayoutEffect(()=>{
    if(focusScenario&&showReleasePanel&&scrollPanelToTarget(reviewPanelRef.current,scenarioStudioRef.current))setFocusScenario(false);
  },[focusScenario,showReleasePanel,mobileTab,savedAssetId]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [processingPhase, setProcessingPhase] = useState<BuilderProcessingPhase | null>(null);
  const [isAtLatest, setIsAtLatest] = useState(true);
  const [hasUnreadBuilderReply, setHasUnreadBuilderReply] = useState(false);
  const [failedInitialBrief, setFailedInitialBrief] = useState<string | null>(null);
  const [failedBuilderTurn, setFailedBuilderTurn] = useState<{ text:string; mode:'teach'|'edit' } | null>(null);
  const [sessionReady, setSessionReady] = useState(!state.activeCreationId);
  const messageScrollRef = useRef<HTMLDivElement>(null);
  // Follow new messages by default, but respect creators who scroll up to read
  // their previous decisions while a Builder request is running.
  const followLatestRef = useRef(true);
  const wasProcessingRef = useRef(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const assetCreationPromiseRef = useRef<Promise<string> | null>(null);
  // Block a second model call before React has committed the disabled send state.
  const pendingTurnRef = useRef(false);
  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  // Prevent a newly created asset's route update from reloading its still-active
  // Builder transcript over a pending model request.
  const justCreatedIdRef = useRef<string | null>(null);
  const saveSequenceRef = useRef(0);
  const lastPersistedDraftSignatureRef = useRef(initialAsset?.workerDraft ? draftSignature(initialAsset.workerDraft) : '');

  function handleBuilderConversationScroll() {
    const nearLatest = isBuilderConversationNearBottom(messageScrollRef.current);
    followLatestRef.current = nearLatest;
    setIsAtLatest(nearLatest);
    if (nearLatest) setHasUnreadBuilderReply(false);
  }

  function goToLatestBuilderActivity() {
    followLatestRef.current = true;
    scrollConversationToEnd(messageScrollRef.current);
    setIsAtLatest(true);
    setHasUnreadBuilderReply(false);
  }

  useLayoutEffect(() => {
    // Keep the single inline pending reply visible when the creator is following
    // the latest conversation. Never pull them back down after they scroll away.
    if (followLatestRef.current) {
      scrollConversationToEnd(messageScrollRef.current);
      setIsAtLatest(true);
    } else {
      setIsAtLatest(isBuilderConversationNearBottom(messageScrollRef.current));
    }
  }, [messages, isStreaming, processingPhase, showTemplateLibrary]);

  useEffect(() => {
    if (isStreaming) {
      wasProcessingRef.current = true;
      return;
    }
    // When the creator was reviewing older messages as the reply arrived,
    // replace the working fallback with a small unread-reply jump control.
    if (wasProcessingRef.current && !followLatestRef.current) {
      setHasUnreadBuilderReply(true);
    }
    wasProcessingRef.current = false;
  }, [isStreaming]);

  useEffect(() => {
    if (!input.trim()) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [input]);

  useEffect(() => {
    const assetId = state.activeCreationId;
    if (!assetId) {
      setRestoreIssue(null);
      setSessionReady(true);
      return;
    }
    if (justCreatedIdRef.current === assetId) {
      justCreatedIdRef.current = null;
      return;
    }
    const asset = (state.creatorAssets ?? []).find((item) => item.id === assetId);
    if (!asset?.workerDraft) {
      // A bookmarked Builder route can arrive before authenticated Creator
      // assets have finished hydrating. Never turn it into a blank new Worker.
      setSessionReady(false);
      setRestoreIssue(state.user ? 'This Worker is not available in your creations. Check your account or open My creations.' : 'Opening your saved Worker. Sign in if required.');
      return;
    }
    let cancelled = false;
    setRestoreIssue(null);
    setSessionReady(false);
    setSavedAssetId(asset.id);
    setDraft(asset.workerDraft);
    activeRevisionNoRef.current=undefined;
    setActiveRevisionNo(undefined);
    setExpertiseHistory([]);
    void fetchCreatorExpertiseHistory(asset.id).then((revisions)=>{
      if(!cancelled)setExpertiseHistory(revisions);
    }).catch(()=>{ /* History is optional; do not block draft restore. */ });
    lastPersistedDraftSignatureRef.current = draftSignature(asset.workerDraft);
    void fetchCreatorBuilderSession(asset.id).then((session) => {
      if (cancelled) return;
      if (session) {
        activeRevisionNoRef.current=session.activeRevisionNo;
        setActiveRevisionNo(session.activeRevisionNo);
        setMessages(session.messages);
        setDraft(session.draft);
        setStep(normalizeBuilderStep(session.step, asset.visibility, Boolean(session.testJobId)));
        setTeachMode(session.teachMode);
        setTestJobId(session.testJobId);
        setSaveStatus('saved');
      } else {
        setSaveStatus('unsaved');
        setMessages([{
          id: uid(),
          role: 'builder',
          content: `Reopened **${asset.workerDraft?.name ?? 'your Worker'}**. Your saved draft${asset.workerDraft?.method.length ? ' and creator-authored Method / Expertise' : ''} are intact. You can keep editing, run a real sandbox test, or change its visibility.`,
        }]);
        setStep(stepForVisibility(asset.visibility));
        setTeachMode(false);
        setTestJobId(undefined);
      }
    }).catch((error) => {
      if (cancelled) return;
      console.error('Could not restore Agent Builder conversation', error);
      setSaveStatus('error');
      setMessages([{
        id: uid(),
        role: 'builder',
        content: `Reopened **${asset.workerDraft?.name ?? 'your Worker'}**. The saved draft is available, but the earlier Builder transcript could not be restored. You can continue editing from here.`,
      }]);
      setStep(stepForVisibility(asset.visibility));
    }).finally(() => {
      if (!cancelled) setSessionReady(true);
    });
    return () => { cancelled = true; };
  }, [state.activeCreationId, initialAsset?.id, state.user?.id]);

  useEffect(() => {
    if (!sessionReady || !savedAssetId || !state.user || isStreaming || reviewBusy) return;
    if (messages.some((message) => !message.content.trim())) return;
    const saveSequence = ++saveSequenceRef.current;
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      const snapshot = { step, teachMode, ...(testJobId ? { testJobId } : {}), draft, messages };
      saveQueueRef.current = saveQueueRef.current.catch(() => undefined).then(async () => {
        const saved=await saveCreatorBuilderSession(savedAssetId, {...snapshot,...(activeRevisionNoRef.current===undefined?{}:{expectedRevisionNo:activeRevisionNoRef.current})});
        activeRevisionNoRef.current=saved.activeRevisionNo;
        setActiveRevisionNo(saved.activeRevisionNo);
        if (saveSequence === saveSequenceRef.current) {
          setSaveStatus('saved');
          if (draft.name && draft.name !== 'Untitled Creator Worker') {
            dispatch({type: 'UPDATE_CREATOR_ASSET', assetId: savedAssetId, updates: {draftDisplayName: draft.name}});
          }
        }
      }).catch((error) => {
        console.error('Could not persist Agent Builder conversation', error);
        if (saveSequence === saveSequenceRef.current) setSaveStatus('error');
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [sessionReady, savedAssetId, state.user, isStreaming, reviewBusy, messages, draft, step, teachMode, testJobId]);

  function addBuilderMessage(content: string) {
    setMessages((prev) => [...prev, { id: uid(), role: 'builder', content }]);
    setIsStreaming(false);
  }

  function addUserChoice(content: string) {
    setMessages((prev) => [...prev, { id: uid(), role: 'user', content }]);
  }

  function streamBuilderMessage(content: string) {
    // Local guidance is immediate; do not simulate model streaming or display
    // a fake AI-work state for a message generated entirely in the browser.
    addBuilderMessage(content);
  }

  async function ensureSavedWorker(draftToSave: WorkerDraftData): Promise<string> {
    if (savedAssetId) return savedAssetId;
    if (assetCreationPromiseRef.current) return assetCreationPromiseRef.current;
    const promise = createCreatorWorker({ ...draftToSave, testResults: [] }).then((asset) => {
      setSavedAssetId(asset.id);
      activeRevisionNoRef.current=undefined;
      setActiveRevisionNo(undefined);
      justCreatedIdRef.current = asset.id;
      dispatch({ type: 'ADD_CREATOR_ASSET', asset });
      // /create/worker/<id> makes reload, bookmarks and browser Back
      // recover this precise owner-scoped draft instead of a new Builder.
      // Mark this specific handoff before routing so the pending first turn
      // stays on the same mounted Builder rather than an empty restore view.
      onDraftCreated(asset.id);
      dispatch({ type: 'SET_ACTIVE_CREATION', id: asset.id });
      lastPersistedDraftSignatureRef.current = draftSignature(asset.workerDraft ?? draftToSave);
      setSessionReady(true);
      return asset.id;
    }).finally(() => {
      assetCreationPromiseRef.current = null;
    });
    assetCreationPromiseRef.current = promise;
    return promise;
  }

  async function ensureCurrentWorkerVersion(assetId: string, draftToSave: WorkerDraftData): Promise<void> {
    const nextSignature = draftSignature(draftToSave);
    if (nextSignature === lastPersistedDraftSignatureRef.current) return;
    if(initialAsset?.visibility==='public'||initialAsset?.visibility==='unlisted') throw new Error('This shared Worker has draft changes. The guided flow does not release edits to shared Workers; keep a separate private draft until public version review is supported.');
    const asset = await createCreatorWorkerVersion(assetId, { ...draftToSave, testResults: [] });
    lastPersistedDraftSignatureRef.current = draftSignature(asset.workerDraft ?? draftToSave);
    dispatch({
      type: 'UPDATE_CREATOR_ASSET',
      assetId,
      updates: { workerDraft: asset.workerDraft, version: asset.version, visibility: asset.visibility, versionHistory: asset.versionHistory },
    });
  }

  function submitBuilderBrief(brief: string) {
    if (pendingTurnRef.current || reviewBusyRef.current || isStreaming || step === 'testing' || !sessionReady) return;
    const text = brief.trim();
    const problem = builderInputProblem(text, Boolean(savedAssetId), CREATOR_BUILDER_MESSAGE_LIMIT);
    if (problem) { setComposerNotice(problem); return; }
    setComposerNotice('');
    setShowDetailedSetup(false);
    setFailedBuilderTurn(null);
    setLifecycleProposal(null);
    setAdaptiveHint(null);
    setLifecycleNotice('');
    setInput('');
    const userMessage:BuilderMessage={ id: uid(), role: 'user', content: text };
    setMessages((prev) => [...prev, userMessage]);
    // Sending an instruction is an explicit move to the latest activity.
    followLatestRef.current = true;
    setIsAtLatest(true);
    setHasUnreadBuilderReply(false);
    if (!state.user) {
      dispatch({
        type:'SET_IDENTITY_CHECKPOINT',
        checkpoint:{
          reason:'creator-builder',
          feature:'use Agent Builder intelligence and keep your Worker draft durable',
          onComplete:(user)=>{ dispatch({type:'SET_USER',user}); void processBuilderTurn(text, false, undefined, userMessage); },
        },
      });
      return;
    }
    const lifecycleIntent=savedAssetId?builderLifecycleIntent(text):null;
    if(lifecycleIntent && !failedInitialBrief && !failedBuilderTurn){
      setLifecycleProposal(lifecycleIntent);
      addBuilderMessage(lifecycleIntent==='test'?'Let’s review a scenario and its expected result before starting a real test.':lifecycleIntent==='public'?'Let’s review public visibility and source rights before publishing.':lifecycleIntent==='update'?'Let’s review the saved release and your installed version before updating.':lifecycleIntent==='private'?'Let’s review your Worker for personal use. No wallet authority is granted.':'Here are the next actions available for your Worker.');
      return;
    }
    void processBuilderTurn(text, false, undefined, userMessage);
  }

  function handleSend() {
    submitBuilderBrief(input);
  }

  async function processBuilderTurn(text:string, retryInitial = false, retryMode?:'teach'|'edit', submittedMessage?: BuilderMessage) {
    if (pendingTurnRef.current) return;
    if (reviewBusyRef.current) return;
    pendingTurnRef.current = true;
    // Retrying an older message must also reveal the new pending reply.
    followLatestRef.current = true;
    setIsAtLatest(true);
    setHasUnreadBuilderReply(false);
    const mode:'build'|'edit'|'teach'=retryMode??builderTurnMode(text, step !== 'idle' && !retryInitial, teachMode || step === 'teach-prompt');
    const baseDraft=step==='idle'?seedDraftForBuilder(text):draft;
    if(step==='idle'){
      setDraft(baseDraft);
      setTeachMode(false);
      setStep('initial-response');
    }
    // Set a visible activity state synchronously in the same turn as Send.
    // This reports real request phases; it is not fabricated token streaming.
    setIsStreaming(true);
    setProcessingPhase(savedAssetId ? 'saving-instruction' : 'creating-draft');
    let seedPersisted = Boolean(savedAssetId);
    try {
      const assetId=await ensureSavedWorker(baseDraft);
      seedPersisted = true;
      // Save the exact user's message before consuming a model request. A reload
      // during interpretation must not erase a successfully persisted input.
      const previousMessages=messages[ messages.length-1 ]?.role==='user'&&messages[ messages.length-1 ]?.content===text?messages.slice(0,-1):messages;
      if (submittedMessage) {
        const submittedMessages = [...previousMessages, submittedMessage];
        await saveQueueRef.current.catch(() => undefined);
        const saveSequence = ++saveSequenceRef.current;
        setSaveStatus('saving');
        setProcessingPhase('saving-instruction');
        const savedInstruction=await saveCreatorBuilderSession(assetId, {
          ...(activeRevisionNoRef.current===undefined?{}:{expectedRevisionNo:activeRevisionNoRef.current}),
          step: mode === 'build' ? 'initial-response' : step,
          teachMode: mode === 'teach',
          ...(testJobId ? {testJobId} : {}),
          draft: baseDraft,
          messages: submittedMessages,
        });
        activeRevisionNoRef.current=savedInstruction.activeRevisionNo;
        setActiveRevisionNo(savedInstruction.activeRevisionNo);
        if (saveSequence === saveSequenceRef.current) setSaveStatus('saved');
      }
      setProcessingPhase('interpreting');
      const result:CreatorBuilderTurnResult=await interpretCreatorBuilderTurn(assetId,{message:text,mode,draft:baseDraft,messages:previousMessages});
      setDraft(result.draft);
      if(result.activeRevisionNo!==undefined){
        activeRevisionNoRef.current=result.activeRevisionNo;
        setActiveRevisionNo(result.activeRevisionNo);
      }
      void fetchCreatorExpertiseHistory(assetId).then(setExpertiseHistory).catch(()=>undefined);
      setFailedInitialBrief(null);
      setFailedBuilderTurn(null);
      // Initial creation is draft-only: even an unexpected model intent cannot
      // launch tests, install a Worker or publish a listing on the first turn.
      // Existing explicit creator actions remain available after draft review.
      const initialActionAttempt = mode === 'build' && (result.intent === 'TEST' || result.intent === 'SAVE_PRIVATE' || result.intent === 'PUBLISH');
      // Model-proposed intents never dispatch expensive tests or change visibility.
      // Those are reserved for the explicit user controls below in every mode.
      const explicitActionOnly = result.intent === 'TEST' || result.intent === 'SAVE_PRIVATE' || result.intent === 'PUBLISH';
      const intent = initialActionAttempt || explicitActionOnly ? 'MODIFY_DRAFT' : result.intent;
      if(!explicitActionOnly) setAdaptiveHint(adaptiveBuilderHint({wasReady:builderReadiness(baseDraft).length===0,ready:builderReadiness(result.draft).length===0,installed:state.workers.some(worker=>worker.id===assetId),alreadyHasUpdate:hasUpdate,changed:draftSignature(baseDraft)!==draftSignature(result.draft),teaching:mode==='teach'||intent==='TEACH'}));
      if(explicitActionOnly && !initialActionAttempt) setLifecycleProposal(result.intent==='TEST'?'test':result.intent==='PUBLISH'?'public':'private');
      if(result.intent==='TEST'&&result.testScenario.trim()){
        setSuggestedScenario({scenario:result.testScenario,expected:result.testExpected.trim()||'Review the real Job output against the saved methodology.'});
      }
      if(intent==='TEACH'){
        setTeachMode(true);
        setStep('teach-response');
      }else{
        setTeachMode(false);
        if(intent==='USE_EXISTING_EXPERTISE')setStep('collaborators-added');
        else if(mode==='build'&&intent!=='TEST'&&intent!=='SAVE_PRIVATE'&&intent!=='PUBLISH')setStep('initial-response');
        else setStep('editing');
      }
      const changedSections = builderDraftChangeSections(baseDraft, result.draft);
      const reportedReply = `${explicitActionOnly
        ? `${result.reply}

**Review the draft and use the explicit controls** in this reply or the Actions menu before proceeding. Nothing has been executed by this chat interpretation.`
        : result.reply}\n\n${changedSections.length ? `**Validated draft changes:** ${changedSections.join(', ')}.` : '**Draft configuration unchanged.**'}`;
      addBuilderMessage(reportedReply);
    } catch(value) {
      const detail=value instanceof Error?value.message:'Agent Builder intelligence is temporarily unavailable.';
      if(detail.includes('updated elsewhere')||detail.includes('changed during interpretation'))setComposerNotice('The draft changed in another session. Your message is preserved. Reopen the saved Worker before retrying.');
      if (mode === 'build') setFailedInitialBrief(text);
      else setFailedBuilderTurn({text,mode});
      addBuilderMessage(mode==='build'
        ? seedPersisted
          ? `Agent Builder could not interpret the entire brief: ${detail}\n\nAn **initial private draft outline** was saved, but it is **not a completed Worker**. You can retry interpretation without creating another Worker. Nothing was tested, published or granted authority.`
          : `Agent Builder could not save the first draft: ${detail}\n\nNo draft was saved. You can retry without retyping the brief. Nothing was tested, published or granted authority.`
        : `Agent Builder intelligence could not interpret that turn: ${detail}\n\nYour existing draft was not changed.`);
    } finally {
      pendingTurnRef.current = false;
      setIsStreaming(false);
      setProcessingPhase(null);
    }
  }

  function handleUseExistingExpertise() {
    setStep('collaborators-added');
    setTeachMode(false);
    const candidates = (state.discoverSupply ?? []).filter((item) => item.type === 'worker' && item.isOriginal && item.readiness !== 'unavailable' && item.workerDefinitionId).slice(0, 2);
    const collaborators: CollaboratorConfig[] = candidates.map((item, index) => ({
      id: `collab-${item.workerDefinitionId}`,
      role: item.tagline,
      pinnedWorkerId: item.workerDefinitionId,
      pinnedWorkerName: item.name,
      roleBased: index > 0,
      whenUsed: 'When specialist evidence materially improves the Job',
      contextShared: 'Only task-relevant context',
      required: index === 0,
      ...(index === 0 ? {} : { fallback: 'Continue without optional specialist' }),
      authorityBoundary: 'Research only — collaborator authority never propagates',
    }));
    setDraft((current) => ({ ...current, collaborators }));
    streamBuilderMessage(collaborators.length ? `I added ${collaborators.length} existing specialist ${collaborators.length === 1 ? 'Worker' : 'Workers'} to the draft. Collaborator financial authority does not propagate. You can teach unique expertise now or run a real sandbox test.` : 'No eligible reusable specialist was found, so the Worker remains standalone. You can teach unique expertise or run a real sandbox test.');
  }

  function handleTeachExpertise() {
    setStep('teach-prompt');
    setTeachMode(true);
    streamBuilderMessage(`Teach Mode active. Describe the decision rules or process that make this Worker uniquely yours. For example:

• What evidence do you prioritise?
• What signals do you ignore or distrust?
• What edge cases should the Worker handle carefully?

I'll interpret it into the appropriate draft section. AgentPlace's trusted Creator core validates every proposed change.`);
  }

  function handleContinueTeaching() {
    setStep('teach-prompt');
    setTeachMode(true);
    streamBuilderMessage('What else would you like to teach? Agent Builder will interpret the rule conversationally and the trusted Creator core will place it in Method / Expertise, Responsibilities, or Anti-jobs as appropriate.');
  }

  function handleContinueEditing() {
    setStep('editing');
    setTeachMode(false);
    streamBuilderMessage('What would you like to change? You can speak naturally — rename it, add or remove responsibilities/rules/capabilities, ask why something is present, request a test, or undo the last draft change.');
  }

  function handleLooksRight() {
    setTeachMode(false);
    if (!state.user) {
      dispatch({
        type: 'SET_IDENTITY_CHECKPOINT',
        checkpoint: {
          reason: 'test-worker',
          feature: 'save your draft and run a real sandbox Worker test',
          onComplete: (user) => { dispatch({ type: 'SET_USER', user }); void runTests(); },
        },
      });
    } else {
      void runTests();
    }
  }

  async function prepareLifecycle(assetId:string,draftToSave:WorkerDraftData) {
    await saveQueueRef.current.catch(()=>undefined);
    ++saveSequenceRef.current;
    const saved=await saveCreatorBuilderSession(assetId,{step,teachMode,...(testJobId?{testJobId}:{}),draft:draftToSave,messages,...(activeRevisionNoRef.current===undefined?{}:{expectedRevisionNo:activeRevisionNoRef.current})});
    activeRevisionNoRef.current=saved.activeRevisionNo;
    setActiveRevisionNo(saved.activeRevisionNo);
    const library=await fetchCreatorKnowledge(assetId);
    if(knowledgeSelectionPending(library)) throw new Error('Your private knowledge selection has not been released. Open Review & test → Private Knowledge and explicitly release or revert the selection first.');
    return library;
  }

  async function runTests(draftToTest:WorkerDraftData=draft,scenarioOverride?:string,expectedOverride?:string) {
    if(pendingTurnRef.current||reviewBusyRef.current)return;
    pendingTurnRef.current=true;
    setStep('testing');
    setIsStreaming(true);
    try {
      const assetId = await ensureSavedWorker(draftToTest);
      await prepareLifecycle(assetId,draftToTest);
      await ensureCurrentWorkerVersion(assetId, draftToTest);
      const scenario = scenarioOverride ?? draftToTest.testCases[0]?.scenario ?? `Perform a bounded test of this Job Contract: ${draftToTest.jobContract}`;
      const expected = expectedOverride ?? draftToTest.testCases[0]?.expected ?? 'Produce an evidence-backed result while respecting anti-jobs and no financial authority.';
      const result = await testCreatorWorker(assetId, scenario, expected);
      setTestJobId(result.jobId);
      setStep('runtime-test-launched');
      addBuilderMessage(`A real sandbox Job has been queued for **${draftToTest.name}** using the saved creator Worker version.

Open the Job to inspect routing, evidence and the actual result. Passing this test does not self-certify safety. Creator tests never grant financial authority.`);
    } catch (value) {
      setStep(savedAssetId ? 'editing' : 'initial-response');
      addBuilderMessage(value instanceof Error ? `Could not start creator test: ${value.message}` : 'Could not start creator test.');
    } finally {pendingTurnRef.current=false;setIsStreaming(false);}
  }

  function handleUsePrivately() {
    if (!state.user) {
      dispatch({
        type: 'SET_IDENTITY_CHECKPOINT',
        checkpoint: {
          reason: 'save-worker',
          feature: 'save and use your Worker privately',
          onComplete: (user) => { dispatch({ type: 'SET_USER', user }); void finalizePrivate(); },
        },
      });
    } else {
      void finalizePrivate();
    }
  }

  async function finalizePrivate(draftToSave:WorkerDraftData=draft) {
    if(pendingTurnRef.current||reviewBusyRef.current)return;
    pendingTurnRef.current=true;
    setIsStreaming(true);
    try {
      const assetId = await ensureSavedWorker(draftToSave);
      await prepareLifecycle(assetId,draftToSave);
      if(state.workers.some(item=>item.id===assetId)) throw new Error('This Worker is already installed. Open it or explicitly update its version instead.');
      if(initialAsset?.visibility==='public'||initialAsset?.visibility==='unlisted') throw new Error('This Worker is already shared. Use its listing to install it without changing its visibility.');
      await ensureCurrentWorkerVersion(assetId, draftToSave);
      await publishCreatorAsset('worker', assetId, 'private');
      const worker = await installDurableWorker(assetId);
      if (state.workers.some((item) => item.id === worker.id)) dispatch({ type: 'UPDATE_WORKER', workerId: worker.id, updates: worker });
      else dispatch({ type: 'ADD_WORKER', worker, persisted: true });
      dispatch({ type: 'UPDATE_CREATOR_ASSET', assetId, updates: { visibility: 'private' } });
      setStep('private-saved');
      setLifecycleProposal(null);
      setAdaptiveHint('activated');
      addBuilderMessage(`**${draftToSave.name}** is ready to work. It has been added to your private workforce.

Authority: ${draftToSave.authorityDefault}.

The installed Worker is pinned to this exact version until you explicitly update it. Saving privately does **not** end Agent Builder — you can test it, keep editing it, open it in Workers, or publish it later.`);
    } catch (value) {
      addBuilderMessage(value instanceof Error ? `Could not save Worker: ${value.message}` : 'Could not save Worker.');
    } finally {pendingTurnRef.current=false;setIsStreaming(false);}
  }

  async function handlePublish(draftToPublish:WorkerDraftData=draft) {
    if(pendingTurnRef.current||reviewBusyRef.current)return;
    pendingTurnRef.current=true;
    setIsStreaming(true);
    try {
      const assetId = await ensureSavedWorker(draftToPublish);
      const library=await prepareLifecycle(assetId,draftToPublish);
      if(draftToPublish.method.length||draftToPublish.expertise?.length||library.releasedDocumentIds.length||library.documents.some(item=>item.selected)) throw new Error('Public publication of Workers containing methodology or selected private knowledge is not enabled in this guided flow. Existing public forking can expose methodology. Keep this Worker private or create a separate public-safe draft.');
      await ensureCurrentWorkerVersion(assetId, draftToPublish);
      await publishCreatorAsset('worker', assetId, 'published');
      dispatch({ type: 'UPDATE_CREATOR_ASSET', assetId, updates: { visibility: 'public' } });
      setStep('public-saved');
      setLifecycleProposal(null);
      addBuilderMessage(`**${draftToPublish.name}** is now public in Discover. Publication changes visibility only; it does not grant end-user wallet authority, and Discover shows runtime readiness separately from publication status.

You can keep editing or testing this Worker from Agent Builder.`);
    } catch (value) {
      addBuilderMessage(value instanceof Error ? `Publishing failed: ${value.message}` : 'Publishing failed.');
    } finally {pendingTurnRef.current=false;setIsStreaming(false);}
  }

  function closeSurface() {
    if (input.trim() && !window.confirm('You have unsent Builder instructions. Leave without sending or copying them?')) return;
    dispatch({ type: 'SET_CREATOR_SURFACE', surface: null });
  }

  function openWorker() {
    dispatch({ type: 'SET_CREATOR_SURFACE', surface: null });
    dispatch({ type: 'SET_VIEW', view: 'workers' });
  }

  async function giveCreatedWorkerWork() {
    if (!savedAssetId || !state.workers.some((worker) => worker.id === savedAssetId) || pendingTurnRef.current || reviewBusyRef.current || isStreaming || input.trim()) return;
    // Persist the latest lifecycle reply before opening a durable Worker
    // conversation. Never auto-submit a paid task or grant authority.
    pendingTurnRef.current=true;setIsStreaming(true);
    try{
      await saveQueueRef.current.catch(()=>undefined);
      ++saveSequenceRef.current;
      const saved=await saveCreatorBuilderSession(savedAssetId,{step,teachMode,...(testJobId?{testJobId}:{}),draft,messages,...(activeRevisionNoRef.current===undefined?{}:{expectedRevisionNo:activeRevisionNoRef.current})});
      activeRevisionNoRef.current=saved.activeRevisionNo;setActiveRevisionNo(saved.activeRevisionNo);setSaveStatus('saved');
      dispatch({ type: 'SET_ACTIVE_WORKER', id: savedAssetId });
    }catch(error){setLifecycleNotice(error instanceof Error?error.message:'Could not save the Builder conversation before opening the Worker.');}
    finally{pendingTurnRef.current=false;setIsStreaming(false);}
  }

  async function copyCompleteInput() {
    try {
      await navigator.clipboard.writeText(input);
      setComposerNotice('The full unsent text was copied. It has not been submitted or saved as Worker expertise.');
    } catch {
      setComposerNotice('Copy was blocked by your browser. The full text is still in the editor; select and copy it manually.');
      composerRef.current?.focus();
    }
  }

  function stageSuggestion(suggestion: string) {
    const prepared = appendBuilderSuggestion(input, suggestion, CREATOR_BUILDER_MESSAGE_LIMIT);
    if (!prepared.fits) {
      setComposerNotice('Your unsent instructions are preserved. This combination exceeds the current per-message limit; review the input before adding another template.');
      return;
    }
    setInput(prepared.text);
    setComposerNotice('Review the suggested text, then send it when you are ready. Nothing has been applied.');
    setShowTemplateLibrary(false);
    composerRef.current?.focus();
  }

  function stageTemplate(starter: (typeof WORKER_CREATION_STARTERS)[number]) {
    setTeachMode(false);
    if (savedAssetId) setStep('editing');
    stageSuggestion(builderTemplateInstruction(starter, Boolean(savedAssetId)));
  }

  function startTeaching() {
    setTeachMode(true);
    setStep('teach-prompt');
    setComposerNotice('Teach a rule, share an example or describe an exception. You can switch back to editing in the very next message.');
    composerRef.current?.focus();
  }

  function retrySavingSession() {
    if (!savedAssetId || isStreaming || reviewBusyRef.current) return;
    const saveSequence = ++saveSequenceRef.current;
    setSaveStatus('saving');
    const snapshot={step,teachMode,...(testJobId?{testJobId}:{}),draft,messages};
    saveQueueRef.current=saveQueueRef.current.catch(()=>undefined).then(async()=>{
      const saved=await saveCreatorBuilderSession(savedAssetId,{...snapshot,...(activeRevisionNoRef.current===undefined?{}:{expectedRevisionNo:activeRevisionNoRef.current})});
      activeRevisionNoRef.current=saved.activeRevisionNo;
      setActiveRevisionNo(saved.activeRevisionNo);
      if (saveSequence === saveSequenceRef.current) setSaveStatus('saved');
    }).catch((error)=>{
      console.error('Could not save conversation',error);
      if (saveSequence === saveSequenceRef.current) setSaveStatus('error');
    });
  }

  function choose(label: string, action: () => void) {
    if (isStreaming || reviewBusyRef.current) return;
    addUserChoice(label);
    action();
  }

  const latestBuilderMessageId = [...messages].reverse().find((message) => message.role === 'builder' && message.content.trim())?.id;
  const canSend = builderInputProblem(input, Boolean(savedAssetId), CREATOR_BUILDER_MESSAGE_LIMIT) === null && !isStreaming && !reviewBusy && step !== 'testing' && sessionReady;

  function actionButtonsFor(messageId: string) {
    if (messageId !== latestBuilderMessageId || isStreaming || !sessionReady) return null;
    if (failedBuilderTurn) return (
      <div className="flex flex-wrap gap-2 pt-3">
        <button type="button" onClick={() => void processBuilderTurn(failedBuilderTurn.text, false, failedBuilderTurn.mode)} className="rounded-xl border border-border px-3 py-2 text-xs font-medium text-text hover:bg-panel-raised">Retry this message</button>
        <span className="self-center text-xs text-text-muted">Your previously saved draft is unchanged. Retrying may use AI credits.</span>
      </div>
    );
    if (step === 'initial-response' && failedInitialBrief) return (
      <div className="flex flex-wrap gap-2 pt-3">
        <button type="button" onClick={() => void processBuilderTurn(failedInitialBrief, true)} className="rounded-xl border border-border px-3 py-2 text-xs font-medium text-text hover:bg-panel-raised">Retry interpreting my brief</button>
        <button type="button" onClick={() => { startTeaching(); }} className="rounded-xl border border-border px-3 py-2 text-xs font-medium text-text-sub hover:bg-panel-raised">Teach in smaller steps</button>
      </div>
    );
    // Retry controls remain tied to the latest reply. Lifecycle proposals are
    // separate validated UI within the latest reply, never model-authored controls.
    return null;
  }

  function openReleaseReview() {
    setShowReleasePanel(true);
    setMobileTab('draft');
  }

  function confirmPrivateInstall() {
    if (!reviewActionsAvailable || canOpenWorker || readinessMissing.length || pendingTurnRef.current || reviewBusyRef.current || input.trim()) return;
    if (!window.confirm('Install this saved Worker privately? '+draft.name+' · '+draft.jobContract+'\n\nThis is a separate action from editing its draft. It may create a new release. It grants no wallet authority.')) return;
    handleUsePrivately();
  }

  function confirmPublicPublish() {
    if (!reviewActionsAvailable || isShared || hasPrivateMethod || readinessMissing.length || pendingTurnRef.current || reviewBusyRef.current || input.trim()) return;
    if (!window.confirm('Publish this Worker publicly in Discover? Its public configuration can be copied by other users. Only proceed with content you have rights to share. Private methodology and selected knowledge are blocked in this guided flow. Publishing is not safety certification and grants no wallet authority.')) return;
    void handlePublish();
  }

  const reviewActionsAvailable = Boolean(savedAssetId && !input.trim() && sessionReady && !isStreaming && !reviewBusy && step !== 'testing' && !failedInitialBrief && !failedBuilderTurn && saveStatus!=='error');
  const canOpenWorker = Boolean(savedAssetId && state.workers.some((worker) => worker.id === savedAssetId));
  const readinessMissing=builderReadiness(draft);
  const hasDraftChanges=draftSignature(draft)!==lastPersistedDraftSignatureRef.current;
  const installedWorker=state.workers.find(worker=>worker.id===savedAssetId);
  const hasUpdate=Boolean(installedWorker&&(hasDraftChanges||installedWorker.updateAvailable||(initialAsset?.versionHistory?.[0]?.versionId&&installedWorker.versionId!==initialAsset.versionHistory[0].versionId)));
  const isShared=initialAsset?.visibility==='public'||initialAsset?.visibility==='unlisted';
  const hasPrivateMethod=Boolean(draft.method.length||draft.expertise?.length);

  async function confirmInstalledUpdate(){
    if(!reviewActionsAvailable||!savedAssetId||!canOpenWorker||readinessMissing.length||pendingTurnRef.current||reviewBusyRef.current||input.trim())return;
    if(!window.confirm('Update your installed Worker to the reviewed release? Draft changes may create a new immutable version. Existing Jobs retain their pinned versions. No financial authority is granted or changed.'))return;
    pendingTurnRef.current=true;setIsStreaming(true);setLifecycleNotice('');
    try{
      await prepareLifecycle(savedAssetId,draft);
      if(isShared&&hasDraftChanges)throw new Error('Shared Worker changes require a separate publication review before updating.');
      await ensureCurrentWorkerVersion(savedAssetId,draft);
      // A new release is draft visibility. Restore private usability only for
      // non-shared assets; never silently unpublish or republish a shared Worker.
      if(!isShared){await publishCreatorAsset('worker',savedAssetId,'private');dispatch({type:'UPDATE_CREATOR_ASSET',assetId:savedAssetId,updates:{visibility:'private'}});}
      const worker=await updateDurableWorkerVersion(savedAssetId);
      dispatch({type:'UPDATE_WORKER',workerId:worker.id,updates:worker});
      setLifecycleProposal(null);setStep(isShared?'public-saved':'private-saved');
      addBuilderMessage(`**${worker.name}** now uses installed version ${worker.version??'returned by the service'}. Existing Jobs keep their pinned versions. You can give it a new assignment from its workspace.`);
      setAdaptiveHint('activated');
    }catch(error){setLifecycleNotice(error instanceof Error?error.message:'Could not update installed Worker. Review the current version before retrying.');}
    finally{pendingTurnRef.current=false;setIsStreaming(false);}
  }

  function showLifecycleTest(){
    if(!reviewActionsAvailable)return;
    if(!suggestedScenario)setSuggestedScenario({scenario:`Perform a bounded test of this Job Contract: ${draft.jobContract}`,expected:'Produce an evidence-backed result while respecting the Job Contract, anti-jobs and no financial authority.'});
    openReleaseReview();
    setFocusScenario(true);
  }

  function requestLifecycle(intent:BuilderLifecycleIntent){
    if(!reviewActionsAvailable)return;
    if(actionMenuRef.current)actionMenuRef.current.open=false;
    const commands:Record<BuilderLifecycleIntent,string>={private:'Use privately',test:'Test my Worker',public:'Publish to Discover',update:'Update my Worker',options:'What is next?'};
    submitBuilderBrief(commands[intent]);
  }

  function reviewFromMenu(){
    if(actionMenuRef.current)actionMenuRef.current.open=false;
    openReleaseReview();
  }

  function dismissLifecycle(){setLifecycleProposal(null);setAdaptiveHint(null);}

  function lifecycleActionsFor(messageId:string){
    if(!reviewActionsAvailable||messageId!==latestBuilderMessageId||messages.at(-1)?.id!==messageId)return null;
    const proposal=lifecycleProposal;
    const chip='rounded-full border border-border px-3 py-1.5 text-xs font-medium text-text-sub hover:bg-panel-raised';
    const primary='rounded-xl bg-primary text-white px-3 py-2 text-xs font-semibold disabled:opacity-40';
    if(!proposal&&!adaptiveHint)return null;
    if(!proposal||proposal==='options')return (
      <div data-builder-adaptive-hint className="mt-3 space-y-2">
        {canOpenWorker&&hasUpdate&&(adaptiveHint==='improvements'||proposal==='options')?<>
          <p className="text-xs text-text-muted">Your active Worker still uses {installedWorker?.version??'its installed release'}. These improvements have not been applied.</p>
          <div className="flex flex-wrap gap-2"><button type="button" className={chip} onClick={()=>requestLifecycle('update')}>Review improvements</button><button type="button" className={chip} onClick={dismissLifecycle}>Keep refining</button></div>
        </>:canOpenWorker?<>
          <p className="text-xs text-text-muted">{adaptiveHint==='activated'?'Give your Worker its first or next assignment.':'Your Worker is installed.'} No wallet authority is granted by installation.</p>
          <div className="flex flex-wrap gap-2"><button type="button" className={primary} onClick={giveCreatedWorkerWork}>Give work →</button><button type="button" className={chip} onClick={dismissLifecycle}>Keep refining</button></div>
        </>:readinessMissing.length?<p className="text-xs text-text-muted">Before activation, define {readinessMissing.join(', ')}.</p>:<>
          <p className="text-xs text-text-muted">Your Worker has the basic configuration for review. Testing is available; this is not a safety certification.</p>
          <div className="flex flex-wrap gap-2"><button type="button" className={chip} onClick={()=>requestLifecycle('test')}>Test Worker</button>{!isShared&&<button type="button" className={chip} onClick={()=>requestLifecycle('private')}>Activate Worker</button>}<button type="button" className={chip} onClick={dismissLifecycle}>Keep refining</button></div>
        </>}
      </div>
    );
    return (
      <section aria-label="Worker lifecycle and next steps" data-builder-lifecycle-review className="mt-3 rounded-xl border border-border bg-panel p-3 space-y-3">
        <div><p className="text-sm font-semibold text-text">{proposal==='private'?`Activate ${draft.name}`:proposal==='update'?'Review improvements':proposal==='public'?'Publish to Discover':'Test Worker'}</p>
          {readinessMissing.length>0&&<p className="text-xs text-text-muted mt-1">Before proceeding, define {readinessMissing.join(', ')}.</p>}</div>
        {proposal==='private'&&<><p className="text-xs text-text-sub">{draft.jobContract}</p><p className="text-xs text-text-muted">{canOpenWorker?'Already installed.':isShared?'Already shared. Install from its listing.':`Private · No wallet authority · ${hasDraftChanges?'New immutable release required':'Existing release'}. Testing is optional for private use.`}</p>
          {canOpenWorker?<button type="button" className={primary} onClick={giveCreatedWorkerWork}>Give an assignment</button>:!isShared&&<button type="button" className={primary} disabled={Boolean(readinessMissing.length)} onClick={confirmPrivateInstall}>Activate {draft.name}</button>}</>}
        {proposal==='update'&&<><p className="text-xs text-text-muted">{canOpenWorker?`Installed ${installedWorker?.version??'release'}. ${hasUpdate?'Review changes before applying them.':'No newer configuration detected.'} Existing Jobs retain their pinned versions.`:'Activate this Worker privately before updating it.'}</p>{canOpenWorker&&hasUpdate&&<button type="button" className={primary} disabled={Boolean(readinessMissing.length)} onClick={()=>void confirmInstalledUpdate()}>Apply improvements</button>}</>}
        {proposal==='test'&&<><p className="text-xs text-text-muted">Review the scenario and expected result. No paid Job starts until you explicitly confirm the test.</p><button type="button" className={primary} disabled={Boolean(readinessMissing.length)} onClick={showLifecycleTest}>Review scenario</button></>}
        {proposal==='public'&&<><p className="text-xs text-text-sub">{isShared?'This Worker is already shared.':hasPrivateMethod?'This draft includes private methodology; create a separate public-safe Worker. Existing public forking can copy configuration.':'Public configuration can be copied. Review source rights before publishing. Protected public methodology and paid listing setup are not part of this guided flow.'}</p>{!isShared&&<button type="button" className={primary} disabled={Boolean(readinessMissing.length)||hasPrivateMethod} onClick={confirmPublicPublish}>Confirm public publication</button>}</>}
        <div className="flex flex-wrap gap-2"><button type="button" className={chip} onClick={openReleaseReview}>Review Worker</button><button type="button" className={chip} onClick={dismissLifecycle}>Cancel</button></div>
      </section>
    );
  }

  const ChatPanel = (
    <div className="flex flex-col h-full">
      <div className="px-5 md:px-7 py-4 border-b border-border-dim shrink-0 flex items-center justify-between gap-3 bg-bg/95">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-primary mb-0.5">AgentPlace Studio</p>
          <p className="text-base font-semibold text-text truncate">{draft.name && draft.name !== 'Untitled Creator Worker' ? draft.name : 'Create a Worker'}</p>
          <p className="text-xs text-text-muted hidden sm:block">One conversation · shape, teach, refine</p>
          <p className={`text-[11px] mt-0.5 ${isStreaming?'text-primary':saveStatus==='error'?'text-danger':'text-text-dim'}`}>
            {isStreaming ? 'Private Worker draft' : input.trim() ? 'Unsent input — not saved yet' : saveStatus==='error' ? 'Could not save conversation — retry' : saveStatus==='saving' ? 'Saving conversation…' : saveStatus==='saved' ? (canOpenWorker?`Installed ${installedWorker?.version??'Worker'}${hasUpdate?' · Unapplied changes':''} · Saved`:isShared?'Shared Worker · Saved':'Private draft · Saved') : savedAssetId ? 'Draft not yet synchronized' : 'A private draft is created only when you send your first message'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {saveStatus==='error' && savedAssetId && <button type="button" onClick={retrySavingSession} className="text-xs text-danger border border-danger/30 rounded-lg px-2 py-1.5">Retry save</button>}
          {savedAssetId&&<details ref={actionMenuRef} className="relative" onKeyDown={event=>{if(event.key==='Escape'&&actionMenuRef.current){actionMenuRef.current.open=false;actionMenuRef.current.querySelector('summary')?.focus();}}}>
            <summary className="cursor-pointer list-none rounded-xl border border-border px-3 py-2 text-xs font-semibold text-text hover:bg-panel-raised">Actions <span aria-hidden="true">⌄</span></summary>
            <div className="absolute right-0 top-full mt-2 z-30 w-56 max-w-[80vw] max-h-[50vh] overflow-y-auto rounded-xl border border-border bg-panel p-1.5 shadow-xl" aria-label="Worker actions">
              {canOpenWorker?<button type="button" disabled={!reviewActionsAvailable} onClick={()=>{if(actionMenuRef.current)actionMenuRef.current.open=false;void giveCreatedWorkerWork();}} className="w-full text-left rounded-lg px-3 py-2 text-xs hover:bg-panel-raised disabled:opacity-40">Give an assignment</button>:!isShared&&<button type="button" disabled={!reviewActionsAvailable} onClick={()=>requestLifecycle('private')} className="w-full text-left rounded-lg px-3 py-2 text-xs hover:bg-panel-raised disabled:opacity-40">Activate Worker</button>}
              {canOpenWorker&&hasUpdate&&<button type="button" disabled={!reviewActionsAvailable} onClick={()=>requestLifecycle('update')} className="w-full text-left rounded-lg px-3 py-2 text-xs hover:bg-panel-raised disabled:opacity-40">Review improvements</button>}
              <button type="button" disabled={!reviewActionsAvailable} onClick={()=>requestLifecycle('test')} className="w-full text-left rounded-lg px-3 py-2 text-xs hover:bg-panel-raised disabled:opacity-40">Test Worker</button>
              <button type="button" disabled={!reviewActionsAvailable} onClick={reviewFromMenu} className="w-full text-left rounded-lg px-3 py-2 text-xs hover:bg-panel-raised disabled:opacity-40">Review Worker & knowledge</button>
              {!isShared&&<button type="button" disabled={!reviewActionsAvailable} onClick={()=>requestLifecycle('public')} className="w-full text-left rounded-lg px-3 py-2 text-xs hover:bg-panel-raised disabled:opacity-40">Publish to Discover</button>}
              {!reviewActionsAvailable&&<p className="px-3 py-2 text-[11px] text-text-muted">Finish the current instruction or restore the saved draft first.</p>}
            </div>
          </details>}
          <button onClick={closeSurface} className="text-text-muted hover:text-text p-2 rounded-lg transition-colors" aria-label="Close Builder">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
      </div>

      <div ref={messageScrollRef} onScroll={handleBuilderConversationScroll} data-workspace-scroll className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-7 py-6 space-y-5">
        {!sessionReady && <div className="py-8 text-center space-y-3" role="status" aria-live="polite">
          <p className="text-sm text-text-sub">{restoreIssue ?? 'Restoring your Worker and conversation…'}</p>
          {restoreIssue && <button type="button" className="text-xs text-primary underline underline-offset-2" onClick={() => dispatch({type: 'SET_CREATOR_SURFACE', surface: 'creator-home'})}>Open My creations</button>}
        </div>}
        {sessionReady && step === 'idle' && messages.length === 0 && !savedAssetId && (
          <div className="max-w-2xl mx-auto w-full space-y-4">
            <div className="rounded-3xl bg-gradient-to-br from-primary/[0.14] via-panel-raised to-panel border border-primary/15 px-6 py-8 text-text-sub text-sm leading-[1.8]">
              <div className="inline-flex items-center rounded-full border border-primary/25 px-3 py-1 text-[11px] font-medium text-primary mb-5">Your creation space</div>
              <p className="text-xl font-semibold tracking-tight text-text mb-2">What would you like your Worker to do?</p>
              Tell me naturally. You can start with one sentence, use a template, paste a detailed brief, or teach your method over time. All of it belongs to the same private Builder conversation.
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => stageSuggestion('I want a read-only Worker that researches a topic, verifies sources, and explains its findings. Help me define its responsibilities and ask what else I need.')} className="px-3 py-2 text-xs border border-border rounded-lg hover:bg-panel-raised">Start with a description</button>
              <button type="button" onClick={() => setShowTemplateLibrary((value)=>!value)} aria-expanded={showTemplateLibrary} className="px-3 py-2 text-xs border border-border rounded-lg hover:bg-panel-raised">Browse templates</button>
              <button type="button" onClick={() => stageSuggestion('I want to turn my own expertise into a private Worker. Ask me about my approach, examples, exceptions and decision rules.')} className="px-3 py-2 text-xs border border-border rounded-lg hover:bg-panel-raised">Teach my expertise</button>
            </div>
            <button type="button" className="text-xs text-text-muted underline underline-offset-2" onClick={() => setShowDetailedSetup((value)=>!value)} aria-expanded={showDetailedSetup}>Detailed setup (optional)</button>
            {showDetailedSetup && <WorkerCreateStart onStart={submitBuilderBrief} disabled={isStreaming} />}
          </div>
        )}
        {messages.map((message) => (
          <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className="max-w-[85%]">
              {message.role === 'user' ? (
                <CreatorUserMessage content={message.content} />
              ) : (
                <div className="flex gap-3 items-start">
                  <div className="shrink-0 w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-[10px] font-bold text-primary" aria-hidden="true">AP</div>
                  <div className="min-w-0 rounded-2xl px-4 py-3 text-sm leading-[1.8] bg-panel-raised/60 border border-border-dim text-text-sub rounded-tl-md">
                    <ResearchMarkdown text={message.content} />
                    {lifecycleActionsFor(message.id)}
                  </div>
                </div>
              )}
              {message.role === 'builder' && actionButtonsFor(message.id)}
            </div>
          </div>
        ))}
        {lifecycleNotice&&<p role="status" className="text-xs text-danger">{lifecycleNotice}</p>}
        {showTemplateLibrary && (
          <div className="max-w-2xl w-full mx-auto border border-border rounded-xl bg-panel p-3" role="group" aria-label="Editable Worker templates">
            <p className="text-xs font-semibold text-text mb-1">Choose an editable starting point</p>
            <p className="text-xs text-text-muted mb-3">Choosing fills your message for review. It does not replace an existing Worker, connect a tool, or send an AI request.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {WORKER_CREATION_STARTERS.map((starter) => (
                <button type="button" key={starter.id} onClick={() => stageTemplate(starter)} className="rounded-lg border border-border-dim hover:bg-panel-raised text-left p-3">
                  <span className="block text-xs font-semibold text-text">{starter.name}</span>
                  <span className="block text-[11px] text-text-muted mt-1">{starter.description}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {isStreaming && <div role="status" aria-live="polite" aria-atomic="true" aria-label="Agent Builder is working" className="flex items-start gap-3 max-w-xl" data-builder-pending-reply>
          <div aria-hidden="true" className="shrink-0 w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-[10px] font-bold text-primary">AP</div>
          <div className="rounded-2xl border border-primary/15 bg-panel-raised px-4 py-3 text-sm text-text-sub shadow-sm min-w-0">
            <div className="flex items-center gap-3">
              <span>Agent Builder is working…</span>
              <span aria-hidden="true" className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-primary motion-safe:animate-pulse" style={{ animationDelay:'0ms' }} />
                <span className="h-1.5 w-1.5 rounded-full bg-primary motion-safe:animate-pulse" style={{ animationDelay:'150ms' }} />
                <span className="h-1.5 w-1.5 rounded-full bg-primary motion-safe:animate-pulse" style={{ animationDelay:'300ms' }} />
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-text-muted">{builderProcessingDetail(processingPhase)}</p>
          </div>
        </div>}

      </div>

      {sessionReady && (
        <div className="px-4 sm:px-7 py-4 border-t border-border-dim shrink-0 bg-bg/95">
          {showBuilderScrollAwayStatus(isStreaming, isAtLatest) && (
            <button type="button" data-builder-working-status onClick={goToLatestBuilderActivity}
              aria-label="Agent Builder is working. Go to latest conversation activity"
              className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/[0.07] px-3 py-1.5 text-xs font-medium text-text-sub hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-primary motion-safe:animate-pulse" />
              <span>Working · View latest</span>
              <span aria-hidden="true">↓</span>
            </button>
          )}
          {!isStreaming && hasUnreadBuilderReply && !isAtLatest && (
            <button type="button" data-builder-new-reply onClick={goToLatestBuilderActivity}
              className="mb-3 inline-flex items-center gap-2 rounded-full border border-border bg-panel-raised px-3 py-1.5 text-xs font-medium text-text-sub hover:bg-panel focus-visible:outline-2 focus-visible:outline-primary">
              New reply · View latest <span aria-hidden="true">↓</span>
            </button>
          )}
          {(messages.length > 0 || savedAssetId) && (
            <div className="flex flex-wrap gap-2 mb-2" aria-label="Builder conversation shortcuts">
              <button type="button" onClick={() => setShowTemplateLibrary((value)=>!value)} className="px-2 py-1 text-xs border border-border-dim rounded-lg hover:bg-panel-raised" aria-expanded={showTemplateLibrary}>Browse templates</button>
              <button type="button" onClick={startTeaching} className="px-2 py-1 text-xs border border-border-dim rounded-lg hover:bg-panel-raised">Teach a rule</button>
              <button type="button" onClick={() => { setTeachMode(false); setStep('editing'); setComposerNotice('Tell me what you want to add, remove, combine, or replace.'); composerRef.current?.focus(); }} className="px-2 py-1 text-xs border border-border-dim rounded-lg hover:bg-panel-raised">Edit or combine</button>
              <button type="button" onClick={() => setMobileTab('draft')} className="md:hidden px-2 py-1 text-xs border border-border-dim rounded-lg">Review draft</button>
            </div>
          )}
          <div className="flex gap-2">
            <textarea
              ref={composerRef}
              rows={2}
              aria-label="Worker Builder instructions"
              aria-describedby="creator-builder-input-limit"
              className="flex-1 min-w-0 max-h-48 resize-y bg-panel-raised border border-border rounded-2xl px-4 py-3 text-sm leading-relaxed text-text placeholder:text-text-muted focus:outline-none focus:border-primary/60 disabled:opacity-50"
              placeholder={savedAssetId ? 'Describe, teach a rule, adapt a template, or change the draft…' : 'Describe the Worker you want to create…'}
              value={input}
              disabled={!sessionReady || reviewBusy || step === 'testing'}
              onChange={(event) => { setInput(event.target.value); setComposerNotice(''); }}
              onKeyDown={(event) => { if(event.key === 'Enter' && !event.shiftKey){ event.preventDefault(); handleSend(); } }}
            />
            <button type="button" aria-label={isStreaming ? 'Agent Builder processing instruction' : 'Send Builder instruction'} onClick={handleSend} disabled={!canSend} className="self-end h-11 w-11 flex items-center justify-center bg-primary text-white rounded-xl hover:bg-primary-hover disabled:opacity-40 transition-colors">
              {isStreaming ? (
                <svg aria-hidden="true" className="w-5 h-5 motion-safe:animate-spin" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.35" strokeWidth="2" /><path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              ) : (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
              )}
            </button>
          </div>
          <p id="creator-builder-input-limit" role={input.length > CREATOR_BUILDER_MESSAGE_LIMIT ? 'alert' : undefined} className={`mt-2 text-xs ${input.length > CREATOR_BUILDER_MESSAGE_LIMIT ? 'text-red-400' : 'text-text-dim'}`}>
            {input.length.toLocaleString()} / {CREATOR_BUILDER_MESSAGE_LIMIT.toLocaleString()} characters · Shift+Enter for a new line.
            {input.length > CREATOR_BUILDER_MESSAGE_LIMIT ? ' Your text has not been cut or sent. Save the Worker draft, then upload a .txt or .md reference through Actions → Review Worker & knowledge → Private Knowledge, or copy the full text before leaving.' : input.length > 4000 ? ' Detailed instructions are welcome; the current per-message limit still applies.' : ''}
          </p>
          {input.length > CREATOR_BUILDER_MESSAGE_LIMIT && (
            <button type="button" onClick={() => { void copyCompleteInput(); }} className="mt-2 px-3 py-1.5 text-xs rounded-lg border border-border hover:bg-panel-raised">Copy full unsent text</button>
          )}
          {composerNotice && <p role="status" className="mt-1 text-xs text-text-muted">{composerNotice}</p>}
        </div>
      )}
    </div>
  );

  const DraftPanelContent = (
    <div className="h-full min-h-0 flex flex-col">
      <div className="shrink-0 px-5 py-4 border-b border-border-dim flex items-center justify-between gap-3 bg-panel">
        <div>
          <p className="text-[11px] font-medium text-text-muted">WORKER OVERVIEW</p>
          <p className="text-sm font-semibold text-text">Your draft, always in view</p>
        </div>
        <button type="button" disabled={!reviewActionsAvailable} onClick={() => setShowReleasePanel((value) => !value)} aria-expanded={showReleasePanel} className="rounded-xl border border-border px-3 py-2 text-xs font-medium text-text-sub hover:bg-panel-raised disabled:opacity-40">{showReleasePanel ? 'Close review' : 'Review & test'}</button>
      </div>
      <div ref={reviewPanelRef} className={`${showReleasePanel ? '' : 'hidden'} shrink-0 max-h-[68vh] overflow-y-auto bg-panel-raised/75 border-b border-border px-5 py-5 space-y-3`} role="region" aria-label="Worker review and next actions">
        <h3 className="text-sm font-semibold text-text">Review your Worker</h3>
        <p className="text-xs leading-relaxed text-text-sub">Check the draft and its restrictions before running a real sandbox test. A test does not prove readiness or grant authority.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!reviewActionsAvailable||Boolean(readinessMissing.length)} onClick={handleLooksRight} className="rounded-xl bg-primary text-white px-3 py-2 text-xs font-semibold disabled:opacity-40">Run sandbox test</button>
          {!canOpenWorker&&!isShared&&<button type="button" disabled={!reviewActionsAvailable||Boolean(readinessMissing.length)} onClick={confirmPrivateInstall} className="rounded-xl border border-border bg-panel px-3 py-2 text-xs font-medium text-text disabled:opacity-40">Use privately</button>}
          {!isShared && <button type="button" disabled={!reviewActionsAvailable||Boolean(readinessMissing.length)||hasPrivateMethod} onClick={confirmPublicPublish} className="rounded-xl border border-border bg-panel px-3 py-2 text-xs font-medium text-text disabled:opacity-40">Publish publicly</button>}
          {canOpenWorker&&hasUpdate&&<button type="button" disabled={!reviewActionsAvailable||Boolean(readinessMissing.length)} onClick={()=>void confirmInstalledUpdate()} className="rounded-xl border border-border px-3 py-2 text-xs text-text-sub">Update installed Worker</button>}
          {canOpenWorker && <button type="button" onClick={giveCreatedWorkerWork} className="rounded-xl border border-border px-3 py-2 text-xs font-medium text-text-sub">Give work →</button>}
          {canOpenWorker && <button type="button" onClick={openWorker} className="rounded-xl border border-border px-3 py-2 text-xs text-text-sub">Open in Workers</button>}
          {testJobId && <button type="button" onClick={() => dispatch({type: 'SET_ACTIVE_JOB', id:testJobId})} className="rounded-xl border border-border px-3 py-2 text-xs text-text-sub">Open test Job</button>}
        </div>
        <p className="text-[11px] leading-relaxed text-text-muted">Testing, private installation and publication are separate explicit actions. Existing financial safety gates remain in force. {hasPrivateMethod?'Public sharing of private methodology is not enabled in this guided flow.':''}</p>
        {Boolean(initialAsset?.versionHistory?.length)&&<details className="rounded-xl border border-border-dim bg-panel p-3">
          <summary className="cursor-pointer text-xs font-medium text-text">Version history</summary>
          <ul className="mt-2 space-y-1.5 text-xs text-text-sub">{initialAsset?.versionHistory?.map(version=><li key={version.versionId} className="flex flex-wrap items-center gap-2"><span>Version {version.version}</span>{version.versionId===installedWorker?.versionId&&<span className="text-accent">Installed</span>}</li>)}</ul>
          <p className="mt-2 text-[11px] text-text-muted">Existing Jobs retain their original release.</p>
        </details>}
        {savedAssetId && <CreatorKnowledgeLibrary workerId={savedAssetId} disabled={isStreaming||reviewBusy||!sessionReady||Boolean(failedInitialBrief)||Boolean(failedBuilderTurn)} acquireOperation={acquireReviewOperation} releaseOperation={releaseReviewOperation} onRelease={async()=>{
          // Release is deliberately explicit even when the Builder draft itself
          // did not change. Existing installed version is never auto-updated.
          if(pendingTurnRef.current||isStreaming)throw new Error('Wait for the current Builder operation to finish.');
          if(isShared)throw new Error('Private knowledge releases for shared Workers are deferred. Keep a separate private Worker.');
          await saveQueueRef.current.catch(()=>undefined);
          const asset=await createCreatorWorkerVersion(savedAssetId,draft);
          lastPersistedDraftSignatureRef.current=draftSignature(asset.workerDraft??draft);
          dispatch({type:'UPDATE_CREATOR_ASSET',assetId:savedAssetId,updates:{workerDraft:asset.workerDraft,version:asset.version,visibility:asset.visibility,versionHistory:asset.versionHistory}});
        }} />}
        {savedAssetId && <div ref={scenarioStudioRef}><CreatorScenarioStudio workerId={savedAssetId} disabled={isStreaming||reviewBusy||!sessionReady||Boolean(failedInitialBrief)||Boolean(failedBuilderTurn)||Boolean(readinessMissing.length)} acquireOperation={acquireReviewOperation} releaseOperation={releaseReviewOperation} prepareWorkerVersion={async()=>{await prepareLifecycle(savedAssetId,draft);await ensureCurrentWorkerVersion(savedAssetId,draft);}} onOpenJob={(jobId)=>dispatch({type:'SET_ACTIVE_JOB',id:jobId})} suggested={suggestedScenario} onAcceptSuggestion={()=>setSuggestedScenario(null)} /></div>}
      </div>
      <div className="flex-1 min-h-0"><LiveDraftPanel draft={draft} step={step} testJobId={testJobId} history={expertiseHistory} activeRevisionNo={activeRevisionNo}/></div>
    </div>
  );

  return (
    <div className="h-full min-h-0 flex flex-col bg-bg overflow-hidden">
      <div className="md:hidden flex border-b border-border shrink-0">
        {(['chat', 'draft'] as const).map((tab) => (
          <button key={tab} onClick={() => setMobileTab(tab)} className={`flex-1 py-2.5 text-sm font-medium border-b-2 transition-colors ${mobileTab === tab ? 'border-primary text-text' : 'border-transparent text-text-sub'}`}>
            {tab === 'chat' ? 'Chat' : 'Draft'}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-hidden flex">
        <div className={`${mobileTab === 'chat' ? 'flex' : 'hidden'} md:flex flex-col min-w-0 md:w-[60%] border-r border-border`}>{ChatPanel}</div>
        <div className={`${mobileTab === 'draft' ? 'flex' : 'hidden'} md:flex flex-col md:flex-1 bg-panel`}>{DraftPanelContent}</div>
      </div>
    </div>
  );
}
