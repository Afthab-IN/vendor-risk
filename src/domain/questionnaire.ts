/**
 * A 30-question security questionnaire in the style of a SIG Lite, scored with evidence weighting.
 *
 * Each answer earns yes = 1, partial = 0.5, no = 0, times the question's weight (1 to 3). N/A questions
 * leave the denominator; unanswered ones count as 0. Where a question needs evidence (a SOC 2 report, a
 * pen test, an insurance certificate or a dated document), a claimed control only earns full credit if
 * the evidence is current:
 *   current = 1.0, qualified (stale, exceptions, open findings, under the minimum) = 0.7, missing = 0.5.
 * Must-have controls answered "no" cap the rating at Weak, whatever the total.
 */
import { addDays, daysBetween } from './dates';
import type { Tier } from './tiering';
import type { Answer, AnswerValue, Evidence, Questionnaire } from './types';

export type Domain =
  | 'Governance'
  | 'People'
  | 'Access control'
  | 'Data protection'
  | 'Vulnerability management'
  | 'Incident response'
  | 'Resilience'
  | 'Third parties'
  | 'Assurance';

export type EvidenceKind = 'soc2' | 'pentest' | 'insurance' | 'certification' | 'document';

export interface Question {
  id: string;
  domain: Domain;
  text: string;
  weight: 1 | 2 | 3;
  mustHave?: boolean;
  evidence?: EvidenceKind;
}

export const QUESTIONS: readonly Question[] = [
  {
    id: 'G1',
    domain: 'Governance',
    text: 'A named person is accountable for the security program.',
    weight: 2,
  },
  {
    id: 'G2',
    domain: 'Governance',
    text: 'Written security policies exist and were reviewed in the last 12 months.',
    weight: 2,
    evidence: 'document',
  },
  {
    id: 'G3',
    domain: 'Governance',
    text: 'A risk assessment covering systems that hold customer data is done every year.',
    weight: 2,
    evidence: 'document',
  },
  {
    id: 'P1',
    domain: 'People',
    text: 'Staff with access to customer data pass a background check.',
    weight: 1,
  },
  {
    id: 'P2',
    domain: 'People',
    text: 'Staff complete security and HIPAA training at hire and every year.',
    weight: 2,
    evidence: 'document',
  },
  {
    id: 'P3',
    domain: 'People',
    text: 'All staff and contractors sign confidentiality agreements.',
    weight: 1,
  },
  {
    id: 'A1',
    domain: 'Access control',
    text: 'Multi-factor authentication protects all remote and administrative access.',
    weight: 3,
    mustHave: true,
  },
  {
    id: 'A2',
    domain: 'Access control',
    text: 'Customer users can sign in through SSO (SAML or OIDC).',
    weight: 1,
  },
  {
    id: 'A3',
    domain: 'Access control',
    text: 'Privileged accounts are reviewed at least every quarter.',
    weight: 2,
  },
  {
    id: 'A4',
    domain: 'Access control',
    text: 'Access is removed within 24 hours when someone leaves.',
    weight: 2,
  },
  {
    id: 'D1',
    domain: 'Data protection',
    text: 'Customer data is encrypted at rest (AES-256 or equivalent).',
    weight: 3,
    mustHave: true,
  },
  {
    id: 'D2',
    domain: 'Data protection',
    text: 'Data in transit is encrypted with TLS 1.2 or later.',
    weight: 3,
    mustHave: true,
  },
  {
    id: 'D3',
    domain: 'Data protection',
    text: 'Encryption keys are held in a key management service with separated duties.',
    weight: 1,
  },
  {
    id: 'D4',
    domain: 'Data protection',
    text: 'Customer data is stored and processed only in the United States.',
    weight: 2,
  },
  {
    id: 'D5',
    domain: 'Data protection',
    text: 'Data is returned or destroyed at contract end, with a certificate of destruction.',
    weight: 2,
  },
  {
    id: 'V1',
    domain: 'Vulnerability management',
    text: 'An independent penetration test was done in the last 12 months.',
    weight: 3,
    evidence: 'pentest',
  },
  {
    id: 'V2',
    domain: 'Vulnerability management',
    text: 'Critical vulnerabilities are patched within 15 days.',
    weight: 2,
  },
  {
    id: 'V3',
    domain: 'Vulnerability management',
    text: 'External and internal systems are scanned for vulnerabilities continuously.',
    weight: 1,
  },
  {
    id: 'V4',
    domain: 'Vulnerability management',
    text: 'Endpoint detection and response runs on all servers and workstations.',
    weight: 2,
  },
  {
    id: 'I1',
    domain: 'Incident response',
    text: 'An incident response plan exists and is exercised every year.',
    weight: 2,
    evidence: 'document',
  },
  {
    id: 'I2',
    domain: 'Incident response',
    text: 'Customers are told about a breach within a defined, written window.',
    weight: 3,
    mustHave: true,
  },
  {
    id: 'I3',
    domain: 'Incident response',
    text: 'Security logs are kept for at least 12 months and monitored.',
    weight: 2,
  },
  {
    id: 'R1',
    domain: 'Resilience',
    text: 'Backups are encrypted, kept off site or immutable, and restores are tested.',
    weight: 2,
  },
  {
    id: 'R2',
    domain: 'Resilience',
    text: 'The disaster recovery plan was tested in the last 12 months against a stated recovery time.',
    weight: 2,
    evidence: 'document',
  },
  {
    id: 'T1',
    domain: 'Third parties',
    text: 'A subprocessor list is kept and customers are told before it changes.',
    weight: 1,
  },
  {
    id: 'T2',
    domain: 'Third parties',
    text: 'Subcontractors that handle customer data sign equivalent terms, including BAAs.',
    weight: 2,
  },
  {
    id: 'S1',
    domain: 'Assurance',
    text: 'A current SOC 2 Type II report is available.',
    weight: 3,
    evidence: 'soc2',
  },
  {
    id: 'S2',
    domain: 'Assurance',
    text: 'Holds another current certification (HITRUST or ISO/IEC 27001).',
    weight: 1,
    evidence: 'certification',
  },
  {
    id: 'S3',
    domain: 'Assurance',
    text: 'Carries cyber liability insurance at Cedarline’s minimum for the tier.',
    weight: 2,
    evidence: 'insurance',
  },
  {
    id: 'S4',
    domain: 'Assurance',
    text: 'Agrees to a right to audit or to answer follow-up assessments.',
    weight: 1,
  },
];

