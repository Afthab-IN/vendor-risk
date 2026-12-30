/** Exports: the vendor register as CSV and a single vendor file as JSON. */
import type { Assessment } from './assess';
import { toCsv } from './csv';
import { RATING_LABEL } from './questionnaire';
import { RESIDUAL_LABEL } from './residual';
import type { AccessLevel, BaaStatus, DataType } from './types';

export const DATA_LABEL: Record<DataType, string> = {
  phi: 'PHI',
  pii: 'PII',
  payment: 'Payment',
  confidential: 'Confidential',
};
export const ACCESS_LABEL: Record<AccessLevel, string> = {
  none: 'No connection',
  portal: 'Vendor portal',
  'file-transfer': 'File transfer',
  api: 'API integration',
  network: 'Network access',
  privileged: 'Privileged admin',
};
export const BAA_STATUS_LABEL: Record<BaaStatus, string> = {
  none: 'None',
  requested: 'Requested',
  signed: 'Signed',
  expired: 'Expired',
};

export const REGISTER_HEADER = [
  'Vendor ID',
  'Vendor',
  'Service',
  'Category',
  'Status',
  'Owner',
  'Data types',
  'Access',
  'Criticality',
  'Inherent score',
  'Tier',
  'Questionnaire score',
  'Control rating',
  'Residual score',
  'Residual level',
  'BAA required',
  'BAA basis',
  'BAA status',
  'BAA expires',
  'Last review',
  'Next review due',
  'Review state',
  'Renews on',
  'Notice by',
  'Annual value (USD)',
] as const;

export function registerRows(list: readonly Assessment[]): (string | number)[][] {
  return list.map((a) => {
    const v = a.vendor;
    return [
      v.id,
      v.name,
      v.service,
      v.category,
      v.status,
      v.owner,
      v.dataTypes.length ? v.dataTypes.map((d) => DATA_LABEL[d]).join('; ') : 'None',
      ACCESS_LABEL[v.access],
      v.criticality,
      a.inherent.score,
      a.inherent.tier,
      a.controls.rating === 'not-assessed' ? '' : a.controls.score,
      RATING_LABEL[a.controls.rating],
      a.residual.score,
      RESIDUAL_LABEL[a.residual.level],
      a.baa.requirement.required ? 'Yes' : 'No',
      a.baa.requirement.basis,
      BAA_STATUS_LABEL[a.baa.status],
      v.baa.expiresOn ?? (v.baa.status === 'signed' ? 'Evergreen' : ''),
      a.review.lastReviewedOn ?? '',
      a.review.nextDueOn ?? '',
      a.review.state,
      a.renewsOn ?? '',
      a.noticeBy ?? '',
      v.contract.annualValueUsd,
    ];
  });
}

export function registerCsv(list: readonly Assessment[]): string {
  return toCsv([[...REGISTER_HEADER], ...registerRows(list)]);
}

/** A vendor's full file: the record plus every computed result, for audit evidence. */
export function vendorFile(a: Assessment, today: string): string {
  return JSON.stringify(
    {
      exportedOn: today,
      vendor: a.vendor,
      assessment: {
        inherent: a.inherent,
        controls: {
          score: a.controls.score,
          rating: a.controls.rating,
          answered: a.controls.answered,
          mustHaveFailures: a.controls.mustHaveFailures.map((q) => q.id),
          evidenceGaps: a.controls.evidenceGaps.map((r) => ({ question: r.question.id, ...r.evidence })),
        },
        residual: a.residual,
        baa: {
          required: a.baa.requirement.required,
          basis: a.baa.requirement.basis,
          citations: a.baa.requirement.citations,
          status: a.baa.status,
          position: a.baa.position,
          missingClauses: a.baa.clauses.missingRegulatory.map((c) => c.cite),
        },
        review: a.review,
        alerts: a.alerts,
      },
    },
    null,
    2,
  );
}
