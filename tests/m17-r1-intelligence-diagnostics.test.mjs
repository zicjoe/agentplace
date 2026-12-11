import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

function evaluate(code){
  const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--experimental-strip-types','--input-type=module','-e',`import assert from 'node:assert/strict'; import {providerResponseError,isTerminalModelFailure,generateStructured,researchWithWeb} from './packages/models/src/index.ts'; ${code}`],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
}

test('R1 distinguishes exact billing failures from transient rate limits and sanitizes diagnostics',()=>{
  evaluate(`const context='provider=openai; model=test-model; operation=agentplace_manager_decision';
    const failure=providerResponseError(429,{error:{code:'credit_balance_exhausted',type:'insufficient_quota',message:'secret-provider-body'}},context,'req_test');
    assert.equal(failure.code,'provider_billing_unavailable'); assert.equal(isTerminalModelFailure(failure),true);
    assert.match(failure.message,/code=credit_balance_exhausted/); assert.match(failure.message,/request_id=req_test/); assert.doesNotMatch(failure.message,/secret-provider-body/);
    assert.equal(isTerminalModelFailure(providerResponseError(429,{error:{code:'rate_limit_exceeded'}},context)),false);
    assert.equal(isTerminalModelFailure(providerResponseError(503,{},context)),false);
    assert.equal(isTerminalModelFailure(providerResponseError(401,{},context)),true);
    assert.equal(isTerminalModelFailure(providerResponseError(400,{error:{type:'invalid_request_error',message:'Your credit balance is too low to access the Anthropic API.'}},context)),true);`);
});

test('R1 identifies actual OpenAI operation and model in mocked provider failures without calling the network',()=>{
  evaluate(`process.env.OPENAI_API_KEY='mock-test-only'; process.env.AGENTPLACE_DEFAULT_MODEL_PROVIDER='openai'; process.env.OPENAI_MODEL_BALANCED='mock-model';
    globalThis.fetch=async (url,init)=>{ assert.equal(url,'https://api.openai.com/v1/responses'); const body=JSON.parse(init.body); assert.equal(body.model,'mock-model'); return new Response(JSON.stringify({error:{code:'credit_balance_exhausted',type:'insufficient_quota'}}),{status:429,headers:{'x-request-id':'req_mock'}}); };
    await assert.rejects(generateStructured({provider:'auto',system:'test',user:'test',schemaName:'agentplace_manager_decision',schema:{}}),e=>isTerminalModelFailure(e)&&e.message.includes('operation=agentplace_manager_decision')&&e.message.includes('model=mock-model')&&e.message.includes('request_id=req_mock'));
    await assert.rejects(researchWithWeb({provider:'auto',system:'test',query:'test'}),e=>isTerminalModelFailure(e)&&e.message.includes('operation=web-research'));`);
});

test('R1 stops terminal retries using the claimed attempt and marks only a newly created failed research Job',()=>{
  const worker=readFileSync('apps/worker/src/index.ts','utf8');const jobs=readFileSync('packages/jobs/src/index.ts','utf8');
  assert.match(worker,/failIntelligenceTask\(task.id, message, task.attempts, terminal\)/);
  assert.match(worker,/terminal \|\| task.attempts >= task.maxAttempts/);
  assert.match(worker,/getJob\(task.ownerUserId,`job_\$\{task.id\}`\)/);
  assert.match(worker,/failedJob.status!=='COMPLETED'/);
  assert.match(worker,/!failures.every\(isTerminalModelFailure\)/);
  assert.match(jobs,/NOT \$4::boolean AND attempts < max_attempts/);
  assert.match(jobs,/attempts=\$3 AND status='running' AND lease_until>now\(\)/);
});

test('R1 preserves bounded yield pool rows instead of serializing arrays as empty objects',()=>{
  const source=readFileSync('packages/intelligence/src/index.ts','utf8');
  const branch=source.slice(source.indexOf("if(invocation.capabilityId==='protocol.yield.read')"),source.indexOf("const payload=object(await fetchJson('https://stablecoins.llama.fi"));
  assert.match(branch,/normalizedNetwork\(string\(p.chain\)\)!==network/);
  assert.match(branch,/data:\{pools,requestParameters:/);assert.doesNotMatch(branch,/jsonExcerpt\(pools\)/);
  assert.match(branch,/apyBase:number\(p.apyBase\)/);assert.match(branch,/apyReward:number\(p.apyReward\)/);
  assert.match(branch,/status:pools.length\?'partial':'unavailable'/);
});
