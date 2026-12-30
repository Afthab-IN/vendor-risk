import { describe, expect, it } from 'vitest';
import { assessVendor } from './assess';
import { createVendor, nextVendorId, validateIntake, type IntakeInput } from './intake';
import { answerQuestion, recordReview, setDocumentDate, updateEvidence } from './ops';
import { makeVendor, TODAY } from './testkit';

const input = (over: Partial<IntakeInput> = {}): IntakeInput => ({
  name: 'Willowbend Dictation',
  service: 'Overflow transcription',
  category: 'Clinical systems',
  owner: 'Grace Nakamura',
  website: 'willowbend.example',
  dataTypes: ['phi'],
  phiFunctions: ['receives', 'creates'],
  persistentStorage: true,
  exception: null,
  volume: 'moderate',
  sources: ['ehr'],
  access: 'file-transfer',
  criticality: 'moderate',
  startedOn: '2026-06-01',
  renewsOn: '2027-06-01',
  autoRenew: true,
  noticeDays: 60,
  annualValueUsd: 12000,
  ...over,
});

describe('intake validation', () => {
  it('accepts a complete vendor', () => {
    expect(validateIntake(input(), ['Pinecrest Labs'])).toEqual({});
  });

  it('rejects a duplicate name regardless of case and spacing', () => {
    expect(validateIntake(input({ name: '  pinecrest LABS ' }), ['Pinecrest Labs']).name).toMatch(/already/);
  });

  it('asks what the vendor does with PHI unless an exception applies', () => {
    expect(validateIntake(input({ phiFunctions: [] }), []).phiFunctions).toBeDefined();
    expect(validateIntake(input({ phiFunctions: [], sources: [], exception: 'incidental' }), [])).toEqual({});
  });

  it('checks contract dates and numbers', () => {
    expect(validateIntake(input({ renewsOn: '2026-05-01' }), []).renewsOn).toMatch(/after it starts/);
    expect(validateIntake(input({ renewsOn: '', autoRenew: true }), []).renewsOn).toBeDefined();
    expect(validateIntake(input({ renewsOn: '', autoRenew: false }), [])).toEqual({});
    expect(validateIntake(input({ startedOn: '2026-02-30' }), []).startedOn).toBeDefined();
    expect(validateIntake(input({ noticeDays: 400 }), []).noticeDays).toBeDefined();
    expect(validateIntake(input({ annualValueUsd: -1 }), []).annualValueUsd).toBeDefined();
  });

  it('creates an onboarding vendor that is immediately assessed as needing a BAA', () => {
    const v = createVendor(input(), 'V-043');
    expect(v).toMatchObject({ id: 'V-043', status: 'onboarding', baa: { status: 'none' } });
    const a = assessVendor(v, TODAY);
    expect(a.baa).toMatchObject({ position: 'missing', gap: true });
    expect(a.inherent.tier).toBe(2);
    expect(a.review.state).toBe('overdue');
  });

  it('drops PHI functions when an exception is chosen', () => {
    const v = createVendor(input({ exception: 'treatment-provider' }), 'V-050');
    expect(v.phi).toMatchObject({ functions: [], persistentStorage: false, exception: 'treatment-provider' });
    expect(createVendor(input({ dataTypes: ['pii'] }), 'V-051').phi).toBeNull();
  });

  it('numbers new vendors after the highest existing id', () => {
    expect(nextVendorId(['V-001', 'V-042', 'V-007'])).toBe('V-043');
    expect(nextVendorId([])).toBe('V-001');
  });
});

describe('record edits', () => {
  it('answers and clears questions, stamping the received date once', () => {
    const v = makeVendor();
    const r = answerQuestion(v, 'A1', 'yes', TODAY);
    expect(r.ok && r.value.questionnaire).toMatchObject({
      receivedOn: TODAY,
      answers: { A1: { value: 'yes' } },
    });
    if (!r.ok) return;
    const cleared = answerQuestion(r.value, 'A1', null, '2026-07-01');
    expect(cleared.ok && cleared.value.questionnaire).toMatchObject({ receivedOn: TODAY, answers: {} });
    expect(answerQuestion(v, 'ZZ', 'yes', TODAY).ok).toBe(false);
  });

  it('dates documents only for document questions that have an answer', () => {
    const answered = answerQuestion(makeVendor(), 'G2', 'yes', TODAY);
    if (!answered.ok) throw new Error();
    expect(setDocumentDate(answered.value, 'G2', '2026-01-01', TODAY).ok).toBe(true);
    expect(setDocumentDate(answered.value, 'G2', '2026-07-01', TODAY).ok).toBe(false);
    expect(setDocumentDate(answered.value, 'A1', '2026-01-01', TODAY).ok).toBe(false);
    expect(setDocumentDate(makeVendor(), 'G2', '2026-01-01', TODAY).ok).toBe(false);
  });

  it('validates evidence', () => {
    const v = makeVendor();
    expect(
      updateEvidence(v, { soc2: { type: 'Type II', periodEnd: '2026-07-01', exceptions: 0 } }, TODAY).ok,
    ).toBe(false);
    expect(
      updateEvidence(v, { pentest: { performedOn: '2026-01-01', openHighFindings: -1 } }, TODAY).ok,
    ).toBe(false);
    expect(updateEvidence(v, { insurance: { expiresOn: '2027-01-01', coverageUsd: 0 } }, TODAY).ok).toBe(
      false,
    );
    const good = updateEvidence(v, { insurance: { expiresOn: '2027-01-01', coverageUsd: 5e6 } }, TODAY);
    expect(good.ok && good.value.evidence.insurance?.coverageUsd).toBe(5e6);
  });

  it('records reviews newest first, needs a note for conditions, and activates an onboarding vendor', () => {
    const v = makeVendor({ status: 'onboarding' });
    const base = { date: TODAY, reviewer: 'Lena Fischer', outcome: 'approved' as const, note: '' };
    expect(recordReview(v, { ...base, date: '2026-06-16' }, TODAY).ok).toBe(false);
    expect(recordReview(v, { ...base, reviewer: ' ' }, TODAY).ok).toBe(false);
    expect(recordReview(v, { ...base, outcome: 'approved-with-conditions' }, TODAY).ok).toBe(false);
    const r = recordReview(v, base, TODAY);
    expect(r.ok && r.value.status).toBe('active');
    if (!r.ok) return;
    const again = recordReview(r.value, { ...base, date: '2026-01-01' }, TODAY);
    expect(again.ok && again.value.reviews.map((x) => x.date)).toEqual([TODAY, '2026-01-01']);
    const rejected = recordReview(v, { ...base, outcome: 'rejected', note: 'No MFA' }, TODAY);
    expect(rejected.ok && rejected.value.status).toBe('onboarding');
    expect(recordReview(makeVendor({ status: 'offboarded' }), base, TODAY).ok).toBe(false);
  });
});
