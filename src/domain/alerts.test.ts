import { describe, expect, it } from 'vitest';
import { bandFor, nextRenewal, noticeDeadline, sortAlerts, vendorAlerts, type Alert } from './alerts';
import { addDays } from './dates';
import { makeVendor, phiVendor, TODAY } from './testkit';
import type { Contract } from './types';

const contract = (c: Partial<Contract>): Contract => ({
  startedOn: '2024-01-01',
  renewsOn: null,
  autoRenew: false,
  noticeDays: 0,
  annualValueUsd: 0,
  ...c,
});

describe('renewal dates', () => {
  it('rolls an auto-renewing contract forward a year at a time once its term end has passed', () => {
    expect(nextRenewal(contract({ renewsOn: '2025-03-31', autoRenew: true }), TODAY)).toBe('2027-03-31');
    expect(nextRenewal(contract({ renewsOn: '2026-06-15', autoRenew: true }), TODAY)).toBe('2026-06-15');
    expect(nextRenewal(contract({ renewsOn: '2024-02-29', autoRenew: true }), TODAY)).toBe('2027-02-28');
  });
  it('leaves a fixed-term contract end where it is, even in the past', () => {
    expect(nextRenewal(contract({ renewsOn: '2025-03-31', autoRenew: false }), TODAY)).toBe('2025-03-31');
    expect(nextRenewal(contract({}), TODAY)).toBeNull();
  });
  it('puts the notice deadline notice-days before the next renewal', () => {
    expect(noticeDeadline(contract({ renewsOn: '2026-09-30', autoRenew: true, noticeDays: 90 }), TODAY)).toBe(
      '2026-07-02',
    );
    expect(
      noticeDeadline(contract({ renewsOn: '2026-09-30', autoRenew: false, noticeDays: 90 }), TODAY),
    ).toBeNull();
  });
});

describe('alert bands', () => {
  it.each([
    [-1, 'lapsed'],
    [0, '30'],
    [30, '30'],
    [31, '60'],
    [60, '60'],
    [61, '90'],
    [90, '90'],
    [91, null],
  ] as const)('%i days left is band %s', (days, band) => {
    expect(bandFor(days)).toBe(band);
  });
});

describe('vendor alerts', () => {
  it('warns 90 days ahead of a BAA expiry, and keeps warning after it lapses while PHI flows', () => {
    const v = phiVendor({
      baa: {
        status: 'signed',
        requestedOn: null,
        signedOn: '2023-01-01',
        expiresOn: addDays(TODAY, 45),
        breachNoticeDays: 10,
        clauses: {},
      },
    });
    expect(vendorAlerts(v, TODAY, { baaRequired: true })).toEqual([
      expect.objectContaining({ kind: 'baa-expiry', daysLeft: 45, band: '60' }),
    ]);
    const lapsed = { ...v, baa: { ...v.baa, expiresOn: addDays(TODAY, -3) } };
    expect(vendorAlerts(lapsed, TODAY, { baaRequired: true })[0]).toMatchObject({
      band: 'lapsed',
      daysLeft: -3,
    });
    expect(vendorAlerts(lapsed, TODAY, { baaRequired: true })[0]?.message).toMatch(/while PHI still flows/);
    expect(vendorAlerts(lapsed, TODAY, { baaRequired: false })).toEqual([]);
  });

  it('warns about the notice deadline of an auto-renewing contract, not the renewal itself', () => {
    const v = makeVendor({
      contract: contract({ renewsOn: addDays(TODAY, 80), autoRenew: true, noticeDays: 60 }),
    });
    const [a] = vendorAlerts(v, TODAY, { baaRequired: false });
    expect(a).toMatchObject({ kind: 'contract-notice', date: addDays(TODAY, 20), band: '30' });
    expect(a?.message).toMatch(/Give 60 days’ notice/);
  });

  it('stays quiet once the notice deadline has passed (the renewal is locked in)', () => {
    const v = makeVendor({
      contract: contract({ renewsOn: addDays(TODAY, 20), autoRenew: true, noticeDays: 60 }),
    });
    expect(vendorAlerts(v, TODAY, { baaRequired: false })).toEqual([]);
  });

  it('warns about a fixed-term contract ending, and one that already ended', () => {
    const ending = makeVendor({ contract: contract({ renewsOn: addDays(TODAY, 10) }) });
    expect(vendorAlerts(ending, TODAY, { baaRequired: false })[0]).toMatchObject({
      kind: 'contract-end',
      band: '30',
    });
    const ended = makeVendor({ contract: contract({ renewsOn: addDays(TODAY, -10) }) });
    expect(vendorAlerts(ended, TODAY, { baaRequired: false })[0]).toMatchObject({
      kind: 'contract-end',
      band: 'lapsed',
    });
  });

  it('warns before a SOC 2 report goes stale and when insurance expires', () => {
    const v = makeVendor({
      evidence: {
        soc2: { type: 'Type II', periodEnd: addDays(TODAY, -340), exceptions: 0 },
        pentest: null,
        insurance: { expiresOn: addDays(TODAY, -1), coverageUsd: 1e6 },
        certification: null,
      },
    });
    const kinds = vendorAlerts(v, TODAY, { baaRequired: false }).map((a) => [a.kind, a.daysLeft]);
    expect(kinds).toEqual([
      ['soc2-stale', 26],
      ['insurance-expiry', -1],
    ]);
  });

  it('raises nothing for an offboarded vendor, and no contract alerts while offboarding', () => {
    const base = { contract: contract({ renewsOn: addDays(TODAY, 10) }) };
    expect(
      vendorAlerts(makeVendor({ ...base, status: 'offboarded' }), TODAY, { baaRequired: false }),
    ).toEqual([]);
    expect(
      vendorAlerts(makeVendor({ ...base, status: 'offboarding' }), TODAY, { baaRequired: false }),
    ).toEqual([]);
  });

  it('sorts lapsed first, then by days left', () => {
    const a = (band: Alert['band'], daysLeft: number, vendorName: string): Alert => ({
      band,
      daysLeft,
      vendorName,
      vendorId: vendorName,
      kind: 'contract-end',
      date: TODAY,
      message: '',
    });
    const sorted = sortAlerts([a('60', 40, 'B'), a('lapsed', -5, 'Z'), a('30', 3, 'C'), a('30', 3, 'A')]);
    expect(sorted.map((x) => x.vendorName)).toEqual(['Z', 'A', 'C', 'B']);
  });
});
