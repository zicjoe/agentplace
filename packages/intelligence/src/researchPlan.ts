import type { IntelligenceEvidence, IntelligenceInvocation, IntelligenceRouteInvocation, IntelligenceSubject } from './index.js';

export const RESEARCH_PLAN_VERSION = 'm17-r4d-v1';

// These are actual connector constraints, not inferred protocol classifications.
// Unknown connectors retain legacy kind matching; the Router is still the
// authority on lifecycle, network eligibility, credentials and permissions.
const connectorScopes: Readonly<Record<string, { networks: readonly string[]; subjects: readonly string[] }>> = {
  'thegraph-uniswap-v3-arbitrum-v1': {
    networks: ['arbitrum'], subjects: ['uniswap', 'uniswap v3', 'uniswap-v3', 'uniswapv3', 'uniswap version 3'],
  },
};

const normalized = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
const subjectKey = (s: IntelligenceSubject) => JSON.stringify([s.kind, s.query.trim(), s.network?.trim() ?? '', s.address?.trim() ?? '']);

export function intelligenceDependencyRank(capabilityId: string): number {
  if (capabilityId === 'token.deployer.analyze') return 0;
  if (capabilityId === 'smartmoney.accumulation.detect') return 3;
  if (capabilityId === 'wallet.activity.analyze') return 2;
  return 1;
}

function kindMatches(capabilityId: string, subject: IntelligenceSubject): boolean {
  if (capabilityId.startsWith('wallet.')) return subject.kind === 'wallet';
  if (capabilityId.startsWith('protocol.')) return subject.kind === 'protocol';
  if (capabilityId.startsWith('stablecoin.')) return subject.kind === 'stablecoin';
  return subject.kind === 'token' || subject.kind === 'stablecoin';
}

export function connectorCompatibility(candidate: IntelligenceInvocation, subject: IntelligenceSubject): string | null {
  if (!kindMatches(candidate.capabilityId, subject)) return 'subject_kind_mismatch';
  if (subject.network && candidate.supportedNetworks?.length && !candidate.supportedNetworks.includes(subject.network)) return 'candidate_network_unsupported';
  const scope = connectorScopes[candidate.implementationId];
  if (!scope) return null;
  if (!scope.subjects.includes(normalized(subject.query))) return 'connector_subject_unsupported';
  if (!subject.network || !scope.networks.includes(normalized(subject.network))) return 'connector_network_unresolved_or_unsupported';
  return null;
}

export interface ResearchPlanStep {
  id: string;
  capabilityId: string;
  subject: IntelligenceSubject;
  candidates: IntelligenceInvocation[];
  rejectedCandidates: { implementationId: string; provider: string; reason: string }[];
  dependsOn: string[];
}
export interface ResearchExecutionPlan {
  policyVersion: string;
  subjects: IntelligenceSubject[];
  steps: ResearchPlanStep[];
  skipped: { capabilityId: string; subject?: IntelligenceSubject; reason: string; rejectedCandidates?: ResearchPlanStep['rejectedCandidates'] }[];
  inputSubjectCount: number;
  inputRouteCount: number;
  omittedSubjects: number;
  omittedRoutes: number;
}

