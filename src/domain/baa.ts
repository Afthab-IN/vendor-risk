/**
 * Business associate agreement rules.
 *
 * A BAA is required when a vendor creates, receives, maintains or transmits protected health information
 * on Cedarline's behalf (45 CFR 160.103 definition of business associate; 164.502(e) and 164.504(e)).
 * The conduit exception covers services that only transmit PHI and keep it no longer than the
 * transmission needs (internet carriers, couriers). Storing PHI, even encrypted without the key, is not
 * a conduit (HHS guidance on HIPAA and cloud computing).
 */
import { addDays, addYears, daysBetween } from './dates';
import type { BaaRecord, BaaStatus, ClauseId, PhiException, PhiFunction, Vendor } from './types';

export type BaaBasis =
  'no-phi' | 'business-associate' | 'stores-not-conduit' | 'unspecified-phi' | 'conduit' | PhiException;

export interface BaaRequirement {
  required: boolean;
  basis: BaaBasis;
  /** One-paragraph plain-English reason, shown on the vendor page. */
  explanation: string;
  citations: string[];
  notes: string[];
}

const VERB: Record<PhiFunction, string> = {
  creates: 'creates',
  receives: 'receives',
  maintains: 'maintains',
  transmits: 'transmits',
};
const ORDER: PhiFunction[] = ['creates', 'receives', 'maintains', 'transmits'];

export function listVerbs(fns: readonly PhiFunction[]): string {
  const verbs = ORDER.filter((f) => fns.includes(f)).map((f) => VERB[f]);
  if (verbs.length <= 1) return verbs.join('');
  return `${verbs.slice(0, -1).join(', ')} and ${verbs[verbs.length - 1]}`;
}

const EXCEPTIONS: Record<PhiException, { explanation: string; citations: string[] }> = {
  workforce: {
    explanation:
      'Staff from this vendor work under Cedarline’s direct control, so they are workforce members, not a business associate. Train and manage them like employees.',
    citations: ['45 CFR 160.103 (business associate excludes workforce members)'],
  },
  'treatment-provider': {
    explanation:
      'This vendor is a health care provider receiving PHI for the treatment of Cedarline’s patients. Disclosures to a provider for treatment do not need a BAA.',
    citations: ['45 CFR 164.502(e)(1)(ii)(A)', '45 CFR 164.506(c)'],
  },
  incidental: {
    explanation:
      'The service does not involve PHI. Any exposure is incidental (for example cleaning staff passing a desk), which does not make the vendor a business associate.',
    citations: ['45 CFR 164.502(a)(1)(iii)', 'HHS FAQ: janitorial services are not business associates'],
  },
  'financial-1179': {
    explanation:
      'A financial institution only processing payment transactions is exempt under section 1179 of the Social Security Act and is not a business associate for that activity.',
    citations: ['Social Security Act section 1179', 'HHS FAQ on banks and payment processing'],
  },
};

/** Decides whether Cedarline needs a BAA with this vendor, and why. */
export function assessBaaRequirement(v: Pick<Vendor, 'dataTypes' | 'phi'>): BaaRequirement {
  const notes: string[] = [];
  if (!v.dataTypes.includes('phi')) {
    return {
      required: false,
      basis: 'no-phi',
      explanation:
        'The vendor does not create, receive, maintain or transmit PHI for Cedarline, so no BAA is needed. Re-check if the scope changes.',
      citations: ['45 CFR 160.103 (definition of business associate)'],
      notes,
    };
  }
  const phi = v.phi;
  if (phi?.exception) {
    const ex = EXCEPTIONS[phi.exception];
    return {
      required: false,
      basis: phi.exception,
      explanation: ex.explanation,
      citations: ex.citations,
      notes,
    };
  }
  const fns = phi?.functions ?? [];
  const baseCites = ['45 CFR 160.103', '45 CFR 164.502(e)(1)', '45 CFR 164.504(e)', '45 CFR 164.308(b)(1)'];
  if (fns.length === 0) {
    return {
      required: true,
      basis: 'unspecified-phi',
      explanation:
        'The vendor touches PHI but what it does with it is not documented yet. Treat it as a business associate until the scope is confirmed.',
      citations: baseCites,
      notes,
    };
  }
  const transmitOnly = fns.length === 1 && fns[0] === 'transmits';
  if (transmitOnly && !phi?.persistentStorage) {
    return {
      required: false,
      basis: 'conduit',
      explanation:
        'The vendor only moves PHI from place to place and keeps it no longer than the transmission needs, like a carrier or courier. That fits the conduit exception, so no BAA is needed.',
      citations: [
        '45 CFR 160.103',
        'HHS FAQ on the conduit exception; Omnibus Rule preamble, 78 FR 5566 (2013)',
      ],
      notes: [
        'The exception is narrow. If the vendor starts storing PHI (mailboxes, retention, logs with content), it becomes a business associate.',
      ],
    };
  }
  if (phi?.encryptedNoKey) {
    notes.push(
      'Holding only encrypted PHI without the key does not remove the need for a BAA (HHS guidance on HIPAA and cloud computing).',
    );
  }
  if (transmitOnly) {
    return {
      required: true,
      basis: 'stores-not-conduit',
      explanation:
        'The vendor transmits PHI but also keeps it beyond what the transmission needs, so the conduit exception does not apply. A BAA is required.',
      citations: [...baseCites, 'HHS FAQ: conduit exception'],
      notes,
    };
  }
  return {
    required: true,
    basis: 'business-associate',
    explanation: `The vendor ${listVerbs(fns)} PHI on Cedarline’s behalf, which makes it a business associate. A signed BAA must be in place before PHI is shared.`,
    citations: baseCites,
    notes,
  };
}