export const QUESTION_BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));

export const ANSWER_VALUE: Record<Exclude<AnswerValue, 'na'>, number> = { yes: 1, partial: 0.5, no: 0 };

/** How long a report stays fresh, and the grace period in which it still counts as stale (not missing). */
export const FRESH_DAYS = 365;
export const STALE_DAYS = 548;
export const DOCUMENT_FRESH_DAYS = 730;

export const INSURANCE_MINIMUM: Record<Tier, number> = {
  1: 5_000_000,
  2: 5_000_000,
  3: 2_000_000,
  4: 1_000_000,
};

export type EvidenceState = 'current' | 'qualified' | 'missing';

export const EVIDENCE_FACTOR: Record<EvidenceState, number> = { current: 1, qualified: 0.7, missing: 0.5 };

export interface EvidenceCheck {
  state: EvidenceState;
  reason: string;
  /** When current evidence turns stale, or qualified evidence lapses. */
  goesStaleOn: string | null;
}

/** Judges one piece of evidence against the date and the vendor's tier. */
export function checkEvidence(
  kind: EvidenceKind,
  evidence: Evidence,
  answer: Answer | undefined,
  tier: Tier,
  today: string,
): EvidenceCheck {
  switch (kind) {
    case 'soc2': {
      const r = evidence.soc2;
      if (!r) return { state: 'missing', reason: 'No SOC 2 report on file.', goesStaleOn: null };
      const age = daysBetween(r.periodEnd, today);
      if (age > STALE_DAYS)
        return { state: 'missing', reason: 'SOC 2 report is more than 18 months old.', goesStaleOn: null };
      if (age > FRESH_DAYS)
        return {
          state: 'qualified',
          reason: 'SOC 2 period ended more than 12 months ago. Ask for a bridge letter or the new report.',
          goesStaleOn: addDays(r.periodEnd, STALE_DAYS + 1),
        };
      if (r.type === 'Type I')
        return {
          state: 'qualified',
          reason: 'Type I only shows design at a point in time, not that controls operated.',
          goesStaleOn: addDays(r.periodEnd, FRESH_DAYS + 1),
        };
      if (r.exceptions > 0)
        return {
          state: 'qualified',
          reason: `The auditor noted ${r.exceptions} exception${r.exceptions === 1 ? '' : 's'}.`,
          goesStaleOn: addDays(r.periodEnd, FRESH_DAYS + 1),
        };
      return {
        state: 'current',
        reason: 'Current SOC 2 Type II, no exceptions.',
        goesStaleOn: addDays(r.periodEnd, FRESH_DAYS + 1),
      };
    }
    case 'pentest': {
      const p = evidence.pentest;
      if (!p) return { state: 'missing', reason: 'No penetration test summary on file.', goesStaleOn: null };
      const age = daysBetween(p.performedOn, today);
      if (age > STALE_DAYS)
        return { state: 'missing', reason: 'Last pen test is more than 18 months old.', goesStaleOn: null };
      if (age > FRESH_DAYS)
        return {
          state: 'qualified',
          reason: 'Pen test is more than 12 months old.',
          goesStaleOn: addDays(p.performedOn, STALE_DAYS + 1),
        };
      if (p.openHighFindings > 0)
        return {
          state: 'qualified',
          reason: `${p.openHighFindings} high or critical finding${p.openHighFindings === 1 ? '' : 's'} still open.`,
          goesStaleOn: addDays(p.performedOn, FRESH_DAYS + 1),
        };
      return {
        state: 'current',
        reason: 'Pen test in the last 12 months, findings closed.',
        goesStaleOn: addDays(p.performedOn, FRESH_DAYS + 1),
      };
    }
    case 'insurance': {
      const i = evidence.insurance;
      if (!i) return { state: 'missing', reason: 'No certificate of insurance on file.', goesStaleOn: null };
      if (i.expiresOn < today)
        return { state: 'missing', reason: 'Insurance certificate has expired.', goesStaleOn: null };
      if (i.coverageUsd < INSURANCE_MINIMUM[tier])
        return {
          state: 'qualified',
          reason: `Coverage is below the ${formatUsd(INSURANCE_MINIMUM[tier])} minimum for Tier ${tier}.`,
          goesStaleOn: addDays(i.expiresOn, 1),
        };
      return {
        state: 'current',
        reason: 'Certificate current and at the minimum.',
        goesStaleOn: addDays(i.expiresOn, 1),
      };
    }
    case 'certification': {
      const c = evidence.certification;
      if (!c) return { state: 'missing', reason: 'No certification on file.', goesStaleOn: null };
      if (c.expiresOn < today)
        return { state: 'missing', reason: `${c.name} certificate has expired.`, goesStaleOn: null };
      return {
        state: 'current',
        reason: `${c.name} certificate current.`,
        goesStaleOn: addDays(c.expiresOn, 1),
      };
    }
    case 'document': {
      const on = answer?.documentOn;
      if (!on) return { state: 'missing', reason: 'Answer not backed by a document.', goesStaleOn: null };
      const age = daysBetween(on, today);
      if (age < 0) return { state: 'missing', reason: 'Document date is in the future.', goesStaleOn: null };
      if (age > DOCUMENT_FRESH_DAYS)
        return {
          state: 'qualified',
          reason: 'Supporting document is more than two years old.',
          goesStaleOn: null,
        };
      return {
        state: 'current',
        reason: 'Supporting document on file.',
        goesStaleOn: addDays(on, DOCUMENT_FRESH_DAYS + 1),
      };
    }
  }
}

