/** Pure edits to a vendor record. The store calls these; views never change records directly. */
import type { Result } from './baa';
import { isIsoDate } from './dates';
import { QUESTION_BY_ID } from './questionnaire';
import type { Answer, AnswerValue, Evidence, ReviewOutcome, Vendor } from './types';

export function answerQuestion(
  v: Vendor,
  questionId: string,
  value: AnswerValue | null,
  today: string,
): Result<Vendor> {
  if (!QUESTION_BY_ID.has(questionId)) return { ok: false, error: `Unknown question ${questionId}.` };
  const answers = { ...v.questionnaire.answers };
  if (value === null) delete answers[questionId];
  else answers[questionId] = { ...answers[questionId], value } satisfies Answer;
  return {
    ok: true,
    value: {
      ...v,
      questionnaire: { ...v.questionnaire, answers, receivedOn: v.questionnaire.receivedOn ?? today },
    },
  };
}

export function setDocumentDate(
  v: Vendor,
  questionId: string,
  on: string | null,
  today: string,
): Result<Vendor> {
  const q = QUESTION_BY_ID.get(questionId);
  if (!q || q.evidence !== 'document') return { ok: false, error: 'That question does not take a document.' };
  if (on !== null && (!isIsoDate(on) || on > today))
    return { ok: false, error: 'Document date must be a real date, not in the future.' };
  const current = v.questionnaire.answers[questionId];
  if (!current) return { ok: false, error: 'Answer the question first.' };
  return {
    ok: true,
    value: {
      ...v,
      questionnaire: {
        ...v.questionnaire,
        answers: { ...v.questionnaire.answers, [questionId]: { ...current, documentOn: on } },
      },
    },
  };
}

export function sendQuestionnaire(v: Vendor, on: string): Result<Vendor> {
  return { ok: true, value: { ...v, questionnaire: { ...v.questionnaire, sentOn: on } } };
}

export function updateEvidence(v: Vendor, patch: Partial<Evidence>, today: string): Result<Vendor> {
  const next = { ...v.evidence, ...patch };
  if (next.soc2 && (!isIsoDate(next.soc2.periodEnd) || next.soc2.periodEnd > today))
    return { ok: false, error: 'SOC 2 period end must be a past date.' };
  if (next.pentest && (!isIsoDate(next.pentest.performedOn) || next.pentest.performedOn > today))
    return { ok: false, error: 'Pen test date must be a past date.' };
  if (next.pentest && next.pentest.openHighFindings < 0)
    return { ok: false, error: 'Open findings cannot be negative.' };
  if (next.insurance && (!isIsoDate(next.insurance.expiresOn) || next.insurance.coverageUsd <= 0))
    return { ok: false, error: 'Insurance needs an expiry date and a coverage amount.' };
  return { ok: true, value: { ...v, evidence: next } };
}

export function recordReview(
  v: Vendor,
  input: { date: string; reviewer: string; outcome: ReviewOutcome; note: string },
  today: string,
): Result<Vendor> {
  if (v.status === 'offboarded') return { ok: false, error: 'This vendor has been offboarded.' };
  if (!isIsoDate(input.date) || input.date > today)
    return { ok: false, error: 'Review date cannot be in the future.' };
  if (!input.reviewer.trim()) return { ok: false, error: 'Name the reviewer.' };
  if (input.outcome !== 'approved' && !input.note.trim())
    return { ok: false, error: 'Explain the conditions or the rejection in the note.' };
  const reviews = [...v.reviews, { ...input, reviewer: input.reviewer.trim(), note: input.note.trim() }].sort(
    (a, b) => (a.date < b.date ? 1 : -1),
  );
  const status = v.status === 'onboarding' && input.outcome !== 'rejected' ? 'active' : v.status;
  return { ok: true, value: { ...v, reviews, status } };
}
