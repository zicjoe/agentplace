import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

function run(code){
  const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',`import assert from 'node:assert/strict'; import {generateStructured,researchWithWeb,IncompleteResearchError,isTerminalModelFailure} from './packages/models/src/index.ts';
    process.env.OPENAI_API_KEY='mock-test-only'; process.env.AGENTPLACE_DEFAULT_MODEL_PROVIDER='openai'; process.env.OPENAI_MODEL_BALANCED='mock-model'; process.env.AI_MAX_OUTPUT_TOKENS='2500'; delete process.env.OPENAI_RESEARCH_MAX_OUTPUT_TOKENS; delete process.env.OPENAI_RESEARCH_MAX_TOOL_CALLS; ${code}`],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
}

test('research uses its own bounded generation and search budget without increasing planning budget',()=>{
  run(`let calls=0; globalThis.fetch=async (url,init)=>{const body=JSON.parse(init.body); calls++;
    if(body.tools){assert.equal(body.max_output_tokens,8000); assert.equal(body.max_tool_calls,4); assert.match(body.instructions,/Address every requested dimension/); return new Response(JSON.stringify({status:'completed',output:[{type:'web_search_call'},{content:[{type:'output_text',text:'Complete comparison.',annotations:[{url:'https://example.org/evidence',title:'Evidence'}]}]}],usage:{input_tokens:200,output_tokens:450}}));}
    assert.equal(body.max_output_tokens,2500); assert.equal(body.max_tool_calls,undefined); return new Response(JSON.stringify({output_text:'{}'}));};
    await generateStructured({provider:'auto',system:'plan',user:'question',schemaName:'plan',schema:{}});
    const report=await researchWithWeb({provider:'auto',system:'research',query:'Compare two lending markets'});
    assert.equal(report.value.answer,'Complete comparison.'); assert.equal(report.value.sources[0].url,'https://example.org/evidence'); assert.equal(calls,2);`);
});

test('incomplete research preserves returned usage and reason, does not publish partial output or retry internally',()=>{
  run(`let calls=0; globalThis.fetch=async()=>{calls++; return new Response(JSON.stringify({id:'resp_mock',status:'incomplete',incomplete_details:{reason:'max_output_tokens'},output:[{type:'web_search_call'},{type:'web_search_call'},{content:[{type:'output_text',text:'PRIVATE PARTIAL REPORT'}]}],usage:{input_tokens:300,output_tokens:8000,output_tokens_details:{reasoning_tokens:7600}}}));};
    await assert.rejects(researchWithWeb({provider:'auto',system:'research',query:'Compare protocols'}),e=>{assert.ok(e instanceof IncompleteResearchError); assert.equal(isTerminalModelFailure(e),true); assert.equal(e.reason,'max_output_tokens'); assert.equal(e.outputLimit,8000); assert.equal(e.run.usage.outputTokens,8000); assert.equal(e.run.usage.inputTokens,300); assert.equal(e.reasoningTokens,7600); assert.equal(e.webSearchCalls,2); assert.equal(e.responseId,'resp_mock'); assert.match(e.message,/reason=max_output_tokens/); assert.doesNotMatch(JSON.stringify(e),/PRIVATE PARTIAL REPORT/); return true;}); assert.equal(calls,1);`);
});

test('operator research bounds are enforced and content filtering is not mislabeled as token exhaustion',()=>{
  run(`process.env.OPENAI_RESEARCH_MAX_OUTPUT_TOKENS='999999'; process.env.OPENAI_RESEARCH_MAX_TOOL_CALLS='999'; globalThis.fetch=async(url,init)=>{const body=JSON.parse(init.body); assert.equal(body.max_output_tokens,16000); assert.equal(body.max_tool_calls,8); return new Response(JSON.stringify({status:'incomplete',incomplete_details:{reason:'content_filter'},output_text:'partial'}));};
    await assert.rejects(researchWithWeb({system:'research',query:'test'}),e=>e instanceof IncompleteResearchError&&e.reason==='content_filter'&&e.run.usage.outputTokens===undefined&&isTerminalModelFailure(e));
    process.env.OPENAI_RESEARCH_MAX_OUTPUT_TOKENS='3000'; process.env.OPENAI_RESEARCH_MAX_TOOL_CALLS='2'; globalThis.fetch=async(url,init)=>{const body=JSON.parse(init.body); assert.equal(body.max_output_tokens,3000); assert.equal(body.max_tool_calls,2); return new Response(JSON.stringify({status:'failed',output_text:'not a complete result'}));};
    await assert.rejects(researchWithWeb({system:'research',query:'test'}),e=>e.code==='research_response_not_completed'&&isTerminalModelFailure(e));`);
});

test('runtime records incomplete usage as failed, checks budgets before provider fallback and reserves lead slot',()=>{
  const worker=readFileSync('apps/worker/src/index.ts','utf8');
  const routed=worker.slice(worker.indexOf('async function researchWithRouteFallback'),worker.indexOf('async function collectSpecialistResearch'));
  assert.match(routed,/await enforceCallLimit\(task.id\)/);
  assert.match(routed,/execution.specialist && \(await remainingModelCalls\(task.id\)\)<=1/);
  assert.ok(routed.indexOf('await enforceCallLimit(task.id)')<routed.indexOf('return await researchWithWeb'));
  assert.match(routed,/error instanceof IncompleteResearchError/);
  assert.match(routed,/estimatedCostUsd:run.usage.estimatedCostUsd,latencyMs:run.latencyMs,status:'failed'/);
  assert.match(routed,/reasoningTokens:error.reasoningTokens/);
  assert.match(worker,/terminal && message.includes\('research_output_truncated'\)/);
});
