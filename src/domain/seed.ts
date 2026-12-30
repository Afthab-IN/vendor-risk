/**
 * The demo register: 42 fictional vendors for Cedarline Health, with dates relative to the day the demo
 * is first opened, so renewals and reviews stay live. Questionnaire answers come from a seeded PRNG per
 * vendor, so every load is identical for the same anchor date.
 */
import { addDays } from './dates';
import { CLAUSES } from './baa';
import { createRng, hashString } from './prng';
import { QUESTIONS } from './questionnaire';
import type {
  AccessLevel,
  ActivityEvent,
  Answer,
  AnswerValue,
  BaaStatus,
  Category,
  ClauseId,
  Criticality,
  DataType,
  OffboardStepId,
  PhiException,
  PhiFunction,
  PhiVolume,
  ReviewOutcome,
  SystemId,
  Vendor,
  VendorStatus,
} from './types';

export const PEOPLE = {
  grace: 'Grace Nakamura',
  imani: 'Imani Brooks',
  kwame: 'Kwame Mensah',
  lena: 'Lena Fischer',
  tomas: 'Tomás Herrera',
  hassan: 'Hassan Qureshi',
  ruth: 'Ruth Abernathy',
  sofia: 'Sofia Marchetti',
  wendell: 'Wendell Ashby',
  meilin: 'Mei-Lin Zhao',
} as const;

export const ROLES: Record<string, string> = {
  [PEOPLE.grace]: 'Clinical Operations Director',
  [PEOPLE.imani]: 'Revenue Cycle Director',
  [PEOPLE.kwame]: 'IT Manager',
  [PEOPLE.lena]: 'Security Lead',
  [PEOPLE.tomas]: 'Privacy Officer',
  [PEOPLE.hassan]: 'Compliance Manager',
  [PEOPLE.ruth]: 'Practice Administrator',
  [PEOPLE.sofia]: 'HR Director',
  [PEOPLE.wendell]: 'Chief Financial Officer',
  [PEOPLE.meilin]: 'Care Coordination Lead',
};

/** People who can act in the demo (record reviews, sign BAAs, offboard). */
export const ACTORS = [PEOPLE.lena, PEOPLE.tomas, PEOPLE.kwame, PEOPLE.hassan] as const;

type Maturity = 'strong' | 'good' | 'fair' | 'weak';
type ClauseSet = 'full' | 'regulatory' | 'old';

interface Spec {
  id: string;
  name: string;
  service: string;
  category: Category;
  owner: string;
  web: string;
  data: DataType[];
  phi?: {
    f: PhiFunction[];
    store: boolean;
    vol: PhiVolume;
    src: SystemId[];
    ex?: PhiException;
    enc?: boolean;
  };
  access: AccessLevel;
  crit: Criticality;
  contract: [start: number, renews: number | null, autoRenew: boolean, noticeDays: number, value: number];
  baa?: {
    status: BaaStatus;
    requested?: number;
    signed?: number;
    expires?: number | null;
    notice?: number;
    clauses?: ClauseSet;
  };
  soc2?: ['Type I' | 'Type II', number, number];
  pen?: [number, number];
  ins?: [number, number];
  cert?: [string, number];
  q?: { m: Maturity; n?: number; set?: Record<string, AnswerValue> };
  reviews?: [number, ReviewOutcome, string, string][];
  status?: VendorStatus;
  offboarding?: {
    started: number;
    reason: string;
    done: [OffboardStepId, number, string][];
    completed?: number;
  };
}

const NOTE_OK = 'Reassessment complete. No new findings.';

