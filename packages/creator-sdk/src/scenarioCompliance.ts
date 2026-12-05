/** M17 Stage 2C-B: bounded observable scenario checks, not an AI compliance certification. */
export type CreatorScenarioCheckKind = 'contains' | 'excludes';
export interface CreatorScenarioCheck { kind: CreatorScenarioCheckKind; phrase: string; }
export interface CreatorScenarioInput {
  scenario: string;
  expected: string;
  checks: CreatorScenarioCheck[];
  requireMethodology: boolean;
}
export type CreatorScenarioVerdict = 'passed' | 'failed' | 'inconclusive';
export interface CreatorScenarioCheckResult {
  kind: CreatorScenarioCheckKind;
  phrase: string;
  passed: boolean;
}
export interface CreatorScenarioAssessment {
  verdict: CreatorScenarioVerdict;
  checks: CreatorScenarioCheckResult[];
  methodology: 'supplied' | 'not_supplied' | 'unverified';
  reason: string;
  /** A lexical check is not proof that a Worker understood or obeyed a rule. */
  complianceProven: false;
}

export function validateCreatorScenario(value: unknown): CreatorScenarioInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('INVALID_CREATOR_SCENARIO');
  const row = value as Record<string, unknown>;
  const scenario = typeof row.scenario === 'string' ? row.scenario.trim() : '';
  const expected = typeof row.expected === 'string' ? row.expected.trim() : '';
  if (!scenario || scenario.length > 4000 || !expected || expected.length > 2000) throw new Error('INVALID_CREATOR_SCENARIO');
  if (row.requireMethodology !== true && row.requireMethodology !== false) throw new Error('INVALID_CREATOR_SCENARIO');
  if (!Array.isArray(row.checks) || row.checks.length > 8) throw new Error('INVALID_CREATOR_SCENARIO_CHECKS');
  const checks: CreatorScenarioCheck[] = row.checks.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('INVALID_CREATOR_SCENARIO_CHECKS');
    const candidate = item as Record<string, unknown>;
    const phrase = typeof candidate.phrase === 'string' ? candidate.phrase.trim() : '';
    if ((candidate.kind !== 'contains' && candidate.kind !== 'excludes') || !phrase || phrase.length > 120) {
      throw new Error('INVALID_CREATOR_SCENARIO_CHECKS');
    }
    return { kind: candidate.kind, phrase };
  });
  if (new Set(checks.map((check) => `${check.kind}:${check.phrase.toLocaleLowerCase('en')}`)).size !== checks.length) {
    throw new Error('INVALID_CREATOR_SCENARIO_CHECKS');
  }
  return { scenario, expected, checks, requireMethodology: row.requireMethodology };
}

/** Only compare an actual completed, owner-scoped Job output; no LLM self-grading. */
export function assessCreatorScenario(
  input: CreatorScenarioInput,
  evidence: { output: string | null; versionMatch: boolean; methodology: 'supplied' | 'not_supplied' | 'unverified' },
): CreatorScenarioAssessment {
  const base = { methodology: evidence.methodology, complianceProven: false as const };
  if (!evidence.versionMatch) return { ...base, verdict: 'inconclusive', checks: [], reason: 'The completed Job was not pinned to the requested Worker version.' };
  if (evidence.output === null || !evidence.output.trim()) {
    return { ...base, verdict: 'inconclusive', checks: [], reason: 'No completed lead Worker answer could be verified for this Job.' };
  }
  if (input.requireMethodology && evidence.methodology !== 'supplied') {
    return { ...base, verdict: 'inconclusive', checks: [], reason: 'The completed model-run record does not prove that the pinned methodology was supplied.' };
  }
  if (input.checks.length === 0) {
    return { ...base, verdict: 'inconclusive', checks: [], reason: 'No machine-checkable assertions were defined. Review the actual answer against the expected behavior manually.' };
  }
  const answer = evidence.output.normalize('NFKC').toLocaleLowerCase('en');
  const checks = input.checks.map((check) => {
    const found = answer.includes(check.phrase.normalize('NFKC').toLocaleLowerCase('en'));
    return { ...check, passed: check.kind === 'contains' ? found : !found };
  });
  const allPassed = checks.every((check) => check.passed);
  return {
    ...base,
    verdict: allPassed ? 'passed' : 'failed',
    checks,
    reason: allPassed
      ? 'All selected literal text checks matched the observed answer. Semantic methodology compliance still requires review.'
      : 'At least one literal text check did not match. Review the full Job answer before interpreting the result.',
  };
}