export type ControlRating = 'strong' | 'adequate' | 'weak' | 'poor' | 'not-assessed';

export const RATING_LABEL: Record<ControlRating, string> = {
  strong: 'Strong',
  adequate: 'Adequate',
  weak: 'Weak',
  poor: 'Poor',
  'not-assessed': 'Not assessed',
};

export function ratingForScore(score: number): Exclude<ControlRating, 'not-assessed'> {
  if (score >= 80) return 'strong';
  if (score >= 60) return 'adequate';
  if (score >= 40) return 'weak';
  return 'poor';
}

export interface QuestionResult {
  question: Question;
  answer: Answer | undefined;
  /** Points earned out of `question.weight`. Null when N/A. */
  earned: number | null;
  evidence: EvidenceCheck | null;
}

export interface DomainScore {
  domain: Domain;
  score: number | null;
  earned: number;
  possible: number;
}

export interface QuestionnaireScore {
  /** 0 to 100, or 0 when nothing has been answered. */
  score: number;
  rating: ControlRating;
  answered: number;
  total: number;
  complete: boolean;
  mustHaveFailures: Question[];
  /** Questions where the answer claims a control but the evidence is not current. */
  evidenceGaps: QuestionResult[];
  results: QuestionResult[];
  byDomain: DomainScore[];
  /** Points lost purely to missing or stale evidence. */
  evidenceDiscount: number;
}

