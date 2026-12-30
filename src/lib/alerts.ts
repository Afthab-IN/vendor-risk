import type { Alert } from '../domain/alerts';
import { relDays } from './format';

export const ALERT_KIND: Record<Alert['kind'], string> = {
  'baa-expiry': 'BAA',
  'contract-notice': 'Notice deadline',
  'contract-end': 'Contract end',
  'soc2-stale': 'SOC 2 report',
  'insurance-expiry': 'Insurance',
};

/** `Notice deadline, in 15 days`. */
export function alertWhen(a: Alert): string {
  if (a.band === 'lapsed') return `${ALERT_KIND[a.kind]}, lapsed ${-a.daysLeft} days ago`;
  return `${ALERT_KIND[a.kind]}, ${relDays(a.daysLeft)}`;
}
