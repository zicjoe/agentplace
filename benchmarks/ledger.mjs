// Offline aggregation of one exact task from the owner-scoped diagnostics export.
// Known subtotals never imply the total; no legacy model_run costs are added.
const statuses=['pending','completed','failed','incomplete'];
const usageFields=['inputTokens','outputTokens','reasoningTokens','cachedInputTokens','uncachedInputTokens','cacheWriteTokens','cacheWrite30mTokens','cacheWrite12hTokens','webSearchCalls','webFetchCalls','toolUseTokens'];
const count=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
function money(v){if(typeof v!=='string'&&typeof v!=='number')return null;const s=String(v);if(!/^\d+(?:\.\d{1,8})?$/.test(s))return null;const [whole,frac='']=s.split('.');return BigInt(whole)*100000000n+BigInt(frac.padEnd(8,'0'));}
function usd(v){return `${v/100000000n}.${String(v%100000000n).padStart(8,'0')}`;}
function measured(values){const known=values.filter(v=>v!==null);const sum=known.reduce((a,b)=>a+BigInt(b),0n);return {knownSubtotal:known.length?sum.toString():null,knownRows:known.length,unknownRows:values.length-known.length,total:values.length&&known.length===values.length?sum.toString():null};}
function costs(rows,field,eligible,complete){const values=rows.map(r=>money(Object.hasOwn(r,`${field}_exact`)?r[`${field}_exact`]:r[field])),known=values.filter(v=>v!==null),sum=known.reduce((a,b)=>a+b,0n);return {knownSubtotalUsd:known.length?usd(sum):null,knownRows:known.length,unknownRows:rows.length-known.length,totalUsd:complete&&rows.length&&known.length===rows.length&&rows.every(eligible)?usd(sum):null};}
export function summarizeTask(exported,taskId){
  if(typeof taskId!=='string'||!taskId||!Array.isArray(exported?.tasks))throw new Error('Exact task ID and diagnostics export required');
  const matches=exported.tasks.filter(t=>t.task_id===taskId);if(matches.length!==1)throw new Error('Expected exactly one matching task');
  const task=matches[0];if(!Array.isArray(task.model_invocations)||!Array.isArray(task.model_runs))throw new Error('Missing invocation or model-run array');
  const rows=task.model_invocations,ids=new Set();
  for(const r of rows){if(typeof r.id!=='string'||!r.id||ids.has(r.id)||r.task_id!==taskId||!statuses.includes(r.status))throw new Error('Duplicate, invalid or mismatched invocation');ids.add(r.id);}
  const unlinked=task.model_runs.filter(r=>!r.invocation_id||!ids.has(r.invocation_id)).length;
  const counts=Object.fromEntries(statuses.map(s=>[s,rows.filter(r=>r.status===s).length]));
  const complete=rows.length>0&&unlinked===0&&counts.pending===0&&['completed','failed'].includes(task.task_status)&&task.invocation_ledger_scope==='all_task_rows_owner_scoped';
  const usage=Object.fromEntries(usageFields.map(k=>{const m=measured(rows.map(r=>k==='webSearchCalls'&&!['provider_reported','no_search_requested'].includes(r.usage?.webSearchCountBasis)?null:count(r.usage?.[k])));if(!complete)m.total=null;return [k,m];}));
  const elapsed=Date.parse(task.task_completed_at)-Date.parse(task.task_created_at);
  const latency=measured(rows.map(r=>count(r.latency_ms)));if(!complete)latency.total=null;
  return {schemaVersion:1,origin:'operator_export',taskStatus:task.task_status??null,invocationRows:rows.length,statusCounts:counts,unlinkedModelRuns:unlinked,exportLedgerComplete:complete,usage,invocationLatencyMs:latency,taskCreatedToCompletedMs:task.task_status==='completed'&&Number.isSafeInteger(elapsed)&&elapsed>=0?elapsed:null,
    estimateStatuses:Object.fromEntries(['estimated','partial','unknown'].map(s=>[s,rows.filter(r=>r.estimate_status===s).length])),pricingVersions:[...new Set(rows.map(r=>r.pricing?.version??null))],webSearchCountBases:[...new Set(rows.map(r=>r.usage?.webSearchCountBasis??null))],
    estimated:costs(rows,'estimated_cost_usd',r=>r.estimate_status==='estimated',complete),reconciled:costs(rows,'reconciled_cost_usd',()=>true,complete),answerQuality:null,nonModelCosts:null,
    limitations:['Counts and subtotals refer to exported ledger rows, not an independent provider invoice.','Reasoning and cache counts can be subsets of input/output; never add them to token totals.','Invocation latency sum is not wall-clock time; created-to-completed is task-level, not browser latency.','No missing values inferred as zero; no legacy model-run costs included.']};
}
