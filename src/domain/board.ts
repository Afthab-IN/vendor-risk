import type { Portfolio } from './assess';

/** Decisions and actions for the board, worked out from the data. */
export function boardActions(p: Portfolio): string[] {
  const out: string[] = [];
  for (const a of p.baaGaps) {
    const what =
      a.baa.position === 'expired'
        ? 're-sign the lapsed BAA'
        : a.baa.position === 'requested'
          ? 'get the requested BAA countersigned'
          : 'sign a BAA';
    out.push(`${a.vendor.name}: ${what} within 30 days, or stop sending it PHI. Owner: ${a.vendor.owner}.`);
  }
  for (const a of p.clauseGaps) {
    const missing = a.baa.clauses.missingRegulatory.length;
    out.push(
      `${a.vendor.name}: re-paper the BAA on the current template (${missing ? `${missing} required element${missing === 1 ? '' : 's'} missing` : 'breach notice window too long'}).`,
    );
  }
  const t1 = p.overdue.filter((a) => a.inherent.tier === 1);
  if (t1.length) out.push(`Complete the overdue Tier 1 reviews: ${t1.map((a) => a.vendor.name).join(', ')}.`);
  const others = p.overdue.length - t1.length;
  if (others > 0) out.push(`Clear ${others} other overdue review${others === 1 ? '' : 's'} this quarter.`);
  const notices = p.alerts.filter((a) => a.kind === 'contract-notice' && a.band === '30');
  if (notices.length)
    out.push(
      `Decide on renewal before the notice deadline for ${notices.map((a) => a.vendorName).join(', ')}.`,
    );
  return out;
}
