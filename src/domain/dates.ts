/** Calendar helpers on YYYY-MM-DD strings, all in UTC so results never depend on the viewer's time zone. */

const DAY = 86_400_000;

export const toDate = (d: string) => new Date(`${d}T00:00:00.000Z`);
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);

export const isIsoDate = (d: unknown): d is string =>
  typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && isoDate(toDate(d)) === d;

export function addDays(date: string, n: number): string {
  return isoDate(new Date(toDate(date).getTime() + n * DAY));
}

/**
 * Adds calendar months, clamping to the last day of the target month, so 31 August + 6 months is
 * 28 (or 29) February rather than spilling into March.
 */
export function addMonths(date: string, n: number): string {
  const d = toDate(date);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + n;
  const day = d.getUTCDate();
  const lastOfTarget = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return isoDate(new Date(Date.UTC(y, m, Math.min(day, lastOfTarget))));
}

export const addYears = (date: string, n: number) => addMonths(date, n * 12);

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toDate(to).getTime() - toDate(from).getTime()) / DAY);
}

export const maxDate = (dates: readonly (string | null | undefined)[]): string | null =>
  dates.reduce<string | null>((best, d) => (d && (!best || d > best) ? d : best), null);

/** Local calendar date of the viewer. */
export function localIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2026-03-04` as `4 Mar 2026`. */
export function formatDate(date: string | null | undefined): string {
  if (!date) return '';
  const d = toDate(date);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