const SPECS: Spec[] = [
  {
    id: 'V-001',
    name: 'ChartWell Systems',
    service: 'Hosted ChartWell EHR and practice management',
    category: 'Clinical systems',
    owner: PEOPLE.grace,
    web: 'chartwell.example',
    data: ['phi', 'pii', 'payment'],
    phi: {
      f: ['creates', 'receives', 'maintains', 'transmits'],
      store: true,
      vol: 'bulk',
      src: ['ehr', 'clinics'],
    },
    access: 'privileged',
    crit: 'critical',
    contract: [-2100, 212, true, 120, 486_000],
    baa: { status: 'signed', signed: -2050, expires: null, notice: 5, clauses: 'full' },
    soc2: ['Type II', -95, 0],
    pen: [-140, 0],
    ins: [200, 10_000_000],
    cert: ['HITRUST r2', 300],
    q: { m: 'strong' },
    reviews: [
      [-150, 'approved', PEOPLE.lena, 'Semi-annual review. New SOC 2 Type II clean; HITRUST renewed.'],
      [-330, 'approved', PEOPLE.lena, NOTE_OK],
    ],
  },
  {
    id: 'V-002',
    name: 'Northgate Billing Services',
    service: 'Outsourced billing, coding and claim follow-up',
    category: 'Revenue cycle',
    owner: PEOPLE.imani,
    web: 'northgatebilling.example',
    data: ['phi', 'pii', 'payment'],
    phi: {
      f: ['creates', 'receives', 'maintains', 'transmits'],
      store: true,
      vol: 'bulk',
      src: ['billing', 'ehr'],
    },
    access: 'api',
    crit: 'critical',
    contract: [-1500, 75, true, 60, 312_000],
    baa: { status: 'signed', signed: -1490, expires: null, notice: 10, clauses: 'full' },
    soc2: ['Type II', -200, 2],
    pen: [-300, 1],
    ins: [120, 5_000_000],
    q: { m: 'good' },
    reviews: [
      [
        -210,
        'approved-with-conditions',
        PEOPLE.lena,
        'Two SOC 2 exceptions in change management. Remediation plan due before the next review.',
      ],
      [-400, 'approved', PEOPLE.lena, NOTE_OK],
    ],
  },
  {
    id: 'V-003',
    name: 'Ridgeway Claims Exchange',
    service: 'Claims clearinghouse and eligibility checks',
    category: 'Revenue cycle',
    owner: PEOPLE.imani,
    web: 'ridgewayclaims.example',
    data: ['phi', 'payment'],
    phi: { f: ['receives', 'maintains', 'transmits'], store: true, vol: 'bulk', src: ['billing'] },
    access: 'api',
    crit: 'high',
    contract: [-900, 400, true, 90, 54_000],
    baa: { status: 'signed', signed: -890, expires: null, notice: 15, clauses: 'regulatory' },
    soc2: ['Type II', -60, 0],
    pen: [-100, 0],
    ins: [250, 5_000_000],
    q: { m: 'strong' },
    reviews: [[-100, 'approved', PEOPLE.lena, NOTE_OK]],
  },
  {
    id: 'V-004',
    name: 'Pinecrest Labs',
    service: 'Reference laboratory testing and results interface',
    category: 'Clinical systems',
    owner: PEOPLE.grace,
    web: 'pinecrestlabs.example',
    data: ['phi'],
    phi: { f: ['receives', 'creates'], store: true, vol: 'bulk', src: ['ehr'], ex: 'treatment-provider' },
    access: 'api',
    crit: 'high',
    contract: [-1200, 130, true, 60, 18_000],
    baa: { status: 'none' },
    pen: [-200, 0],
    ins: [90, 5_000_000],
    q: { m: 'good' },
    reviews: [[-170, 'approved', PEOPLE.tomas, 'Treatment exception confirmed with the Privacy Officer.']],
  },
  {
    id: 'V-005',
    name: 'Bluefin Transcription',
    service: 'Dictation and transcription of provider notes',
    category: 'Clinical systems',
    owner: PEOPLE.grace,
    web: 'bluefintranscribe.example',
    data: ['phi'],
    phi: { f: ['creates', 'receives', 'maintains', 'transmits'], store: true, vol: 'moderate', src: ['ehr'] },
    access: 'file-transfer',
    crit: 'moderate',
    contract: [-25, 340, false, 0, 42_000],
    baa: { status: 'requested', requested: -18 },
    soc2: ['Type I', -45, 0],
    ins: [300, 2_000_000],
    q: { m: 'good', n: 14 },
    status: 'onboarding',
  },
  {
    id: 'V-006',
    name: 'Lumen Fax Cloud',
    service: 'Cloud fax with a 30-day online archive',
    category: 'Patient communication',
    owner: PEOPLE.kwame,
    web: 'lumenfax.example',
    data: ['phi'],
    phi: { f: ['transmits'], store: true, vol: 'moderate', src: ['phones', 'clinics'] },
    access: 'portal',
    crit: 'high',
    contract: [-700, 45, true, 30, 7_800],
    baa: { status: 'none' },
    q: { m: 'fair' },
    reviews: [
      [-400, 'approved', PEOPLE.kwame, 'Reviewed as a fax line before the archive feature was switched on.'],
    ],
  },
  {
    id: 'V-007',
    name: 'Carolina Fiber Networks',
    service: 'WAN circuits and internet for all nine clinics',
    category: 'Network and telecom',
    owner: PEOPLE.kwame,
    web: 'carolinafiber.example',
    data: ['phi'],
    phi: { f: ['transmits'], store: false, vol: 'bulk', src: ['ehr', 'email'] },
    access: 'network',
    crit: 'critical',
    contract: [-1800, 500, true, 90, 96_000],
    baa: { status: 'none' },
    cert: ['ISO/IEC 27001', 200],
    ins: [150, 10_000_000],
    q: { m: 'good' },
    reviews: [
      [-90, 'approved', PEOPLE.kwame, 'Conduit only. Circuits carry encrypted traffic, nothing stored.'],
    ],
  },
  {
    id: 'V-008',
    name: 'Swiftpath Courier',
    service: 'Same-day specimen and records courier between clinics',
    category: 'Records and documents',
    owner: PEOPLE.ruth,
    web: 'swiftpath.example',
    data: ['phi'],
    phi: { f: ['transmits'], store: false, vol: 'moderate', src: ['paper', 'clinics'] },
    access: 'none',
    crit: 'moderate',
    contract: [-1000, 20, false, 0, 21_000],
    baa: { status: 'none' },
    ins: [60, 2_000_000],
    q: { m: 'fair' },
    reviews: [
      [-300, 'approved', PEOPLE.ruth, 'Courier acts as a conduit. Sealed bags, chain of custody log.'],
    ],
  },
  {
    id: 'V-009',
    name: 'Harborview Shredding',
    service: 'Locked shred bins and certified destruction',
    category: 'Records and documents',
    owner: PEOPLE.ruth,
    web: 'harborviewshred.example',
    data: ['phi'],
    phi: { f: ['receives', 'maintains'], store: true, vol: 'moderate', src: ['paper'] },
    access: 'none',
    crit: 'low',
    contract: [-1900, 160, true, 60, 9_600],
    baa: { status: 'signed', signed: -1787, expires: 38, notice: 90, clauses: 'old' },
    ins: [200, 2_000_000],
    q: { m: 'fair' },
    reviews: [[-380, 'approved', PEOPLE.ruth, NOTE_OK]],
  },
  {
    id: 'V-010',
    name: 'Brightmop Facility Services',
    service: 'Nightly cleaning at all clinics',
    category: 'Facilities and supplies',
    owner: PEOPLE.ruth,
    web: 'brightmop.example',
    data: ['phi'],
    phi: { f: [], store: false, vol: 'low', src: [], ex: 'incidental' },
    access: 'none',
    crit: 'low',
    contract: [-1300, 180, true, 30, 64_000],
    reviews: [
      [-700, 'approved', PEOPLE.ruth, 'Cleaning staff sign the confidentiality notice at each site.'],
    ],
  },
  {
    id: 'V-011',
    name: 'Keystone Answering Service',
    service: 'After-hours phone answering and on-call paging',
    category: 'Patient communication',
    owner: PEOPLE.meilin,
    web: 'keystoneanswers.example',
    data: ['phi'],
    phi: {
      f: ['creates', 'receives', 'maintains', 'transmits'],
      store: true,
      vol: 'moderate',
      src: ['phones'],
    },
    access: 'portal',
    crit: 'high',
    contract: [-800, 290, true, 60, 26_400],
    baa: { status: 'signed', signed: -800, expires: null, notice: 10, clauses: 'full' },
    ins: [100, 5_000_000],
    q: { m: 'good' },
    reviews: [[-200, 'approved', PEOPLE.lena, NOTE_OK]],
  },
  {
    id: 'V-012',
    name: 'Vaultline Backup',
    service: 'Encrypted off-site backup of servers and file shares',
    category: 'IT and security',
    owner: PEOPLE.kwame,
    web: 'vaultline.example',
    data: ['phi', 'pii', 'confidential'],
    phi: { f: ['maintains'], store: true, vol: 'bulk', src: ['email'], enc: true },
    access: 'network',
    crit: 'high',
    contract: [-600, 130, true, 30, 38_000],
    baa: { status: 'signed', signed: -600, expires: null, notice: 7, clauses: 'full' },
    soc2: ['Type II', -30, 0],
    pen: [-150, 0],
    ins: [300, 10_000_000],
    cert: ['ISO/IEC 27001', 400],
    q: { m: 'strong' },
    reviews: [[-60, 'approved', PEOPLE.lena, 'Holds only encrypted data, but stores it, so the BAA stays.']],
  },
  {
    id: 'V-013',
    name: 'Meridian Payments',
    service: 'Card processing for copays and patient balances',
    category: 'Revenue cycle',
    owner: PEOPLE.wendell,
    web: 'meridianpay.example',
    data: ['phi', 'payment'],
    phi: { f: ['receives'], store: true, vol: 'bulk', src: ['billing'], ex: 'financial-1179' },
    access: 'api',
    crit: 'high',
    contract: [-1100, 260, true, 90, 31_000],
    soc2: ['Type II', -120, 0],
    pen: [-200, 0],
    ins: [100, 10_000_000],
    cert: ['PCI DSS AOC', 150],
    q: { m: 'good' },
    reviews: [[-100, 'approved', PEOPLE.tomas, 'Payment processing only. Section 1179 applies; no BAA.']],
  },
  {
    id: 'V-014',
    name: 'Talonfleet',
    service: 'Device management for laptops, phones and tablets',
    category: 'IT and security',
    owner: PEOPLE.kwame,
    web: 'talonfleet.example',
    data: ['confidential'],
    access: 'privileged',
    crit: 'high',
    contract: [-700, 30, true, 30, 22_800],
    soc2: ['Type II', -200, 0],
    pen: [-250, 0],
    ins: [140, 5_000_000],
    q: { m: 'strong' },
    reviews: [[-180, 'approved', PEOPLE.lena, NOTE_OK]],
  },
  {
    id: 'V-015',
    name: 'Cobalt Vault',
    service: 'Team password manager',
    category: 'IT and security',
    owner: PEOPLE.lena,
    web: 'cobaltvault.example',
    data: ['confidential'],
    access: 'portal',
    crit: 'critical',
    contract: [-900, 200, true, 30, 4_900],
    soc2: ['Type II', -80, 0],
    pen: [-120, 0],
    ins: [200, 5_000_000],
    q: { m: 'strong' },
    reviews: [[-400, 'approved', PEOPLE.lena, NOTE_OK]],
  },
  {
    id: 'V-016',
    name: 'Wavecrest Voice',
    service: 'Cloud phone system with voicemail and call recording',
    category: 'Network and telecom',
    owner: PEOPLE.kwame,
    web: 'wavecrestvoice.example',
    data: ['phi'],
    phi: { f: ['receives', 'maintains', 'transmits'], store: true, vol: 'moderate', src: ['phones'] },
    access: 'network',
    crit: 'critical',
    contract: [-1000, 330, true, 90, 58_000],
    baa: { status: 'signed', signed: -1000, expires: null, notice: 30, clauses: 'regulatory' },
    soc2: ['Type II', -400, 0],
    pen: [-500, 0],
    ins: [50, 5_000_000],
    q: { m: 'good' },
    reviews: [[-160, 'approved', PEOPLE.kwame, 'Voicemail and recordings hold PHI, so the BAA covers them.']],
  },
  {
    id: 'V-017',
    name: 'Ledgerline Payroll',
    service: 'Payroll and tax filing',
    category: 'HR and workforce',
    owner: PEOPLE.sofia,
    web: 'ledgerline.example',
    data: ['pii', 'payment'],
    access: 'file-transfer',
    crit: 'high',
    contract: [-1400, 95, true, 60, 33_000],
    soc2: ['Type II', -100, 0],
    ins: [150, 5_000_000],
    q: { m: 'good' },
    reviews: [[-250, 'approved', PEOPLE.lena, NOTE_OK]],
  },
  {
    id: 'V-018',
    name: 'Summit Benefits Administration',
    service: 'Benefits enrollment for staff',
    category: 'HR and workforce',
    owner: PEOPLE.sofia,
    web: 'summitbenefits.example',
    data: ['pii'],
    access: 'file-transfer',
    crit: 'moderate',
    contract: [-1300, 150, true, 60, 12_000],
    soc2: ['Type II', -160, 0],
    q: { m: 'good' },
    reviews: [[-500, 'approved', PEOPLE.lena, NOTE_OK]],
  },
  {
    id: 'V-019',
    name: 'Clearview Reminders',
    service: 'Appointment reminders by text and voice',
    category: 'Patient communication',
    owner: PEOPLE.meilin,
    web: 'clearviewreminders.example',
    data: ['phi'],
    phi: { f: ['receives', 'maintains', 'transmits'], store: true, vol: 'bulk', src: ['ehr'] },
    access: 'api',
    crit: 'moderate',
    contract: [-1060, 230, true, 60, 14_500],
    baa: { status: 'signed', signed: -1050, expires: 45, notice: 10, clauses: 'full' },
    soc2: ['Type II', -150, 0],
    pen: [-90, 0],
    ins: [180, 5_000_000],
    q: { m: 'strong' },
    reviews: [[-120, 'approved', PEOPLE.lena, NOTE_OK]],
  },
  {
    id: 'V-020',
    name: 'Tidewater Telehealth',
    service: 'Video visits and secure patient chat',
    category: 'Clinical systems',
    owner: PEOPLE.grace,
    web: 'tidewaterhealth.example',
    data: ['phi'],
    phi: {
      f: ['creates', 'receives', 'maintains', 'transmits'],
      store: true,
      vol: 'moderate',
      src: ['ehr', 'clinics'],
    },
    access: 'api',
    crit: 'high',
    contract: [-500, 230, true, 60, 27_000],
    baa: { status: 'signed', signed: -500, expires: null, notice: 5, clauses: 'full' },
    soc2: ['Type II', -200, 0],
    pen: [-100, 0],
    ins: [160, 5_000_000],
    cert: ['HITRUST r2', 220],
    q: { m: 'strong' },
    reviews: [[-200, 'approved', PEOPLE.lena, NOTE_OK]],
  },
  {
    id: 'V-021',
    name: 'Granite Coding Audit',
    service: 'External coding compliance audits',
    category: 'Professional services',
    owner: PEOPLE.hassan,
    web: 'granitecoding.example',
    data: ['phi'],
    phi: { f: ['receives', 'maintains'], store: true, vol: 'moderate', src: ['ehr', 'billing'] },
    access: 'portal',
    crit: 'low',
    contract: [-30, 335, false, 0, 16_000],
    baa: { status: 'signed', requested: -45, signed: -20, expires: 1075, notice: 10, clauses: 'full' },
    ins: [240, 2_000_000],
    q: { m: 'good', n: 22 },
    reviews: [
      [
        -25,
        'approved-with-conditions',
        PEOPLE.hassan,
        'Approved for the Q1 audit. Finish the questionnaire first.',
      ],
    ],
  },
  {
    id: 'V-022',
    name: 'Elmstead & Rowe LLP',
    service: 'Outside counsel for claims disputes',
    category: 'Professional services',
    owner: PEOPLE.hassan,
    web: 'elmsteadrowe.example',
    data: ['phi', 'confidential'],
    phi: { f: ['receives', 'maintains'], store: true, vol: 'low', src: ['email'] },
    access: 'none',
    crit: 'moderate',
    contract: [-700, 300, true, 30, 60_000],
    baa: { status: 'signed', signed: -700, expires: null, notice: 10, clauses: 'full' },
    ins: [200, 10_000_000],
    q: { m: 'fair' },
    reviews: [[-320, 'approved', PEOPLE.tomas, NOTE_OK]],
  },
  {
    id: 'V-023',
    name: 'Brookhaven CPA Group',
    service: 'Annual financial statement audit',
    category: 'Professional services',
    owner: PEOPLE.wendell,
    web: 'brookhavencpa.example',
    data: ['phi', 'confidential'],
    phi: { f: ['receives', 'maintains'], store: true, vol: 'low', src: ['billing'] },
    access: 'portal',
    crit: 'low',
    contract: [-400, 330, false, 0, 48_000],
    baa: { status: 'signed', signed: -400, expires: null, notice: 30, clauses: 'regulatory' },
    q: { m: 'good' },
    reviews: [[-360, 'approved', PEOPLE.hassan, NOTE_OK]],
  },
  {
    id: 'V-024',
    name: 'Oakridge Managed IT',
    service: 'Network, server and help desk support',
    category: 'IT and security',
    owner: PEOPLE.kwame,
    web: 'oakridgeit.example',
    data: ['phi', 'pii', 'confidential'],
    phi: { f: ['receives', 'maintains'], store: true, vol: 'bulk', src: ['email', 'ehr'] },
    access: 'privileged',
    crit: 'critical',
    contract: [-1300, 170, true, 90, 144_000],
    baa: { status: 'signed', signed: -1300, expires: null, notice: 3, clauses: 'full' },
    soc2: ['Type II', -170, 1],
    pen: [-60, 0],
    ins: [210, 5_000_000],
    q: { m: 'good', set: { A1: 'partial' } },
    reviews: [[-175, 'approved', PEOPLE.lena, 'MFA still missing on two legacy admin consoles.']],
  },
  {
    id: 'V-025',
    name: 'Sparrow Survey Co',
    service: 'Patient satisfaction surveys',
    category: 'Patient communication',
    owner: PEOPLE.meilin,
    web: 'sparrowsurvey.example',
    data: ['phi', 'pii'],
    phi: { f: ['receives', 'maintains'], store: true, vol: 'bulk', src: ['ehr'] },
    access: 'file-transfer',
    crit: 'low',
    contract: [-800, 130, true, 60, 11_000],
    baa: { status: 'none' },
    q: { m: 'weak', set: { A1: 'no' } },
    reviews: [
      [-420, 'approved', PEOPLE.meilin, 'Signed up by the clinic before the vendor process existed.'],
    ],
  },
  {
    id: 'V-026',
    name: 'Ironleaf Records Storage',
    service: 'Off-site paper chart storage and retrieval',
    category: 'Records and documents',
    owner: PEOPLE.ruth,
    web: 'ironleafrecords.example',
    data: ['phi'],
    phi: { f: ['maintains', 'transmits'], store: true, vol: 'bulk', src: ['paper'] },
    access: 'none',
    crit: 'moderate',
    contract: [-1107, 360, true, 90, 19_200],
    baa: { status: 'signed', signed: -1107, expires: -12, notice: 30, clauses: 'regulatory' },
    ins: [120, 5_000_000],
    q: { m: 'good' },
    reviews: [[-250, 'approved', PEOPLE.ruth, NOTE_OK]],
  },
  {
    id: 'V-027',
    name: 'Cascade Clinical Staffing',
    service: 'Temporary nurses and medical assistants',
    category: 'HR and workforce',
    owner: PEOPLE.sofia,
    web: 'cascadestaffing.example',
    data: ['phi', 'pii'],
    phi: { f: [], store: false, vol: 'moderate', src: ['ehr'], ex: 'workforce' },
    access: 'portal',
    crit: 'high',
    contract: [-900, 220, true, 30, 210_000],
    ins: [220, 5_000_000],
    q: { m: 'fair' },
    reviews: [
      [-300, 'approved', PEOPLE.tomas, 'Temp staff work under Cedarline supervision: workforce, not a BA.'],
    ],
  },
  {
    id: 'V-028',
    name: 'Quillon eSign',
    service: 'Electronic signatures for consent and intake forms',
    category: 'Patient communication',
    owner: PEOPLE.grace,
    web: 'quillon.example',
    data: ['phi'],
    phi: { f: ['creates', 'receives', 'maintains'], store: true, vol: 'moderate', src: ['clinics'] },
    access: 'api',
    crit: 'moderate',
    contract: [-300, 65, true, 30, 9_900],
    baa: { status: 'signed', signed: -300, expires: 795, notice: 10, clauses: 'full' },
    soc2: ['Type II', -110, 0],
    pen: [-140, 0],
    ins: [260, 5_000_000],
    q: { m: 'strong' },
    reviews: [[-290, 'approved', PEOPLE.lena, NOTE_OK]],
  },
  {
    id: 'V-029',
    name: 'Hearthstone Interpreters',
    service: 'Remote video medical interpreting',
    category: 'Patient communication',
    owner: PEOPLE.meilin,
    web: 'hearthstoneinterp.example',
    data: ['phi'],
    phi: { f: ['receives', 'transmits'], store: false, vol: 'low', src: ['clinics'] },
    access: 'portal',
    crit: 'moderate',
    contract: [-650, 80, true, 60, 23_000],
    baa: { status: 'signed', signed: -650, expires: null, notice: 10, clauses: 'full' },
    ins: [80, 5_000_000],
    q: { m: 'good' },
    reviews: [
      [
        -340,
        'approved',
        PEOPLE.tomas,
        'Interpreters hear PHI to do the job, so they are a business associate.',
      ],
    ],
  },
  {
    id: 'V-030',
    name: 'Foxglove Print & Mail',
    service: 'Patient statement printing and mailing',
    category: 'Revenue cycle',
    owner: PEOPLE.imani,
    web: 'foxgloveprint.example',
    data: ['phi', 'payment'],
    phi: { f: ['receives', 'maintains', 'transmits'], store: true, vol: 'bulk', src: ['billing'] },
    access: 'file-transfer',
    crit: 'moderate',
    contract: [-900, 270, true, 60, 40_000],
    baa: { status: 'signed', signed: -900, expires: null, notice: 10, clauses: 'full' },
    soc2: ['Type II', -130, 0],
    ins: [190, 5_000_000],
    q: { m: 'good' },
    reviews: [[-100, 'approved', PEOPLE.lena, NOTE_OK]],
  },
  {
    id: 'V-031',
    name: 'Copperline Recovery',
    service: 'Collections on aged patient balances',
    category: 'Revenue cycle',
    owner: PEOPLE.imani,
    web: 'copperline.example',
    data: ['phi', 'pii', 'payment'],
    phi: { f: ['receives', 'maintains', 'transmits'], store: true, vol: 'moderate', src: ['billing'] },
    access: 'file-transfer',
    crit: 'low',
    contract: [-1200, 140, true, 60, 15_000],
    baa: { status: 'signed', signed: -1200, expires: null, notice: 45, clauses: 'regulatory' },
    ins: [130, 2_000_000],
    q: { m: 'fair' },
    reviews: [[-300, 'approved', PEOPLE.hassan, NOTE_OK]],
  },
  {
    id: 'V-032',
    name: 'Alder Biomedical Services',
    service: 'Repair of ECG, ultrasound and lab analyzers that store patient data',
    category: 'Clinical systems',
    owner: PEOPLE.grace,
    web: 'alderbiomed.example',
    data: ['phi'],
    phi: { f: ['receives', 'maintains'], store: true, vol: 'low', src: ['clinics'] },
    access: 'network',
    crit: 'moderate',
    contract: [-60, 305, true, 60, 28_000],
    baa: { status: 'requested', requested: -40 },
    q: { m: 'fair', n: 10 },
  },
  {
    id: 'V-033',
    name: 'Glacier Mail Shield',
    service: 'Email filtering, quarantine and encryption',
    category: 'IT and security',
    owner: PEOPLE.lena,
    web: 'glaciermail.example',
    data: ['phi', 'pii', 'confidential'],
    phi: { f: ['receives', 'maintains', 'transmits'], store: true, vol: 'bulk', src: ['email'] },
    access: 'api',
    crit: 'high',
    contract: [-450, 280, true, 30, 17_400],
    baa: { status: 'signed', signed: -450, expires: null, notice: 5, clauses: 'full' },
    soc2: ['Type II', -40, 0],
    pen: [-120, 0],
    ins: [300, 10_000_000],
    cert: ['ISO/IEC 27001', 330],
    q: { m: 'strong' },
    reviews: [
      [-40, 'approved', PEOPLE.lena, 'Quarantine keeps messages 30 days, so it is a BA, not a conduit.'],
    ],
  },
  {
    id: 'V-034',
    name: 'Rowan HR Suite',
    service: 'HR records, time off and onboarding',
    category: 'HR and workforce',
    owner: PEOPLE.sofia,
    web: 'rowanhr.example',
    data: ['pii'],
    access: 'api',
    crit: 'high',
    contract: [-1000, 110, true, 60, 29_000],
    soc2: ['Type II', -250, 0],
    ins: [170, 5_000_000],
    q: { m: 'good' },
    reviews: [[-200, 'approved', PEOPLE.lena, NOTE_OK]],
  },
  {
    id: 'V-035',
    name: 'Thistle Learning',
    service: 'Online HIPAA and security training',
    category: 'HR and workforce',
    owner: PEOPLE.sofia,
    web: 'thistlelearning.example',
    data: ['pii'],
    access: 'portal',
    crit: 'low',
    contract: [-800, 85, true, 30, 6_200],
    q: { m: 'good' },
    reviews: [[-600, 'approved', PEOPLE.hassan, NOTE_OK]],
  },
  {
    id: 'V-036',
    name: 'Kestrel Web Studio',
    service: 'Public website hosting and updates',
    category: 'IT and security',
    owner: PEOPLE.hassan,
    web: 'kestrelweb.example',
    data: ['confidential'],
    access: 'none',
    crit: 'moderate',
    contract: [-1000, 180, true, 30, 8_400],
    reviews: [[-800, 'approved', PEOPLE.kwame, 'Public pages only. No patient portal or forms with PHI.']],
  },
  {
    id: 'V-037',
    name: 'Fernbrook Coffee Supply',
    service: 'Break room coffee and water',
    category: 'Facilities and supplies',
    owner: PEOPLE.ruth,
    web: 'fernbrook.example',
    data: [],
    access: 'none',
    crit: 'low',
    contract: [-1500, 60, true, 30, 7_100],
    reviews: [[-1000, 'approved', PEOPLE.ruth, NOTE_OK]],
  },
  {
    id: 'V-038',
    name: 'Mapleline Office Supply',
    service: 'Office supplies and toner',
    category: 'Facilities and supplies',
    owner: PEOPLE.ruth,
    web: 'mapleline.example',
    data: [],
    access: 'portal',
    crit: 'low',
    contract: [-2000, 120, true, 30, 18_000],
    reviews: [[-1100, 'approved', PEOPLE.ruth, NOTE_OK]],
  },
  {
    id: 'V-039',
    name: 'Stonebridge Insurance Brokers',
    service: 'Cyber, liability and malpractice insurance placement',
    category: 'Professional services',
    owner: PEOPLE.wendell,
    web: 'stonebridgebrokers.example',
    data: ['pii', 'confidential'],
    access: 'none',
    crit: 'moderate',
    contract: [-1600, 190, true, 60, 0],
    q: { m: 'fair' },
    reviews: [[-200, 'approved', PEOPLE.hassan, NOTE_OK]],
  },
  {
    id: 'V-040',
    name: 'Verity Background Screening',
    service: 'Background checks for new hires',
    category: 'HR and workforce',
    owner: PEOPLE.sofia,
    web: 'verityscreening.example',
    data: ['pii'],
    access: 'portal',
    crit: 'moderate',
    contract: [-900, 240, true, 30, 9_000],
    soc2: ['Type II', -190, 0],
    q: { m: 'good' },
    reviews: [[-650, 'approved', PEOPLE.lena, NOTE_OK]],
  },
  {
    id: 'V-041',
    name: 'Echo Dictation',
    service: 'Former transcription vendor, being replaced by Bluefin',
    category: 'Clinical systems',
    owner: PEOPLE.grace,
    web: 'echodictation.example',
    data: ['phi'],
    phi: { f: ['creates', 'receives', 'maintains', 'transmits'], store: true, vol: 'moderate', src: ['ehr'] },
    access: 'file-transfer',
    crit: 'moderate',
    contract: [-2200, 50, false, 0, 39_000],
    baa: { status: 'signed', signed: -2200, expires: null, notice: 10, clauses: 'full' },
    ins: [70, 5_000_000],
    q: { m: 'fair' },
    reviews: [
      [-300, 'approved-with-conditions', PEOPLE.grace, 'Turnaround times missed three months running.'],
    ],
    status: 'offboarding',
    offboarding: {
      started: -10,
      reason: 'Replaced by Bluefin Transcription after repeated missed turnaround times.',
      done: [
        ['terminate-contract', -10, PEOPLE.hassan],
        ['revoke-access', -9, PEOPLE.kwame],
        ['disable-integrations', -8, PEOPLE.kwame],
      ],
    },
  },
  {
    id: 'V-042',
    name: 'Saltmarsh Analytics',
    service: 'Population health dashboards (retired)',
    category: 'Clinical systems',
    owner: PEOPLE.grace,
    web: 'saltmarsh.example',
    data: ['phi'],
    phi: { f: ['receives', 'maintains'], store: true, vol: 'bulk', src: ['ehr'] },
    access: 'api',
    crit: 'moderate',
    contract: [-1400, -200, false, 0, 0],
    baa: { status: 'signed', signed: -1400, expires: null, notice: 10, clauses: 'full' },
    q: { m: 'good' },
    reviews: [[-420, 'approved', PEOPLE.lena, NOTE_OK]],
    status: 'offboarded',
    offboarding: {
      started: -240,
      reason: 'Population health moved into ChartWell EHR.',
      done: [
        ['terminate-contract', -240, PEOPLE.hassan],
        ['revoke-access', -238, PEOPLE.kwame],
        ['disable-integrations', -238, PEOPLE.kwame],
        ['return-or-destroy-phi', -225, PEOPLE.tomas],
        ['destruction-certificate', -214, PEOPLE.tomas],
        ['subcontractor-destruction', -212, PEOPLE.tomas],
        ['update-data-map', -210, PEOPLE.lena],
        ['retain-records', -205, PEOPLE.hassan],
      ],
      completed: -200,
    },
  },
];

