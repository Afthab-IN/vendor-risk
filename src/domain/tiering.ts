/**
 * Inherent risk: how much harm the relationship could do before any of the vendor's controls are
 * counted. Three factors add up to a 0 to 100 score:
 *   data sensitivity (0 to 50) + access into Cedarline (0 to 30) + business criticality (0 to 20).
 */
import type { AccessLevel, Criticality, DataType, Vendor } from './types';

export type Tier = 1 | 2 | 3 | 4;

export const DATA_WEIGHT: Record<DataType, number> = { phi: 40, payment: 28, pii: 22, confidential: 10 };
export const ACCESS_WEIGHT: Record<AccessLevel, number> = {
  none: 0,
  portal: 10,
  'file-transfer': 12,
  api: 20,
  network: 26,
  privileged: 30,
};
export const CRITICALITY_WEIGHT: Record<Criticality, number> = {
  low: 0,
  moderate: 7,
  high: 14,
  critical: 20,
};

/** Lower bound of each tier's score band. */
export const TIER_FLOOR: Record<Tier, number> = { 1: 70, 2: 45, 3: 25, 4: 0 };

export const TIER_LABEL: Record<Tier, string> = {
  1: 'Tier 1 · Critical',
  2: 'Tier 2 · High',
  3: 'Tier 3 · Moderate',
  4: 'Tier 4 · Low',
};
export const TIER_NAME: Record<Tier, string> = { 1: 'Critical', 2: 'High', 3: 'Moderate', 4: 'Low' };

export interface InherentRisk {
  score: number;
  tier: Tier;
  data: number;
  access: number;
  criticality: number;
  /** Reasons the tier was raised above what the score alone gives. */
  floors: string[];
}

const REGULATED: DataType[] = ['phi', 'pii', 'payment'];

export function dataScore(v: Pick<Vendor, 'dataTypes' | 'phi'>): number {
  // Incidental exposure (cleaners passing a desk) is not PHI handling; weigh it like confidential data.
  const types = v.dataTypes.map((t): DataType =>
    t === 'phi' && v.phi?.exception === 'incidental' ? 'confidential' : t,
  );
  if (types.length === 0) return 0;
  let score = Math.max(...types.map((t) => DATA_WEIGHT[t]));
  const regulated = new Set(types.filter((t) => REGULATED.includes(t)));
  if (regulated.size > 1) score += 5;
  if (types.includes('phi') && v.phi?.volume === 'bulk') score += 5;
  return Math.min(score, 50);
}

export function tierForScore(score: number): Tier {
  if (score >= TIER_FLOOR[1]) return 1;
  if (score >= TIER_FLOOR[2]) return 2;
  if (score >= TIER_FLOOR[3]) return 3;
  return 4;
}

export function inherentRisk(v: Pick<Vendor, 'dataTypes' | 'phi' | 'access' | 'criticality'>): InherentRisk {
  const data = dataScore(v);
  const access = ACCESS_WEIGHT[v.access];
  const criticality = CRITICALITY_WEIGHT[v.criticality];
  const score = data + access + criticality;
  let tier = tierForScore(score);
  const floors: string[] = [];
  // A vendor that stores PHI is never below Tier 2, whatever its access or criticality.
  const storesPhi =
    v.dataTypes.includes('phi') &&
    !v.phi?.exception &&
    (v.phi?.persistentStorage || v.phi?.functions.includes('maintains'));
  if (storesPhi && tier > 2) {
    tier = 2;
    floors.push('Stores PHI, so the tier is at least Tier 2.');
  }
  // Privileged access into Cedarline systems is never below Tier 2 either.
  if (v.access === 'privileged' && tier > 2) {
    tier = 2;
    floors.push('Has privileged access to Cedarline systems, so the tier is at least Tier 2.');
  }
  return { score, tier, data, access, criticality, floors };
}