export function scoreQuestionnaire(
  q: Questionnaire,
  evidence: Evidence,
  tier: Tier,
  today: string,
): QuestionnaireScore {
  let earned = 0;
  let possible = 0;
  let undiscounted = 0;
  let answered = 0;
  const results: QuestionResult[] = [];
  const domains = new Map<Domain, { earned: number; possible: number }>();
  const mustHaveFailures: Question[] = [];

  for (const question of QUESTIONS) {
    const answer = q.answers[question.id];
    if (answer) answered++;
    const d = domains.get(question.domain) ?? { earned: 0, possible: 0 };
    domains.set(question.domain, d);
    if (answer?.value === 'na') {
      results.push({ question, answer, earned: null, evidence: null });
      continue;
    }
    const base = answer ? ANSWER_VALUE[answer.value] : 0;
    const check =
      question.evidence && answer && base > 0
        ? checkEvidence(question.evidence, evidence, answer, tier, today)
        : null;
    const factor = check ? EVIDENCE_FACTOR[check.state] : 1;
    const points = question.weight * base * factor;
    earned += points;
    undiscounted += question.weight * base;
    possible += question.weight;
    d.earned += points;
    d.possible += question.weight;
    if (question.mustHave && answer?.value === 'no') mustHaveFailures.push(question);
    results.push({ question, answer, earned: points, evidence: check });
  }

  const score = possible === 0 ? 0 : Math.round((earned / possible) * 100);
  let rating: ControlRating = answered === 0 ? 'not-assessed' : ratingForScore(score);
  if (mustHaveFailures.length > 0 && (rating === 'strong' || rating === 'adequate')) rating = 'weak';

  return {
    score: answered === 0 ? 0 : score,
    rating,
    answered,
    total: QUESTIONS.length,
    complete: answered === QUESTIONS.length,
    mustHaveFailures,
    evidenceGaps: results.filter((r) => r.evidence && r.evidence.state !== 'current'),
    results,
    byDomain: [...domains.entries()].map(([domain, v]) => ({
      domain,
      earned: v.earned,
      possible: v.possible,
      score: v.possible === 0 ? null : Math.round((v.earned / v.possible) * 100),
    })),
    evidenceDiscount: possible === 0 ? 0 : Math.round(((undiscounted - earned) / possible) * 100),
  };
}

export function formatUsd(n: number): string {
  if (n >= 1_000_000) return `$${+(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${Math.round(n / 1_000)}k`;
  return `$${n}`;
}
