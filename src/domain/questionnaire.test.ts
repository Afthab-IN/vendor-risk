import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import {
  checkEvidence,
  EVIDENCE_FACTOR,
  QUESTIONS,
  ratingForScore,
  scoreQuestionnaire,
  type EvidenceKind,
} from './questionnaire';
import { TODAY } from './testkit';
import type { Answer, AnswerValue, Evidence, Questionnaire } from './types';

const NONE: Evidence = { soc2: null, pentest: null, insurance: null, certification: null };
const FULL: Evidence = {
  soc2: { type: 'Type II', periodEnd: addDays(TODAY, -100), exceptions: 0 },
  pentest: { performedOn: addDays(TODAY, -100), openHighFindings: 0 },
  insurance: { expiresOn: addDays(TODAY, 100), coverageUsd: 10_000_000 },
  certification: { name: 'ISO/IEC 27001', expiresOn: addDays(TODAY, 100) },
};

function allAnswers(value: AnswerValue, documentOn: string | null = addDays(TODAY, -60)): Questionnaire {
  const answers: Record<string, Answer> = {};
  for (const q of QUESTIONS) answers[q.id] = q.evidence === 'document' ? { value, documentOn } : { value };
  return { sentOn: null, receivedOn: null, answers };
}

const totalWeight = QUESTIONS.reduce((s, q) => s + q.weight, 0);
const weightOf = (pred: (q: (typeof QUESTIONS)[number]) => boolean) =>
  QUESTIONS.filter(pred).reduce((s, q) => s + q.weight, 0);

describe('question bank', () => {
  it('has 30 questions with unique ids across nine domains', () => {
    expect(QUESTIONS).toHaveLength(30);
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(30);
    expect(new Set(QUESTIONS.map((q) => q.domain)).size).toBe(9);
  });
  it('marks MFA, encryption at rest and in transit, and breach notice as must-haves', () => {
    expect(QUESTIONS.filter((q) => q.mustHave).map((q) => q.id)).toEqual(['A1', 'D1', 'D2', 'I2']);
  });
  it('asks for SOC 2, pen test, insurance and certification evidence', () => {
    const kinds = new Set(QUESTIONS.map((q) => q.evidence).filter(Boolean));
    expect(kinds).toEqual(new Set(['soc2', 'pentest', 'insurance', 'certification', 'document']));
  });
});

describe('scoring', () => {
  it('gives 100 for every yes backed by current evidence', () => {
    const r = scoreQuestionnaire(allAnswers('yes'), FULL, 1, TODAY);
    expect(r).toMatchObject({
      score: 100,
      rating: 'strong',
      complete: true,
      answered: 30,
      evidenceDiscount: 0,
    });
    expect(r.evidenceGaps).toHaveLength(0);
  });

  it('halves claimed controls that have no evidence at all', () => {
    const r = scoreQuestionnaire(allAnswers('yes', null), NONE, 1, TODAY);
    const evidenced = weightOf((q) => Boolean(q.evidence));
    const expected = Math.round(
      ((totalWeight - evidenced * (1 - EVIDENCE_FACTOR.missing)) / totalWeight) * 100,
    );
    expect(r.score).toBe(expected);
    expect(r.evidenceDiscount).toBe(100 - expected);
    expect(r.evidenceGaps).toHaveLength(QUESTIONS.filter((q) => q.evidence).length);
  });

  it('scores partial as half and no as zero', () => {
    expect(scoreQuestionnaire(allAnswers('partial'), FULL, 1, TODAY).score).toBe(50);
    const no = scoreQuestionnaire(allAnswers('no'), FULL, 1, TODAY);
    expect(no.score).toBe(0);
    expect(no.rating).toBe('poor');
  });

  it('drops N/A questions from the denominator', () => {
    const q = allAnswers('yes');
    q.answers.A2 = { value: 'na' };
    q.answers.A3 = { value: 'no' };
    const r = scoreQuestionnaire(q, FULL, 1, TODAY);
    const possible = totalWeight - 1; // A2 weight 1
    expect(r.score).toBe(Math.round(((possible - 2) / possible) * 100)); // A3 weight 2 lost
    expect(r.results.find((x) => x.question.id === 'A2')?.earned).toBeNull();
  });

  it('counts unanswered questions as zero and marks the questionnaire incomplete', () => {
    const q = allAnswers('yes');
    delete q.answers.S4;
    delete q.answers.T1;
    const r = scoreQuestionnaire(q, FULL, 1, TODAY);
    expect(r.complete).toBe(false);
    expect(r.answered).toBe(28);
    expect(r.score).toBe(Math.round(((totalWeight - 2) / totalWeight) * 100));
  });

  it('is not assessed when nothing has been answered', () => {
    const r = scoreQuestionnaire({ sentOn: null, receivedOn: null, answers: {} }, FULL, 2, TODAY);
    expect(r).toMatchObject({ score: 0, rating: 'not-assessed', answered: 0 });
  });

  it('caps the rating at weak when a must-have control is missing, however high the score', () => {
    const q = allAnswers('yes');
    q.answers.A1 = { value: 'no' };
    const r = scoreQuestionnaire(q, FULL, 1, TODAY);
    expect(r.score).toBeGreaterThanOrEqual(80);
    expect(r.rating).toBe('weak');
    expect(r.mustHaveFailures.map((x) => x.id)).toEqual(['A1']);
  });

  it('does not treat a partial must-have as a knockout', () => {
    const q = allAnswers('yes');
    q.answers.A1 = { value: 'partial' };
    expect(scoreQuestionnaire(q, FULL, 1, TODAY).mustHaveFailures).toHaveLength(0);
  });

  it('reports a score per domain', () => {
    const q = allAnswers('yes');
    q.answers.D4 = { value: 'no' };
    const r = scoreQuestionnaire(q, FULL, 1, TODAY);
    const dp = r.byDomain.find((d) => d.domain === 'Data protection');
    expect(dp).toMatchObject({ possible: 11, earned: 9, score: 82 });
    expect(r.byDomain.find((d) => d.domain === 'Governance')?.score).toBe(100);
  });

  it.each([
    [80, 'strong'],
    [79, 'adequate'],
    [60, 'adequate'],
    [59, 'weak'],
    [40, 'weak'],
    [39, 'poor'],
  ] as const)('score %i rates %s', (score, rating) => {
    expect(ratingForScore(score)).toBe(rating);
  });
});

