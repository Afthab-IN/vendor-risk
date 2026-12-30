/**
 * Review cadence: how often each vendor is reassessed, and whether that review is late.
 *
 * Tier 1 every 6 months, Tier 2 every 12, Tier 3 every 24, Tier 4 every 36. A vendor whose residual
 * risk is High or Critical is reviewed at least every 6 months whatever its tier. A vendor never reviewed
 * is due from the day its contract started.
 */
import { addMonths, daysBetween, maxDate } from './dates';
import type { ResidualLevel } from './residual';
import type { Tier } from './tiering';
import type { Vendor } from './types';

export const TIER_CADENCE_MONTHS: Record<Tier, number> = { 1: 6, 2: 12, 3: 24, 4: 36 };
export const ELEVATED_CADENCE_MONTHS = 6;
export const DUE_SOON_DAYS = 30;

export type ReviewState = 'overdue' | 'due-soon' | 'scheduled' | 'not-applicable';

export interface ReviewSchedule {
  months: number;
  lastReviewedOn: string | null;
  nextDueOn: string | null;
  /** Days until due; negative when overdue. */
  daysUntilDue: number | null;
  state: ReviewState;
  /** Why the cadence is shorter than the tier default. */
  reason: string | null;
}

export function cadenceMonths(
  tier: Tier,
  residual: ResidualLevel,
): { months: number; reason: string | null } {
  const byTier = TIER_CADENCE_MONTHS[tier];
  if ((residual === 'high' || residual === 'critical') && ELEVATED_CADENCE_MONTHS < byTier) {
    return {
      months: ELEVATED_CADENCE_MONTHS,
      reason: `Residual risk is ${residual}, so the review comes round every ${ELEVATED_CADENCE_MONTHS} months instead of ${byTier}.`,
    };
  }
  return { months: byTier, reason: null };
}

export function lastReviewDate(v: Pick<Vendor, 'reviews'>): string | null {
  return maxDate(v.reviews.map((r) => r.date));
}

export function reviewSchedule(
  v: Pick<Vendor, 'reviews' | 'status' | 'contract'>,
  tier: Tier,
  residual: ResidualLevel,
  today: string,
): ReviewSchedule {
  const { months, reason } = cadenceMonths(tier, residual);
  const lastReviewedOn = lastReviewDate(v);
  if (v.status === 'offboarded' || v.status === 'offboarding') {
    return { months, lastReviewedOn, nextDueOn: null, daysUntilDue: null, state: 'not-applicable', reason };
  }
  const nextDueOn = lastReviewedOn ? addMonths(lastReviewedOn, months) : v.contract.startedOn;
  const daysUntilDue = daysBetween(today, nextDueOn);
  const state: ReviewState =
    daysUntilDue < 0 ? 'overdue' : daysUntilDue <= DUE_SOON_DAYS ? 'due-soon' : 'scheduled';
  return { months, lastReviewedOn, nextDueOn, daysUntilDue, state, reason };
}
