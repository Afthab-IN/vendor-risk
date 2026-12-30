import { describe, expect, it } from 'vitest';
import { addDays, addMonths, daysBetween, isIsoDate } from './dates';
import { cadenceMonths, reviewSchedule } from './cadence';
import { makeVendor, TODAY } from './testkit';
import type { ReviewRecord } from './types';

const review = (date: string): ReviewRecord => ({
  date,
  reviewer: 'Lena Fischer',
  outcome: 'approved',
  note: '',
});

describe('calendar math', () => {
  it('clamps month arithmetic to the end of the target month', () => {
    expect(addMonths('2026-08-31', 6)).toBe('2027-02-28');
    expect(addMonths('2027-08-31', 6)).toBe('2028-02-29');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-03-15', -3)).toBe('2025-12-15');
    expect(addMonths('2026-12-30', 36)).toBe('2029-12-30');
  });
  it('counts days across month and year ends', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2027-01-02', '2026-12-30')).toBe(-3);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
  });
  it('rejects impossible dates', () => {
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-2-3')).toBe(false);
    expect(isIsoDate('2028-02-29')).toBe(true);
  });
});

describe('review cadence by tier', () => {
  it.each([
    [1, 6],
    [2, 12],
    [3, 24],
    [4, 36],
  ] as const)('Tier %i is reviewed every %i months', (tier, months) => {
    expect(cadenceMonths(tier, 'low')).toEqual({ months, reason: null });
  });

  it('shortens to 6 months when residual risk is High or Critical', () => {
    expect(cadenceMonths(3, 'high').months).toBe(6);
    expect(cadenceMonths(4, 'critical').months).toBe(6);
    expect(cadenceMonths(2, 'medium').months).toBe(12);
    expect(cadenceMonths(1, 'critical').reason).toBeNull();
    expect(cadenceMonths(2, 'high').reason).toMatch(/every 6 months instead of 12/);
  });
});

describe('next review and overdue math', () => {
  it('schedules from the latest review, whatever order reviews are stored in', () => {
    const v = makeVendor({ reviews: [review('2025-01-10'), review('2026-03-01'), review('2025-09-01')] });
    const s = reviewSchedule(v, 2, 'low', TODAY);
    expect(s.lastReviewedOn).toBe('2026-03-01');
    expect(s.nextDueOn).toBe('2027-03-01');
    expect(s.state).toBe('scheduled');
  });

  it('is overdue the day after the due date, due soon within 30 days, scheduled beyond', () => {
    // The only review was 12 months before (TODAY + offset), so the next one is due at TODAY + offset.
    const dueIn = (offset: number) =>
      reviewSchedule(
        makeVendor({ reviews: [review(addMonths(addDays(TODAY, offset), -12))] }),
        2,
        'low',
        TODAY,
      );
    expect(dueIn(-1)).toMatchObject({ state: 'overdue', daysUntilDue: -1 });
    expect(dueIn(0)).toMatchObject({ state: 'due-soon', daysUntilDue: 0 });
    expect(dueIn(30)).toMatchObject({ state: 'due-soon', daysUntilDue: 30 });
    expect(dueIn(31)).toMatchObject({ state: 'scheduled', daysUntilDue: 31 });
  });

  it('is due from the contract start when the vendor has never been reviewed', () => {
    const v = makeVendor({ contract: { ...makeVendor().contract, startedOn: '2026-05-16' } });
    expect(reviewSchedule(v, 1, 'low', TODAY)).toMatchObject({
      lastReviewedOn: null,
      nextDueOn: '2026-05-16',
      daysUntilDue: -30,
      state: 'overdue',
    });
  });

  it('brings a review forward when residual risk rises', () => {
    const v = makeVendor({ reviews: [review('2025-11-01')] });
    expect(reviewSchedule(v, 3, 'medium', TODAY).nextDueOn).toBe('2027-11-01');
    expect(reviewSchedule(v, 3, 'high', TODAY)).toMatchObject({ nextDueOn: '2026-05-01', state: 'overdue' });
  });

  it('stops scheduling once offboarding starts', () => {
    const v = makeVendor({ status: 'offboarding', reviews: [review('2020-01-01')] });
    expect(reviewSchedule(v, 1, 'high', TODAY)).toMatchObject({ state: 'not-applicable', nextDueOn: null });
  });
});