describe('evidence freshness', () => {
  const check = (kind: EvidenceKind, ev: Partial<Evidence>, tier: 1 | 2 | 3 | 4 = 1, answer?: Answer) =>
    checkEvidence(kind, { ...NONE, ...ev }, answer, tier, TODAY);

  it('treats a SOC 2 Type II as current for 12 months after the period end, then stale, then missing', () => {
    const soc2 = (age: number) => ({
      soc2: { type: 'Type II' as const, periodEnd: addDays(TODAY, -age), exceptions: 0 },
    });
    expect(check('soc2', soc2(365)).state).toBe('current');
    expect(check('soc2', soc2(366)).state).toBe('qualified');
    expect(check('soc2', soc2(548)).state).toBe('qualified');
    expect(check('soc2', soc2(549)).state).toBe('missing');
    expect(check('soc2', soc2(100)).goesStaleOn).toBe(addDays(TODAY, 266));
  });

  it('qualifies a Type I report and a report with exceptions', () => {
    expect(check('soc2', { soc2: { type: 'Type I', periodEnd: TODAY, exceptions: 0 } }).state).toBe(
      'qualified',
    );
    const ex = check('soc2', { soc2: { type: 'Type II', periodEnd: TODAY, exceptions: 2 } });
    expect(ex).toMatchObject({ state: 'qualified', reason: 'The auditor noted 2 exceptions.' });
  });

  it('qualifies a recent pen test that still has open high findings', () => {
    expect(check('pentest', { pentest: { performedOn: TODAY, openHighFindings: 1 } }).state).toBe(
      'qualified',
    );
    expect(
      check('pentest', { pentest: { performedOn: addDays(TODAY, -400), openHighFindings: 0 } }).state,
    ).toBe('qualified');
    expect(check('pentest', {}).state).toBe('missing');
  });

  it('checks insurance against the minimum for the tier', () => {
    const ins = { insurance: { expiresOn: addDays(TODAY, 30), coverageUsd: 2_000_000 } };
    expect(check('insurance', ins, 3).state).toBe('current');
    expect(check('insurance', ins, 1)).toMatchObject({
      state: 'qualified',
      reason: expect.stringContaining('$5M'),
    });
    expect(check('insurance', { insurance: { expiresOn: addDays(TODAY, -1), coverageUsd: 9e6 } }).state).toBe(
      'missing',
    );
    expect(check('insurance', { insurance: { expiresOn: TODAY, coverageUsd: 9e6 } }).state).toBe('current');
  });

  it('checks dated documents: none, future, older than two years', () => {
    expect(check('document', {}, 1, { value: 'yes' }).state).toBe('missing');
    expect(check('document', {}, 1, { value: 'yes', documentOn: addDays(TODAY, 1) }).state).toBe('missing');
    expect(check('document', {}, 1, { value: 'yes', documentOn: addDays(TODAY, -731) }).state).toBe(
      'qualified',
    );
    expect(check('document', {}, 1, { value: 'yes', documentOn: addDays(TODAY, -730) }).state).toBe(
      'current',
    );
  });

  it('applies the evidence factor inside the score: a stale SOC 2 costs 30% of S1', () => {
    const fresh = scoreQuestionnaire(allAnswers('yes'), FULL, 1, TODAY);
    const staleEv = {
      ...FULL,
      soc2: { type: 'Type II' as const, periodEnd: addDays(TODAY, -400), exceptions: 0 },
    };
    const stale = scoreQuestionnaire(allAnswers('yes'), staleEv, 1, TODAY);
    const s1 = stale.results.find((r) => r.question.id === 'S1');
    expect(s1?.earned).toBeCloseTo(3 * 0.7);
    expect(stale.score).toBe(Math.round(((totalWeight - 0.9) / totalWeight) * 100));
    expect(fresh.score - stale.score).toBeGreaterThan(0);
  });

  it('does not ask for evidence behind a "no"', () => {
    const r = scoreQuestionnaire(allAnswers('no'), NONE, 1, TODAY);
    expect(r.evidenceGaps).toHaveLength(0);
  });
});
