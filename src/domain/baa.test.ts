import { describe, expect, it } from 'vitest';
import {
  assessBaa,
  assessBaaRequirement,
  CLAUSES,
  effectiveBaaStatus,
  listVerbs,
  noticeWindowState,
  recordSignedBaa,
  requestBaa,
  reviewClauses,
} from './baa';
import { makeVendor, phiVendor, TODAY } from './testkit';
import type { BaaRecord, ClauseId, PhiProfile } from './types';

const profile = (p: Partial<PhiProfile>): PhiProfile => ({
  functions: [],
  persistentStorage: false,
  encryptedNoKey: false,
  exception: null,
  volume: 'low',
  sources: ['ehr'],
  ...p,
});

const req = (p: Partial<PhiProfile>, dataTypes = ['phi' as const]) =>
  assessBaaRequirement({ dataTypes, phi: profile(p) });

const allClauses = (): Partial<Record<ClauseId, boolean>> =>
  Object.fromEntries(CLAUSES.map((c) => [c.id, true]));

const signed = (over: Partial<BaaRecord> = {}): BaaRecord => ({
  status: 'signed',
  requestedOn: '2025-01-01',
  signedOn: '2025-02-01',
  expiresOn: null,
  breachNoticeDays: 10,
  clauses: allClauses(),
  ...over,
});

describe('BAA required? (45 CFR 160.103, 164.502(e), 164.504(e))', () => {
  it.each([
    [['creates'], true],
    [['receives'], false],
    [['maintains'], true],
  ] as const)('each business associate verb on its own triggers a BAA: %s', (functions, store) => {
    const r = req({ functions: [...functions], persistentStorage: store });
    expect(r.required).toBe(true);
    expect(r.basis).toBe('business-associate');
    expect(r.citations).toContain('45 CFR 164.504(e)');
  });

  it('does not need a BAA when the vendor touches no PHI, even with PII or payment data', () => {
    const r = assessBaaRequirement({ dataTypes: ['pii', 'payment'], phi: null });
    expect(r.required).toBe(false);
    expect(r.basis).toBe('no-phi');
  });

  it('applies the conduit exception to transmission with only transient storage', () => {
    const r = req({ functions: ['transmits'], persistentStorage: false });
    expect(r.required).toBe(false);
    expect(r.basis).toBe('conduit');
    expect(r.notes.join(' ')).toMatch(/narrow/);
  });

  it('refuses the conduit exception once the vendor keeps PHI (a fax archive, say)', () => {
    const r = req({ functions: ['transmits'], persistentStorage: true });
    expect(r.required).toBe(true);
    expect(r.basis).toBe('stores-not-conduit');
  });

  it('refuses the conduit exception when the vendor also receives PHI to do its job (interpreters)', () => {
    const r = req({ functions: ['receives', 'transmits'], persistentStorage: false });
    expect(r.required).toBe(true);
    expect(r.basis).toBe('business-associate');
  });

  it('still requires a BAA for encrypted storage without the key, and says why', () => {
    const r = req({ functions: ['maintains'], persistentStorage: true, encryptedNoKey: true });
    expect(r.required).toBe(true);
    expect(r.notes.join(' ')).toMatch(/encrypted PHI without the key/);
  });

  it.each([
    ['treatment-provider', '45 CFR 164.502(e)(1)(ii)(A)'],
    ['workforce', '45 CFR 160.103 (business associate excludes workforce members)'],
    ['incidental', '45 CFR 164.502(a)(1)(iii)'],
    ['financial-1179', 'Social Security Act section 1179'],
  ] as const)('the %s exception removes the requirement and cites %s', (exception, cite) => {
    const r = req({ functions: ['receives', 'maintains'], persistentStorage: true, exception });
    expect(r.required).toBe(false);
    expect(r.basis).toBe(exception);
    expect(r.citations).toContain(cite);
  });

  it('treats PHI with undocumented functions as a business associate until confirmed', () => {
    const r = req({ functions: [] });
    expect(r.required).toBe(true);
    expect(r.basis).toBe('unspecified-phi');
    expect(assessBaaRequirement({ dataTypes: ['phi'], phi: null }).basis).toBe('unspecified-phi');
  });

  it('writes the verbs in regulation order in the explanation', () => {
    expect(listVerbs(['transmits', 'creates'])).toBe('creates and transmits');
    expect(listVerbs(['maintains', 'transmits', 'receives'])).toBe('receives, maintains and transmits');
    expect(req({ functions: ['receives', 'creates'] }).explanation).toContain('creates and receives PHI');
  });
});

describe('BAA status over time', () => {
  it('a signed BAA expires the day after its end date', () => {
    expect(effectiveBaaStatus(signed({ expiresOn: TODAY }), TODAY)).toBe('signed');
    expect(effectiveBaaStatus(signed({ expiresOn: '2026-06-14' }), TODAY)).toBe('expired');
  });
  it('an evergreen BAA never expires on its own', () => {
    expect(effectiveBaaStatus(signed({ expiresOn: null }), '2099-01-01')).toBe('signed');
  });
  it('requested and none are passed through', () => {
    expect(effectiveBaaStatus(signed({ status: 'requested', expiresOn: '2020-01-01' }), TODAY)).toBe(
      'requested',
    );
  });
});