/** Plan only from Router-approved candidates; no new calls or authority. */
export function buildResearchExecutionPlan(subjects: readonly IntelligenceSubject[], routes: readonly IntelligenceRouteInvocation[]): ResearchExecutionPlan {
  const unique = [...new Map(subjects.map(s => [subjectKey(s), s])).values()];
  const bounded = unique.slice(0, 12);
  const plan: ResearchExecutionPlan = { policyVersion: RESEARCH_PLAN_VERSION, subjects: bounded, steps: [], skipped: [], inputSubjectCount: subjects.length, inputRouteCount: routes.length, omittedSubjects: unique.length - bounded.length, omittedRoutes: Math.max(0, routes.length - 24) };
  const ordered = routes.slice(0, 24).sort((a,b) => intelligenceDependencyRank(a.capabilityId) - intelligenceDependencyRank(b.capabilityId));
  for (const route of ordered) {
    const matching = bounded.filter(subject => kindMatches(route.capabilityId, subject));
    if (!matching.length) plan.skipped.push({ capabilityId: route.capabilityId, reason: 'no_matching_subject_kind' });
    for (const subject of matching.slice(6)) plan.skipped.push({ capabilityId: route.capabilityId, subject, reason: 'subject_limit' });
    // Keep existing limits; rejected candidates do not consume paid attempts.
    for (const subject of matching.slice(0, 6)) {
      const candidates: IntelligenceInvocation[] = [];
      const rejectedCandidates: ResearchPlanStep['rejectedCandidates'] = [];
      for (const candidate of route.candidates.filter(c => c.capabilityId === route.capabilityId).slice(0, 8)) {
        const reason = connectorCompatibility(candidate, subject);
        if (reason) rejectedCandidates.push({ implementationId: candidate.implementationId, provider: candidate.provider, reason });
        else candidates.push(candidate);
      }
      if (!candidates.length) {
        plan.skipped.push({ capabilityId: route.capabilityId, subject, reason: 'no_compatible_candidate', rejectedCandidates });
        continue;
      }
      const dependsOn = plan.steps.filter(prior => {
        if (route.capabilityId === 'wallet.activity.analyze' && prior.capabilityId === 'token.deployer.analyze') return /\b(?:creator|deployer)\b/i.test(subject.query) && !subject.address;
        return route.capabilityId === 'smartmoney.accumulation.detect' && ['smartmoney.flow.read','token.smartmoney.read'].includes(prior.capabilityId) && subjectKey(prior.subject) === subjectKey(subject);
      }).map(prior => prior.id);
      plan.steps.push({ id: `S${plan.steps.length + 1}`, capabilityId: route.capabilityId, subject, candidates, rejectedCandidates, dependsOn });
    }
  }
  return plan;
}

function mentions(text: string, query: string): boolean {
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return !!escaped && new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, 'i').test(text);
}

// Association is deliberately lexical and advisory. An observed provider row
// (even verified) never proves that a natural-language requirement is satisfied.
export function researchPlanDiagnostics(plan: ResearchExecutionPlan, requirements: readonly { id: string; text: string }[], evidence: readonly IntelligenceEvidence[], nonLiveCapabilities: readonly string[]) {
  const steps = plan.steps.map(step => {
    const rows = evidence.filter(row => row.capabilityId === step.capabilityId && row.subjectKind === step.subject.kind && row.subjectQuery === step.subject.query && (!step.subject.network || row.network === step.subject.network) && (!step.subject.address || row.address === step.subject.address) && step.candidates.some(c => c.implementationId === row.implementationId && c.provider === row.provider));
    const observationStatus = rows.some(row => row.status === 'verified') ? 'verified_record_present' : rows.some(row => row.status === 'partial') ? 'partial_record_present' : rows.length ? 'unavailable_or_error_records' : 'no_matching_record';
    const observations = rows.map(row => {
      const telemetry = row.data?.requestTelemetry as {outboundAttempts?: unknown;cacheReuses?: unknown} | undefined;
      return { evidenceId: row.id, implementationId: row.implementationId, status: row.status,
        outboundAttempts: typeof telemetry?.outboundAttempts === 'number' ? telemetry.outboundAttempts : null,
        cacheReuses: typeof telemetry?.cacheReuses === 'number' ? telemetry.cacheReuses : null };
    });
    return { ...step, evidenceIds: rows.map(row => row.id), observations, observationStatus };
  });
  return { ...plan, steps, nonLiveCapabilities: [...nonLiveCapabilities], requirements: requirements.map(requirement => ({ id: requirement.id, candidateStepIds: steps.filter(step => mentions(requirement.text, step.subject.query)).map(step => step.id), coverage: 'not_assessed_by_planner' as const })) };
}

export function researchPlanGapNote(plan: ResearchExecutionPlan): string {
  const skipped = plan.skipped.slice(0, 12).map(s => `${s.capabilityId}${s.subject ? ` / ${s.subject.query} / ${s.subject.network || 'network unresolved'}` : ''}: ${s.reason}`);
  if (!skipped.length && !plan.omittedRoutes && !plan.omittedSubjects) return '';
  return `Structured retrieval planning gaps (not provider failures or proof a market does not exist): ${skipped.join('; ')}. Additional skipped pairs: ${Math.max(0, plan.skipped.length - skipped.length)}; omitted routes: ${plan.omittedRoutes}; omitted subjects: ${plan.omittedSubjects}. Investigate relevant gaps using eligible evidence; explicitly disclose anything not established.`;
}