/** What the paperwork says after dates are applied: a signed BAA past its end date is expired. */
export function effectiveBaaStatus(baa: BaaRecord, today: string): BaaStatus {
  if (baa.status === 'signed' && baa.expiresOn && baa.expiresOn < today) return 'expired';
  return baa.status;
}

export interface Clause {
  id: ClauseId;
  label: string;
  cite: string;
  /** Required by the Privacy or Security Rule, as opposed to a Cedarline contracting standard. */
  regulatory: boolean;
}

/** The required BAA elements of 164.504(e)(2) (with 164.314(a)), then Cedarline's own standards. */
export const CLAUSES: readonly Clause[] = [
  {
    id: 'permitted-uses',
    label: 'Sets the permitted and required uses and disclosures of PHI, no wider than Cedarline’s own',
    cite: '164.504(e)(2)(i)',
    regulatory: true,
  },
  {
    id: 'no-further-disclosure',
    label: 'No use or further disclosure beyond the contract or the law',
    cite: '164.504(e)(2)(ii)(A)',
    regulatory: true,
  },
  {
    id: 'safeguards',
    label: 'Appropriate safeguards, and Security Rule compliance for electronic PHI',
    cite: '164.504(e)(2)(ii)(B); 164.314(a)(2)(i)(A)',
    regulatory: true,
  },
  {
    id: 'report-disclosures',
    label: 'Reports any use or disclosure not allowed, security incidents and breaches of unsecured PHI',
    cite: '164.504(e)(2)(ii)(C); 164.314(a)(2)(i)(C); 164.410',
    regulatory: true,
  },
  {
    id: 'subcontractors',
    label: 'Subcontractors that handle PHI agree to the same restrictions (flow-down BAAs)',
    cite: '164.504(e)(2)(ii)(D); 164.502(e)(1)(ii); 164.314(a)(2)(i)(B)',
    regulatory: true,
  },
  {
    id: 'access',
    label: 'Makes PHI available so patients can access their records',
    cite: '164.504(e)(2)(ii)(E); 164.524',
    regulatory: true,
  },
  {
    id: 'amendment',
    label: 'Makes PHI available for amendment and applies amendments',
    cite: '164.504(e)(2)(ii)(F); 164.526',
    regulatory: true,
  },
  {
    id: 'accounting',
    label: 'Keeps the information needed for an accounting of disclosures',
    cite: '164.504(e)(2)(ii)(G); 164.528',
    regulatory: true,
  },
  {
    id: 'cover-obligations',
    label: 'Follows the Privacy Rule when carrying out Cedarline’s own obligations',
    cite: '164.504(e)(2)(ii)(H)',
    regulatory: true,
  },
  {
    id: 'hhs-books',
    label: 'Opens internal practices, books and records to HHS',
    cite: '164.504(e)(2)(ii)(I)',
    regulatory: true,
  },
  {
    id: 'return-destroy',
    label: 'Returns or destroys all PHI at termination, or extends protections where that is infeasible',
    cite: '164.504(e)(2)(ii)(J)',
    regulatory: true,
  },
  {
    id: 'termination',
    label: 'Lets Cedarline terminate if the vendor breaks a material term',
    cite: '164.504(e)(2)(iii)',
    regulatory: true,
  },
  {
    id: 'right-to-audit',
    label: 'Right to audit or to send follow-up assessments',
    cite: 'Cedarline standard',
    regulatory: false,
  },
  {
    id: 'us-only',
    label: 'PHI stored and processed only in the United States',
    cite: 'Cedarline standard',
    regulatory: false,
  },
  {
    id: 'cyber-insurance',
    label: 'Keeps cyber liability insurance at Cedarline’s minimum for the tier',
    cite: 'Cedarline standard',
    regulatory: false,
  },
];