describe('clause checklist (164.504(e)(2))', () => {
  it('lists every required element: (i), (ii)(A) to (J) and (iii)', () => {
    const cites = CLAUSES.filter((c) => c.regulatory).map((c) => c.cite);
    expect(cites).toHaveLength(12);
    for (const part of [
      '(e)(2)(i)',
      '(e)(2)(iii)',
      ...'ABCDEFGHIJ'.split('').map((l) => `(e)(2)(ii)(${l})`),
    ]) {
      expect(cites.some((c) => c.includes(`164.504${part}`))).toBe(true);
    }
  });

  it('ties breach reporting to 164.410 and subcontractor flow-down to 164.502(e)(1)(ii)', () => {
    expect(CLAUSES.find((c) => c.id === 'report-disclosures')?.cite).toContain('164.410');
    expect(CLAUSES.find((c) => c.id === 'subcontractors')?.cite).toContain('164.502(e)(1)(ii)');
  });

  it.each([
    [null, 'missing'],
    [0, 'missing'],
    [1, 'meets-standard'],
    [10, 'meets-standard'],
    [11, 'below-standard'],
    [60, 'below-standard'],
    [61, 'non-compliant'],
    [90, 'non-compliant'],
  ] as const)('breach notice window of %s days is %s', (days, state) => {
    expect(noticeWindowState(days)).toBe(state);
  });

  it('is compliant with every regulatory element and a window within 60 days', () => {
    const r = reviewClauses(signed({ breachNoticeDays: 30, clauses: { ...allClauses(), 'us-only': false } }));
    expect(r.compliant).toBe(true);
    expect(r.missingStandard.map((c) => c.id)).toEqual(['us-only']);
    expect(r.present).toBe(14);
  });

  it('flags an old template missing subcontractor flow-down', () => {
    const r = reviewClauses(signed({ clauses: { ...allClauses(), subcontractors: false } }));
    expect(r.compliant).toBe(false);
    expect(r.missingRegulatory.map((c) => c.id)).toEqual(['subcontractors']);
  });

  it('is not compliant when the breach window is longer than the 60-day outer limit', () => {
    expect(reviewClauses(signed({ breachNoticeDays: 90 })).compliant).toBe(false);
    expect(reviewClauses(signed({ breachNoticeDays: null })).compliant).toBe(false);
  });
});

describe('BAA position for a vendor', () => {
  it('is a gap when a required BAA is missing, requested or expired', () => {
    expect(assessBaa(phiVendor(), TODAY)).toMatchObject({ position: 'missing', gap: true });
    expect(assessBaa(phiVendor({ baa: signed({ status: 'requested' }) }), TODAY)).toMatchObject({
      position: 'requested',
      gap: true,
    });
    const lapsed = assessBaa(phiVendor({ baa: signed({ expiresOn: '2026-05-01' }) }), TODAY);
    expect(lapsed).toMatchObject({ position: 'expired', gap: true, status: 'expired', daysToExpiry: -45 });
  });

  it('is in place when signed with every clause, and clause gaps otherwise (not a missing-BAA gap)', () => {
    expect(assessBaa(phiVendor({ baa: signed() }), TODAY)).toMatchObject({
      position: 'in-place',
      gap: false,
    });
    const gaps = assessBaa(phiVendor({ baa: signed({ clauses: {} }) }), TODAY);
    expect(gaps).toMatchObject({ position: 'clause-gaps', gap: false });
  });

  it('is not required for a vendor without PHI, and not applicable once offboarded', () => {
    expect(assessBaa(makeVendor(), TODAY).position).toBe('not-required');
    expect(assessBaa(phiVendor({ status: 'offboarded' }), TODAY)).toMatchObject({
      position: 'not-applicable',
      gap: false,
    });
  });
});

describe('BAA paperwork actions', () => {
  const none: BaaRecord = {
    status: 'none',
    requestedOn: null,
    signedOn: null,
    expiresOn: null,
    breachNoticeDays: null,
    clauses: {},
  };

  it('requests a BAA once, and not over a signed one', () => {
    const r = requestBaa(none, TODAY);
    expect(r.ok && r.value).toMatchObject({ status: 'requested', requestedOn: TODAY });
    if (r.ok) expect(requestBaa(r.value, TODAY).ok).toBe(false);
    expect(requestBaa(signed(), TODAY).ok).toBe(false);
    expect(requestBaa(signed({ status: 'expired' }), TODAY).ok).toBe(true);
  });

  it('records a signed BAA with a term ending the day before the anniversary', () => {
    const r = recordSignedBaa(
      none,
      { signedOn: '2026-01-15', termYears: 3, breachNoticeDays: 10, clauses: allClauses() },
      TODAY,
    );
    expect(r.ok && r.value).toMatchObject({
      status: 'signed',
      signedOn: '2026-01-15',
      expiresOn: '2029-01-14',
    });
  });

  it('records an evergreen BAA with no end date', () => {
    const r = recordSignedBaa(
      none,
      { signedOn: TODAY, termYears: null, breachNoticeDays: 5, clauses: {} },
      TODAY,
    );
    expect(r.ok && r.value.expiresOn).toBeNull();
  });

  it('rejects future signing dates, bad terms and silly notice windows', () => {
    const base = { signedOn: TODAY, termYears: 1, breachNoticeDays: 10, clauses: {} };
    expect(recordSignedBaa(none, { ...base, signedOn: '2026-06-16' }, TODAY).ok).toBe(false);
    expect(recordSignedBaa(none, { ...base, termYears: 0 }, TODAY).ok).toBe(false);
    expect(recordSignedBaa(none, { ...base, termYears: 1.5 }, TODAY).ok).toBe(false);
    expect(recordSignedBaa(none, { ...base, breachNoticeDays: 0 }, TODAY).ok).toBe(false);
  });
});