const MISSING_IN_OLD: ClauseId[] = ['subcontractors', 'cover-obligations'];

function clausesFor(set: ClauseSet | undefined): Partial<Record<ClauseId, boolean>> {
  if (!set) return {};
  const out: Partial<Record<ClauseId, boolean>> = {};
  for (const c of CLAUSES) {
    if (set === 'full') out[c.id] = true;
    else if (c.regulatory) out[c.id] = set === 'regulatory' || !MISSING_IN_OLD.includes(c.id);
  }
  return out;
}

const PROFILE: Record<Maturity, { yes: number; partial: number; docChance: number; mustHaveYes: boolean }> = {
  strong: { yes: 0.9, partial: 0.08, docChance: 1, mustHaveYes: true },
  good: { yes: 0.74, partial: 0.18, docChance: 0.9, mustHaveYes: true },
  fair: { yes: 0.55, partial: 0.25, docChance: 0.6, mustHaveYes: true },
  weak: { yes: 0.35, partial: 0.3, docChance: 0.35, mustHaveYes: false },
};

function answersFor(spec: Spec, today: string): Partial<Record<string, Answer>> {
  const q = spec.q;
  if (!q) return {};
  const rng = createRng(hashString(spec.id));
  const p = PROFILE[q.m];
  const limit = q.n ?? QUESTIONS.length;
  const out: Partial<Record<string, Answer>> = {};
  QUESTIONS.forEach((question, i) => {
    // Draw for every question so a partial questionnaire matches the start of the full one.
    const roll = rng.next();
    const docRoll = rng.next();
    const docAge = rng.int(q.m === 'strong' ? 30 : 60, q.m === 'weak' || q.m === 'fair' ? 900 : 500);
    if (i >= limit) return;
    let value: AnswerValue = roll < p.yes ? 'yes' : roll < p.yes + p.partial ? 'partial' : 'no';
    if (question.mustHave && p.mustHaveYes) value = 'yes';
    if (question.id === 'A2' && (spec.access === 'none' || spec.access === 'file-transfer')) value = 'na';
    if (question.evidence === 'soc2' && !spec.soc2) value = 'no';
    if (question.evidence === 'certification' && !spec.cert) value = 'no';
    if (question.evidence === 'insurance' && !spec.ins) value = 'no';
    if (question.evidence === 'pentest' && !spec.pen) value = value === 'yes' ? 'partial' : value;
    const forced = q.set?.[question.id];
    if (forced) value = forced;
    const answer: Answer = { value };
    if (question.evidence === 'document' && (value === 'yes' || value === 'partial')) {
      answer.documentOn = docRoll < p.docChance ? addDays(today, -docAge) : null;
    }
    out[question.id] = answer;
  });
  return out;
}

