/**
 * Renewal alerts: dates that need action within the next 90 days.
 *
 * - BAA expiry (and BAAs that have already lapsed while PHI still flows).
 * - Contract notice deadlines for auto-renewing contracts: renewsOn minus noticeDays. Miss it and the
 *   contract renews for another year.
 * - Fixed-term contract ends, for contracts that do not auto-renew.
 * - SOC 2 reports and insurance certificates about to go stale.
 */
import { addDays, addYears, daysBetween, formatDate } from './dates';
import { FRESH_DAYS } from './questionnaire';
import type { Contract, Vendor } from './types';

export const ALERT_HORIZON_DAYS = 90;

export type AlertKind = 'baa-expiry' | 'contract-notice' | 'contract-end' | 'soc2-stale' | 'insurance-expiry';
export type AlertBand = 'lapsed' | '30' | '60' | '90';

export interface Alert {
  vendorId: string;
  vendorName: string;
  kind: AlertKind;
  date: string;
  daysLeft: number;
  band: AlertBand;
  message: string;
}

export function bandFor(daysLeft: number): AlertBand | null {
  if (daysLeft < 0) return 'lapsed';
  if (daysLeft <= 30) return '30';
  if (daysLeft <= 60) return '60';
  if (daysLeft <= ALERT_HORIZON_DAYS) return '90';
  return null;
}

/**
 * The next renewal date on or after today. An auto-renewing contract whose recorded term end has passed
 * has rolled over by whole years.
 */
export function nextRenewal(c: Contract, today: string): string | null {
  if (!c.renewsOn) return null;
  if (!c.autoRenew || c.renewsOn >= today) return c.renewsOn;
  let d = c.renewsOn;
  let years = 0;
  while (d < today && years < 100) {
    years++;
    d = addYears(c.renewsOn, years);
  }
  return d;
}

/** Last day to give notice so an auto-renewing contract does not roll over. */
export function noticeDeadline(c: Contract, today: string): string | null {
  const renewal = nextRenewal(c, today);
  if (!renewal || !c.autoRenew) return null;
  return addDays(renewal, -c.noticeDays);
}

export function vendorAlerts(v: Vendor, today: string, opts: { baaRequired: boolean }): Alert[] {
  if (v.status === 'offboarded') return [];
  const out: Alert[] = [];
  const push = (kind: AlertKind, date: string, message: string, allowLapsed: boolean) => {
    const daysLeft = daysBetween(today, date);
    const band = bandFor(daysLeft);
    if (!band || (band === 'lapsed' && !allowLapsed)) return;
    out.push({ vendorId: v.id, vendorName: v.name, kind, date, daysLeft, band, message });
  };

  if (v.baa.status === 'signed' && v.baa.expiresOn) {
    push(
      'baa-expiry',
      v.baa.expiresOn,
      v.baa.expiresOn < today
        ? `BAA expired on ${formatDate(v.baa.expiresOn)}${opts.baaRequired ? ' while PHI still flows' : ''}.`
        : `BAA expires on ${formatDate(v.baa.expiresOn)}. Send the renewal for signature.`,
      opts.baaRequired,
    );
  }

  const c = v.contract;
  if (v.status !== 'offboarding') {
    const renewal = nextRenewal(c, today);
    if (renewal && c.autoRenew) {
      const deadline = addDays(renewal, -c.noticeDays);
      if (deadline >= today) {
        push(
          'contract-notice',
          deadline,
          `Give ${c.noticeDays} days’ notice by ${formatDate(deadline)} or the contract renews on ${formatDate(renewal)}.`,
          false,
        );
      }
    } else if (renewal) {
      push(
        'contract-end',
        renewal,
        renewal < today
          ? `Contract ended on ${formatDate(renewal)} and has not been renewed.`
          : `Contract ends on ${formatDate(renewal)}. Renew or plan the exit.`,
        true,
      );
    }
  }

  const soc2 = v.evidence.soc2;
  if (soc2) {
    const staleOn = addDays(soc2.periodEnd, FRESH_DAYS + 1);
    push(
      'soc2-stale',
      staleOn,
      `SOC 2 report goes stale on ${formatDate(staleOn)}. Ask for the next report.`,
      false,
    );
  }
  const ins = v.evidence.insurance;
  if (ins) {
    push(
      'insurance-expiry',
      ins.expiresOn,
      ins.expiresOn < today
        ? `Insurance certificate expired on ${formatDate(ins.expiresOn)}.`
        : `Insurance certificate expires on ${formatDate(ins.expiresOn)}.`,
      true,
    );
  }
  return out;
}

const BAND_ORDER: Record<AlertBand, number> = { lapsed: 0, '30': 1, '60': 2, '90': 3 };

export function sortAlerts(alerts: readonly Alert[]): Alert[] {
  return [...alerts].sort(
    (a, b) =>
      BAND_ORDER[a.band] - BAND_ORDER[b.band] ||
      a.daysLeft - b.daysLeft ||
      a.vendorName.localeCompare(b.vendorName),
  );
}
