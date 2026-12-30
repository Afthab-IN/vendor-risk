/** Core records for the vendor register. Dates are YYYY-MM-DD strings (UTC calendar days). */

/** Kinds of Cedarline data a vendor touches. An empty list means none. */
export type DataType = 'phi' | 'pii' | 'payment' | 'confidential';

/** The four verbs in the HIPAA definition of a business associate (45 CFR 160.103). */
export type PhiFunction = 'creates' | 'receives' | 'maintains' | 'transmits';

/**
 * Recognised reasons a vendor that comes near PHI is still not a business associate.
 * - workforce: people under Cedarline's direct control (160.103 excludes workforce members).
 * - treatment-provider: disclosures to a health care provider for treatment (164.502(e)(1)(ii)(A)).
 * - incidental: access is incidental to a service that does not involve PHI (janitorial, for example).
 * - financial-1179: a financial institution only processing payment (Social Security Act section 1179).
 */
export type PhiException = 'workforce' | 'treatment-provider' | 'incidental' | 'financial-1179';

export type PhiVolume = 'low' | 'moderate' | 'bulk';

export interface PhiProfile {
  functions: PhiFunction[];
  /** Keeps PHI beyond the transient storage needed to move it (mailboxes, archives, backups, logs). */
  persistentStorage: boolean;
  /** Stores only encrypted PHI and holds no key. Does not change the BAA answer; noted for reviewers. */
  encryptedNoKey: boolean;
  exception: PhiException | null;
  volume: PhiVolume;
  /** Which Cedarline systems the PHI comes from, for the data-flow map. */
  sources: SystemId[];
}

export type SystemId = 'ehr' | 'billing' | 'phones' | 'email' | 'clinics' | 'paper';

/** How the vendor connects to Cedarline. Ordered from least to most exposure. */
export type AccessLevel = 'none' | 'portal' | 'file-transfer' | 'api' | 'network' | 'privileged';

export type Criticality = 'low' | 'moderate' | 'high' | 'critical';

export type VendorStatus = 'onboarding' | 'active' | 'offboarding' | 'offboarded';

export type Category =
  | 'Clinical systems'
  | 'Revenue cycle'
  | 'Patient communication'
  | 'Records and documents'
  | 'IT and security'
  | 'Network and telecom'
  | 'Professional services'
  | 'HR and workforce'
  | 'Facilities and supplies';

export interface Contract {
  startedOn: string;
  /** Current term end. With auto-renew it rolls forward a year at a time. */
  renewsOn: string | null;
  autoRenew: boolean;
  /** Days of notice needed before `renewsOn` to stop an auto-renewal. */
  noticeDays: number;
  annualValueUsd: number;
}

export type BaaStatus = 'none' | 'requested' | 'signed' | 'expired';

export type ClauseId =
  | 'permitted-uses'
  | 'no-further-disclosure'
  | 'safeguards'
  | 'report-disclosures'
  | 'subcontractors'
  | 'access'
  | 'amendment'
  | 'accounting'
  | 'cover-obligations'
  | 'hhs-books'
  | 'return-destroy'
  | 'termination'
  | 'right-to-audit'
  | 'us-only'
  | 'cyber-insurance';

export interface BaaRecord {
  status: BaaStatus;
  requestedOn: string | null;
  signedOn: string | null;
  /** Null means evergreen: it lasts as long as the services agreement. */
  expiresOn: string | null;
  /** Calendar days the vendor has to report a breach to Cedarline, as written in the agreement. */
  breachNoticeDays: number | null;
  clauses: Partial<Record<ClauseId, boolean>>;
}

export interface Soc2Evidence {
  type: 'Type I' | 'Type II';
  periodEnd: string;
  exceptions: number;
}
export interface PentestEvidence {
  performedOn: string;
  openHighFindings: number;
}
export interface InsuranceEvidence {
  expiresOn: string;
  coverageUsd: number;
}
export interface CertificationEvidence {
  name: string;
  expiresOn: string;
}

export interface Evidence {
  soc2: Soc2Evidence | null;
  pentest: PentestEvidence | null;
  insurance: InsuranceEvidence | null;
  certification: CertificationEvidence | null;
}

export type AnswerValue = 'yes' | 'partial' | 'no' | 'na';

export interface Answer {
  value: AnswerValue;
  /** Date of the supporting document, for questions that ask for one. */
  documentOn?: string | null;
  note?: string;
}

export interface Questionnaire {
  sentOn: string | null;
  receivedOn: string | null;
  answers: Partial<Record<string, Answer>>;
}

export type ReviewOutcome = 'approved' | 'approved-with-conditions' | 'rejected';

export interface ReviewRecord {
  date: string;
  reviewer: string;
  outcome: ReviewOutcome;
  note: string;
}

export type OffboardStepId =
  | 'revoke-access'
  | 'disable-integrations'
  | 'return-or-destroy-phi'
  | 'destruction-certificate'
  | 'subcontractor-destruction'
  | 'terminate-contract'
  | 'update-data-map'
  | 'retain-records';

export interface OffboardStepState {
  doneOn: string;
  by: string;
  note?: string;
}

export interface Offboarding {
  startedOn: string;
  reason: string;
  steps: Partial<Record<OffboardStepId, OffboardStepState>>;
  completedOn: string | null;
}

export interface Vendor {
  id: string;
  name: string;
  service: string;
  category: Category;
  status: VendorStatus;
  /** Cedarline person accountable for the relationship. */
  owner: string;
  website: string;
  dataTypes: DataType[];
  phi: PhiProfile | null;
  access: AccessLevel;
  criticality: Criticality;
  contract: Contract;
  baa: BaaRecord;
  evidence: Evidence;
  questionnaire: Questionnaire;
  reviews: ReviewRecord[];
  offboarding: Offboarding | null;
}

export interface ActivityEvent {
  seq: number;
  at: string;
  vendorId: string;
  actor: string;
  action: string;
  detail: string;
}
