import { describe, expect, it } from 'vitest';
import { dataScore, inherentRisk, tierForScore } from './tiering';
import { makeVendor, phiVendor } from './testkit';
import type { PhiProfile } from './types';

const phi = (p: Partial<PhiProfile> = {}): PhiProfile => ({
  functions: ['receives'],
  persistentStorage: false,
  encryptedNoKey: false,
  exception: null,
  volume: 'low',
  sources: ['ehr'],
  ...p,
});

describe('inherent risk score', () => {
  it('adds data, access and criticality', () => {
    const r = inherentRisk(makeVendor({ dataTypes: ['pii'], access: 'api', criticality: 'high' }));
    expect(r).toMatchObject({ data: 22, access: 20, criticality: 14, score: 56, tier: 2 });
  });

  it('scores a vendor with no data, no connection and low criticality as zero', () => {
    expect(inherentRisk(makeVendor())).toMatchObject({ score: 0, tier: 4 });
  });

  it('reaches 100 for bulk PHI with privileged access on a critical service', () => {
    const v = phiVendor({
      dataTypes: ['phi', 'pii', 'payment'],
      access: 'privileged',
      criticality: 'critical',
    });
    v.phi = phi({ functions: ['maintains'], persistentStorage: true, volume: 'bulk' });
    expect(inherentRisk(v)).toMatchObject({ data: 50, score: 100, tier: 1 });
  });

  it('takes the most sensitive data type, plus 5 for mixing regulated types, capped at 50', () => {
    expect(dataScore({ dataTypes: ['confidential', 'pii'], phi: null })).toBe(22);
    expect(dataScore({ dataTypes: ['pii', 'payment'], phi: null })).toBe(33);
    expect(dataScore({ dataTypes: ['phi'], phi: phi({ volume: 'bulk' }) })).toBe(45);
    expect(
      dataScore({ dataTypes: ['phi', 'pii', 'payment', 'confidential'], phi: phi({ volume: 'bulk' }) }),
    ).toBe(50);
  });

  it('counts bulk volume only for PHI', () => {
    expect(dataScore({ dataTypes: ['pii'], phi: phi({ volume: 'bulk' }) })).toBe(22);
  });

  it('weighs incidental PHI exposure like confidential data, not like PHI', () => {
    expect(dataScore({ dataTypes: ['phi'], phi: phi({ exception: 'incidental', functions: [] }) })).toBe(10);
    // Other exceptions still mean real PHI flows, so the data weight stays.
    expect(dataScore({ dataTypes: ['phi'], phi: phi({ exception: 'treatment-provider' }) })).toBe(40);
  });
});

describe('tier bands', () => {
  it.each([
    [100, 1],
    [70, 1],
    [69, 2],
    [45, 2],
    [44, 3],
    [25, 3],
    [24, 4],
    [0, 4],
  ] as const)('score %i is tier %i', (score, tier) => {
    expect(tierForScore(score)).toBe(tier);
  });
});

describe('tier floors', () => {
  it('lifts a vendor that stores PHI to at least Tier 2', () => {
    // 40 data + 0 access + 0 criticality = 40, which alone is Tier 3.
    const v = makeVendor({
      dataTypes: ['phi'],
      phi: phi({ functions: ['receives', 'maintains'], persistentStorage: true }),
    });
    const r = inherentRisk(v);
    expect(r.score).toBe(40);
    expect(r.tier).toBe(2);
    expect(r.floors[0]).toMatch(/Stores PHI/);
  });

  it('does not lift a conduit that only passes PHI through', () => {
    const v = makeVendor({
      dataTypes: ['phi'],
      phi: phi({ functions: ['transmits'], persistentStorage: false }),
    });
    expect(inherentRisk(v)).toMatchObject({ score: 40, tier: 3, floors: [] });
  });

  it('does not lift a vendor covered by an exception', () => {
    const v = makeVendor({
      dataTypes: ['phi'],
      phi: phi({ functions: ['maintains'], persistentStorage: true, exception: 'treatment-provider' }),
    });
    expect(inherentRisk(v).tier).toBe(3);
  });

  it('lifts privileged access to at least Tier 2', () => {
    const r = inherentRisk(makeVendor({ access: 'privileged' }));
    expect(r).toMatchObject({ score: 30, tier: 2 });
    expect(r.floors[0]).toMatch(/privileged/);
  });

  it('never lowers a tier', () => {
    const v = phiVendor({ access: 'privileged', criticality: 'critical' });
    expect(inherentRisk(v)).toMatchObject({ tier: 1, floors: [] });
  });
});
