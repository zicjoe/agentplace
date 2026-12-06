import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const read = (file) => readFileSync(file, 'utf8');

test('research Markdown parses tables, headings, sources, and rejects dangerous links', () => {
  const script = `
    import assert from 'node:assert/strict';
    import { parseMarkdown, safeResearchUrl } from './apps/web/src/platform/markdown.ts';
    const text = '## Comparison\\n\\n| Asset | Exposure |\\n| :--- | ---: |\\n| AAVE | **Lending** |\\n\\n## Sources\\n1. [Docs](https://aave.com)';
    const blocks = parseMarkdown(text);
    assert.equal(blocks[0].type, 'heading');
    assert.deepEqual(blocks[1].headers, ['Asset','Exposure']);
    assert.equal(blocks[1].rows[0][1], '**Lending**');
    assert.deepEqual(blocks[1].align, ['left','right']);
    assert.equal(blocks[3].type, 'list');
    assert.equal(blocks[3].items.length, 1);
    assert.equal(safeResearchUrl('javascript:alert(1)'), null);
    assert.equal(safeResearchUrl('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(safeResearchUrl('https://aave.com'), 'https://aave.com/');
    assert.equal(parseMarkdown('<script>alert(1)</script>')[0].text, '<script>alert(1)</script>');
  `;
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning','--experimental-strip-types', '--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('Manager renders owner-hydrated real Job reference from persisted message.jobId', () => {
  const card = read('apps/web/src/components/JobReference.tsx');
  const chat = read('apps/web/src/components/ChatView.tsx');
  const worker = read('apps/worker/src/index.ts');
  assert.match(card, /state\.jobs\.find\(\(entry\) => entry\.id === jobId\)/);
  assert.match(card, /SET_ACTIVE_JOB/);
  assert.doesNotMatch(card, /ADD_JOB|createDurableJob/);
  assert.match(chat, /msg\.jobId && msg\.role !== 'user'/);
  assert.match(worker, /addAssistantMessage\(task\.ownerUserId, context\.conversationId,[\s\S]*jobId, `msg_job_created_/);
});

test('document scroll cannot be displaced by conversation autoscroll', () => {
  const css = read('apps/web/src/index.css');
  const shell = read('apps/web/src/components/Shell.tsx');
  const scroll = read('apps/web/src/platform/scroll.ts');
  assert.match(css, /height: 100dvh/);
  assert.match(css, /overflow: hidden/);
  assert.match(shell, /min-h-0 min-w-0 overflow-hidden/);
  assert.match(shell, /MainContent key=\{mainContentKey\(state\)\}/);
  assert.match(scroll, /panel\.scrollTop = panel\.scrollHeight/);
  for (const file of ['ChatView','JobWorkspace','WorkerWorkspace','WorkflowStudio','AgentBuilder']) {
    assert.doesNotMatch(read(`apps/web/src/components/${file}.tsx`), /scrollIntoView/);
  }
});

test('all displayed research and studio content uses safe React rendering', () => {
  const renderer = read('apps/web/src/components/ResearchMarkdown.tsx');
  assert.match(renderer, /safeResearchUrl/);
  assert.match(renderer, /noopener noreferrer/);
  assert.match(renderer, /overflow-x-auto/);
  for (const file of ['ChatView','JobWorkspace','WorkerWorkspace','WorkflowStudio','AgentBuilder','ResearchMarkdown']) {
    assert.doesNotMatch(read(`apps/web/src/components/${file}.tsx`), /dangerouslySetInnerHTML\s*=/);
  }
  assert.match(read('apps/web/src/components/ActivityView.tsx'), /Research complete/);
  assert.match(read('apps/web/src/components/ActivityView.tsx'), /productionActivity \? event\.summary/);
  const job = read('apps/web/src/components/JobWorkspace.tsx');
  assert.match(job, /if \(productionConversation && !durableConversation\) return;/);
  assert.match(job, /id\.startsWith\('msg_job_result_'\)/);
});

test('sidebar preserves conversation history at normal zoom without losing navigation or account access', () => {
  const sidebar = read('apps/web/src/components/Sidebar.tsx');
  const css = read('apps/web/src/index.css');
  const shell = read('apps/web/src/components/Shell.tsx');
  assert.match(sidebar, /agentplace-sidebar flex flex-col h-full min-h-0 shrink-0 overflow-hidden/);
  assert.match(sidebar, /agentplace-sidebar-history flex-1 min-h-\[7\.5rem\] overflow-y-auto/);
  assert.match(sidebar, /aria-label="Conversation history"/);
  assert.match(sidebar, /agentplace-sidebar-navigation min-h-0 shrink overflow-y-auto/);
  assert.match(sidebar, /aria-label="Sidebar navigation"/);
  assert.match(sidebar, /px-3 py-3 shrink-0/);
  assert.match(css, /@media \(max-height: 470px\)/);
  assert.match(css, /\.agentplace-sidebar-history \{[\s\S]*height: 8rem/);
  assert.match(css, /\.agentplace-sidebar-navigation \{[\s\S]*overflow: visible/);
  assert.match(shell, /w-72 h-full overflow-hidden shadow-2xl/);
});

test('hybrid report derives only from saved research; malformed emphasis is display-only', () => {
  const script = `
    import assert from 'node:assert/strict';
    import { researchExcerpt, researchOutline, reportWithoutAppendedSources, displayInlineMarkdown } from './apps/web/src/platform/researchPresentation.ts';
    const answer = '## Markets\\n\\nAave snapshots may be stale. Check the reserve screen before transactions. This text is from the original saved answer.\\n\\n## Risks\\n\\nThe independent inventory identifies **DAI, EURS, MAI.\\n\\n## Sources\\n1. Aave — https://app.aave.com';
    assert.match(researchExcerpt(answer), /Aave snapshots may be stale/);
    assert.equal(researchOutline(answer)[0].title, 'Markets');
    assert.equal(researchOutline(answer)[1].id, 'research-section-2');
    assert.doesNotMatch(reportWithoutAppendedSources(answer, true), /## Sources/);
    assert.equal(reportWithoutAppendedSources(answer, false), answer);
    assert.equal(displayInlineMarkdown('The inventory identifies **DAI, EURS'), 'The inventory identifies DAI, EURS');
    assert.equal(displayInlineMarkdown('**valid** then **orphan'), '**valid** then orphan');
    assert.equal(displayInlineMarkdown('**valid**'), '**valid**');
  `;
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', '--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('hybrid UI opens the existing Job Result, retains saved evidence and respects security boundaries', () => {
  const chat = read('apps/web/src/components/ChatView.tsx');
  const job = read('apps/web/src/components/JobWorkspace.tsx');
  const result = read('apps/web/src/components/ResearchReport.tsx');
  const card = read('apps/web/src/components/ResearchResultCard.tsx');
  const research = read('apps/web/src/components/ResearchMarkdown.tsx');
  assert.match(chat, /msg_origin_result_/);
  assert.match(chat, /SET_ACTIVE_JOB', id: linkedJob\.id, tab: 'result'/);
  assert.match(job, /id\.startsWith\('msg_job_result_'\)/);
  assert.match(job, /<ResearchReport key=\{job\.id\}/);
  assert.match(job, /lastConversationRef\.current !== conversationKey/);
  assert.match(job, /<ProgressBar stages=\{job\.stages\}/);
  assert.match(card, /<ResearchMarkdown text=\{text\}/);
  assert.match(result, /reportWithoutAppendedSources/);
  assert.match(result, /safeResearchUrl\(source\.url\)/);
  assert.match(result, /noopener noreferrer/);
  assert.match(research, /displayInlineMarkdown/);
  for (const component of [chat, job, result, card, research]) {
    assert.doesNotMatch(component, /dangerouslySetInnerHTML\s*=/);
  }
  assert.doesNotMatch(result, /ADD_JOB|createDurableJob|submitIntelligence/);
});

test('Job discussions stay durable and searchable without appearing as duplicate top-level conversations', () => {
  const script = `
    import assert from 'node:assert/strict';
    import { primaryConversationHistory, isJobConversation, conversationHistoryTitle, conversationTitleFromPrompt } from './apps/web/src/platform/conversationNavigation.ts';
    const user = { role: 'user', content: 'Research GMX on Arbitrum. Compare its current product structure.' };
    const manager = { id: 'manager-1', scope: 'manager', title: 'New conversation', manuallyRenamed: false, archived: false, messages: [user] };
    const jobConversation = { id: 'jobconv-1', scope: 'job', jobId: 'job-1', title: 'Research GMX on Arbitrum', archived: false, messages: [] };
    const job = { id: 'job-1', title: 'Research GMX on Arbitrum', originConversationId: 'manager-1' };
    assert.deepEqual(primaryConversationHistory([manager, jobConversation]).map((c) => c.id), ['manager-1']);
    assert.ok(isJobConversation(jobConversation));
    assert.ok(!isJobConversation(manager));
    assert.equal(conversationTitleFromPrompt(user.content), 'Research GMX on Arbitrum');
    assert.equal(conversationHistoryTitle(manager, [job]), job.title);
    assert.equal(conversationHistoryTitle(manager, [{ ...job, title: 'Later unrelated Job' }]), 'Research GMX on Arbitrum');
    assert.equal(conversationHistoryTitle({ ...manager, title: 'My GMX notes', manuallyRenamed: true }, [job]), 'My GMX notes');
    assert.ok(isJobConversation({ ...jobConversation, scope: undefined }));
    assert.equal(conversationHistoryTitle({ ...manager, messages: [user], title: 'New conversation' }, []), 'Research GMX on Arbitrum');
  `;
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', '--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const sidebar = read('apps/web/src/components/Sidebar.tsx');
  const home = read('apps/web/src/components/GuestHome.tsx');
  const chat = read('apps/web/src/components/ChatView.tsx');
  const context = read('apps/web/src/fixtures/FixtureAppContext.tsx');
  const worker = read('apps/worker/src/index.ts');
  assert.match(sidebar, /primaryConversationHistory\(allConvs\)/);
  assert.match(sidebar, /isJobConversation\(c\) && c\.jobId/);
  assert.match(sidebar, /Job · Opens Job Workspace/);
  assert.match(home, /title: conversationTitleFromPrompt\(message\)/);
  assert.match(chat, /conversationHistoryTitle\(conv, state\.jobs\)/);
  assert.match(context, /window\.history\.replaceState\(null, '', `\/activity\/jobs\/\$\{encodeURIComponent\(conversation\.jobId\)\}`\)/);
  assert.match(context, /case 'SET_ACTIVE_JOB':[\s\S]*?activeConversationId: action\.clearConversation \? null : state\.activeConversationId/);
  assert.match(context, /SET_ACTIVE_JOB', id: conversation\.jobId, clearConversation: true/);
  assert.match(worker, /scope: 'job',[\s\S]*?jobId,[\s\S]*?setJobConversation/);
  assert.doesNotMatch(sidebar, /deleteConversation|DELETE FROM/);
});

test('Job Worker links open a contextual Worker Workspace without installing or granting authority', () => {
  const job = read('apps/web/src/components/JobWorkspace.tsx');
  const workspace = read('apps/web/src/components/WorkerWorkspace.tsx');
  const api = read('apps/web/src/platform/workApi.ts');
  assert.match(job, /aria-label=\{`Open \$\{job\.leadWorkerName\} Worker workspace`\}/);
  assert.match(job, /SET_ACTIVE_WORKER', id: job\.leadWorkerId/);
  assert.match(job, /Open \{job\.leadWorkerName\} workspace/);
  assert.match(job, /Open \{name\} workspace/);
  assert.match(api, /fetchWorkerCatalog/);
  assert.match(api, /\/api\/v1\/worker-catalog/);
  assert.match(workspace, /Contextual view/);
  assert.match(workspace, /This view does not add \{worker\.name\} to your workforce and does not grant wallet or financial authority/);
  assert.match(workspace, /Back to \{primaryJob\.title\} →/);
  assert.match(workspace, /Jobs where \{worker\.name\} was lead or supporting specialist/);
  assert.match(workspace, /Add from Discover/);
  assert.doesNotMatch(workspace, /installDurableWorker/);
});

test('research coverage contract cannot silently omit requested dimensions', () => {
  const script = `
    import assert from 'node:assert/strict';
    import { buildResearchRequirements, hasResearchCoverage, appendCoverageFallback, researchCoverageInstructions } from './apps/worker/src/researchCoverage.ts';
    const requirements = buildResearchRequirements('Compare tokens', ['Market context', 'Holder concentration', 'Smart-money activity', 'Holder concentration']);
    assert.deepEqual(requirements, [
      { id: 'R1', text: 'Market context' },
      { id: 'R2', text: 'Holder concentration' },
      { id: 'R3', text: 'Smart-money activity' },
    ]);
    const complete = '## Coverage\\n\\n| Requirement | Requested analysis | Status | Basis |\\n| --- | --- | --- | --- |\\n| R1 | Market context | Verified from available evidence | Sources |\\n| R2 | Holder concentration | Partially verified | Explorer only |\\n| R3 | Smart-money activity | Not verified / capability unavailable | wallet.performance.analyze is non-live |';
    assert.ok(hasResearchCoverage(complete, requirements));
    assert.ok(!hasResearchCoverage('## Coverage\\n\\n| R1 | x | y | z |', requirements));
    const fallback = appendCoverageFallback('Existing research.', requirements, ['wallet.performance.analyze']);
    assert.ok(hasResearchCoverage(fallback, requirements));
    assert.ok(fallback.includes('Not verified / capability unavailable'));
    assert.match(fallback, /wallet\.performance\.analyze/);
    const instructions = researchCoverageInstructions(requirements, ['wallet.performance.analyze']);
    assert.match(instructions, /every requirement ID/);
    assert.match(instructions, /Do not omit/);
  `;
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', '--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('research runtime preserves original intent and validates coverage before completion', () => {
  const worker = read('apps/worker/src/index.ts');
  const roadmap = read('docs/ROADMAP.md');
  assert.match(worker, /researchRequirements/);
  assert.match(worker, /ORIGINAL USER REQUEST:/);
  assert.match(worker, /JOB GOAL:/);
  assert.match(worker, /OPTIMIZED SEARCH QUERY:/);
  assert.match(worker, /REQUESTED BUT NON-LIVE CAPABILITIES:/);
  assert.match(worker, /hasResearchCoverage\(coveredAnswer, requirements\)/);
  assert.match(worker, /research-coverage-correction/);
  assert.match(worker, /You do not perform new research and you must not add new factual claims/);
  assert.match(worker, /appendCoverageFallback/);
  const coverageIndex = worker.indexOf('if (!hasResearchCoverage(coveredAnswer, requirements))');
  const completeIndex = worker.indexOf("status: 'COMPLETED', currentStage: 'Research complete'");
  assert.ok(coverageIndex >= 0 && completeIndex > coverageIndex, 'Research complete must occur after coverage validation');
  assert.match(roadmap, /Milestone 5B — Read-Only Crypto Intelligence Capability Expansion/);
  assert.match(roadmap, /token\.holders\.analyze/);
  assert.match(roadmap, /wallet\.performance\.analyze/);
  assert.match(roadmap, /token\.security\.assess/);
});