export function buildVendor(spec: Spec, today: string): Vendor {
  const d = (n: number) => addDays(today, n);
  const [start, renews, autoRenew, noticeDays, value] = spec.contract;
  const reviews = (spec.reviews ?? [])
    .map(([offset, outcome, reviewer, note]) => ({ date: d(offset), outcome, reviewer, note }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const b = spec.baa;
  return {
    id: spec.id,
    name: spec.name,
    service: spec.service,
    category: spec.category,
    status: spec.status ?? 'active',
    owner: spec.owner,
    website: spec.web,
    dataTypes: [...spec.data],
    phi: spec.phi
      ? {
          functions: [...spec.phi.f],
          persistentStorage: spec.phi.store,
          encryptedNoKey: spec.phi.enc ?? false,
          exception: spec.phi.ex ?? null,
          volume: spec.phi.vol,
          sources: [...spec.phi.src],
        }
      : null,
    access: spec.access,
    criticality: spec.crit,
    contract: {
      startedOn: d(start),
      renewsOn: renews === null ? null : d(renews),
      autoRenew,
      noticeDays,
      annualValueUsd: value,
    },
    baa: {
      status: b?.status ?? 'none',
      requestedOn:
        b?.requested !== undefined ? d(b.requested) : b?.signed !== undefined ? d(b.signed - 21) : null,
      signedOn: b?.signed !== undefined ? d(b.signed) : null,
      expiresOn: b?.expires === undefined || b.expires === null ? null : d(b.expires),
      breachNoticeDays: b?.notice ?? null,
      clauses: clausesFor(b?.clauses),
    },
    evidence: {
      soc2: spec.soc2 ? { type: spec.soc2[0], periodEnd: d(spec.soc2[1]), exceptions: spec.soc2[2] } : null,
      pentest: spec.pen ? { performedOn: d(spec.pen[0]), openHighFindings: spec.pen[1] } : null,
      insurance: spec.ins ? { expiresOn: d(spec.ins[0]), coverageUsd: spec.ins[1] } : null,
      certification: spec.cert ? { name: spec.cert[0], expiresOn: d(spec.cert[1]) } : null,
    },
    questionnaire: {
      sentOn: spec.q ? addDays(reviews[0] ? addDays(reviews[0].date, -12) : d(-5), -18) : null,
      receivedOn: spec.q ? (reviews[0] ? addDays(reviews[0].date, -12) : d(-5)) : null,
      answers: answersFor(spec, today),
    },
    reviews,
    offboarding: spec.offboarding
      ? {
          startedOn: d(spec.offboarding.started),
          reason: spec.offboarding.reason,
          steps: Object.fromEntries(
            spec.offboarding.done.map(([id, off, by]) => [id, { doneOn: d(off), by }]),
          ),
          completedOn: spec.offboarding.completed !== undefined ? d(spec.offboarding.completed) : null,
        }
      : null,
  };
}

export function seedVendors(today: string): Vendor[] {
  return SPECS.map((s) => buildVendor(s, today));
}

/** A starting activity log built from the seeded records, newest first. */
export function seedActivity(vendors: readonly Vendor[]): ActivityEvent[] {
  const events: Omit<ActivityEvent, 'seq'>[] = [];
  for (const v of vendors) {
    for (const r of v.reviews) {
      events.push({
        at: `${r.date}T15:00:00.000Z`,
        vendorId: v.id,
        actor: r.reviewer,
        action: 'review.recorded',
        detail: `${r.outcome === 'approved' ? 'Approved' : r.outcome === 'rejected' ? 'Rejected' : 'Approved with conditions'}. ${r.note}`,
      });
    }
    if (v.baa.requestedOn && v.baa.status !== 'none') {
      events.push({
        at: `${v.baa.requestedOn}T10:00:00.000Z`,
        vendorId: v.id,
        actor: PEOPLE.tomas,
        action: 'baa.requested',
        detail: 'BAA sent to the vendor for signature.',
      });
    }
    if (v.baa.signedOn) {
      events.push({
        at: `${v.baa.signedOn}T11:00:00.000Z`,
        vendorId: v.id,
        actor: PEOPLE.tomas,
        action: 'baa.signed',
        detail: v.baa.expiresOn
          ? `Signed BAA on file, expires ${v.baa.expiresOn}.`
          : 'Signed BAA on file, evergreen.',
      });
    }
    if (v.offboarding) {
      events.push({
        at: `${v.offboarding.startedOn}T09:00:00.000Z`,
        vendorId: v.id,
        actor: PEOPLE.hassan,
        action: 'offboarding.started',
        detail: v.offboarding.reason,
      });
      for (const [id, s] of Object.entries(v.offboarding.steps)) {
        if (!s) continue;
        events.push({
          at: `${s.doneOn}T13:00:00.000Z`,
          vendorId: v.id,
          actor: s.by,
          action: 'offboarding.step',
          detail: id,
        });
      }
      if (v.offboarding.completedOn) {
        events.push({
          at: `${v.offboarding.completedOn}T16:00:00.000Z`,
          vendorId: v.id,
          actor: PEOPLE.hassan,
          action: 'offboarding.completed',
          detail: 'All offboarding steps done.',
        });
      }
    }
  }
  return events
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.vendorId.localeCompare(b.vendorId)))
    .map((e, i) => ({ ...e, seq: i + 1 }));
}