/** 164.410(b): a business associate must report a breach within 60 calendar days of discovery at the latest. */
export const REGULATORY_NOTICE_DAYS = 60;
/** Cedarline asks for 10 calendar days so its own 60-day clock to notify patients is not eaten up. */
export const POLICY_NOTICE_DAYS = 10;

export type NoticeWindowState = 'missing' | 'non-compliant' | 'below-standard' | 'meets-standard';

export function noticeWindowState(days: number | null): NoticeWindowState {
  if (days === null || !Number.isFinite(days) || days <= 0) return 'missing';
  if (days > REGULATORY_NOTICE_DAYS) return 'non-compliant';
  if (days > POLICY_NOTICE_DAYS) return 'below-standard';
  return 'meets-standard';
}

export interface ClauseReview {
  missingRegulatory: Clause[];
  missingStandard: Clause[];
  notice: NoticeWindowState;
  /** True when every regulatory element is present and the notice window is within 60 days. */
  compliant: boolean;
  present: number;
  total: number;
}

export function reviewClauses(baa: BaaRecord): ClauseReview {
  const missingRegulatory = CLAUSES.filter((c) => c.regulatory && !baa.clauses[c.id]);
  const missingStandard = CLAUSES.filter((c) => !c.regulatory && !baa.clauses[c.id]);
  const notice = noticeWindowState(baa.breachNoticeDays);
  return {
    missingRegulatory,
    missingStandard,
    notice,
    compliant: missingRegulatory.length === 0 && (notice === 'meets-standard' || notice === 'below-standard'),
    present: CLAUSES.filter((c) => baa.clauses[c.id]).length,
    total: CLAUSES.length,
  };
}

export type BaaPosition =
  'not-required' | 'missing' | 'requested' | 'expired' | 'clause-gaps' | 'in-place' | 'not-applicable';

export interface BaaAssessment {
  requirement: BaaRequirement;
  status: BaaStatus;
  position: BaaPosition;
  /** A required BAA that is not signed and current. This is the compliance gap the board cares about. */
  gap: boolean;
  clauses: ClauseReview;
  daysToExpiry: number | null;
}

export function assessBaa(v: Vendor, today: string): BaaAssessment {
  const requirement = assessBaaRequirement(v);
  const status = effectiveBaaStatus(v.baa, today);
  const clauses = reviewClauses(v.baa);
  const daysToExpiry = v.baa.expiresOn ? daysBetween(today, v.baa.expiresOn) : null;
  let position: BaaPosition;
  if (v.status === 'offboarded') position = 'not-applicable';
  else if (!requirement.required) position = 'not-required';
  else if (status === 'none') position = 'missing';
  else if (status === 'requested') position = 'requested';
  else if (status === 'expired') position = 'expired';
  else position = clauses.compliant ? 'in-place' : 'clause-gaps';
  const gap = position === 'missing' || position === 'requested' || position === 'expired';
  return { requirement, status, position, gap, clauses, daysToExpiry };
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Marks a BAA as sent to the vendor for signature. */
export function requestBaa(baa: BaaRecord, on: string): Result<BaaRecord> {
  if (baa.status === 'signed') return { ok: false, error: 'A signed BAA is already on file.' };
  if (baa.status === 'requested') return { ok: false, error: 'A BAA has already been requested.' };
  return { ok: true, value: { ...baa, status: 'requested', requestedOn: on } };
}

export interface SignedBaaInput {
  signedOn: string;
  /** Term in years, or null for evergreen. */
  termYears: number | null;
  breachNoticeDays: number | null;
  clauses: Partial<Record<ClauseId, boolean>>;
}

/** Records a countersigned BAA. Signing dates cannot be in the future. */
export function recordSignedBaa(baa: BaaRecord, input: SignedBaaInput, today: string): Result<BaaRecord> {
  if (input.signedOn > today) return { ok: false, error: 'The signing date cannot be in the future.' };
  if (input.termYears !== null && (!Number.isInteger(input.termYears) || input.termYears < 1))
    return { ok: false, error: 'Term must be a whole number of years, or evergreen.' };
  if (input.breachNoticeDays !== null && (input.breachNoticeDays < 1 || input.breachNoticeDays > 365))
    return { ok: false, error: 'Breach notice window must be between 1 and 365 days.' };
  const expiresOn = input.termYears === null ? null : addDays(addYears(input.signedOn, input.termYears), -1);
  return {
    ok: true,
    value: {
      status: 'signed',
      requestedOn: baa.requestedOn,
      signedOn: input.signedOn,
      expiresOn,
      breachNoticeDays: input.breachNoticeDays,
      clauses: { ...input.clauses },
    },
  };
}
