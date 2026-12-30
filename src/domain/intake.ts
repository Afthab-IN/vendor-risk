/** New vendor intake: validation and the starting record. */
import { isIsoDate } from './dates';
import type {
  AccessLevel,
  Category,
  Criticality,
  DataType,
  PhiException,
  PhiFunction,
  PhiVolume,
  SystemId,
  Vendor,
} from './types';

export interface IntakeInput {
  name: string;
  service: string;
  category: Category;
  owner: string;
  website: string;
  dataTypes: DataType[];
  phiFunctions: PhiFunction[];
  persistentStorage: boolean;
  exception: PhiException | null;
  volume: PhiVolume;
  sources: SystemId[];
  access: AccessLevel;
  criticality: Criticality;
  startedOn: string;
  renewsOn: string;
  autoRenew: boolean;
  noticeDays: number;
  annualValueUsd: number;
}

export type IntakeErrors = Partial<Record<keyof IntakeInput, string>>;

export function validateIntake(input: IntakeInput, existingNames: readonly string[]): IntakeErrors {
  const e: IntakeErrors = {};
  const name = input.name.trim();
  if (name.length < 2) e.name = 'Enter the vendor’s name.';
  else if (existingNames.some((n) => n.trim().toLowerCase() === name.toLowerCase()))
    e.name = 'A vendor with this name is already in the register.';
  if (input.service.trim().length < 3) e.service = 'Describe the service in a few words.';
  if (input.owner.trim().length < 2) e.owner = 'Name the Cedarline owner.';
  const phi = input.dataTypes.includes('phi');
  if (phi && !input.exception && input.phiFunctions.length === 0)
    e.phiFunctions = 'Say what the vendor does with PHI, or pick the exception that applies.';
  if (phi && !input.exception && input.sources.length === 0)
    e.sources = 'Pick at least one source of the PHI.';
  if (!isIsoDate(input.startedOn)) e.startedOn = 'Enter the contract start date.';
  if (input.renewsOn) {
    if (!isIsoDate(input.renewsOn)) e.renewsOn = 'Enter a valid date or leave it blank.';
    else if (isIsoDate(input.startedOn) && input.renewsOn <= input.startedOn)
      e.renewsOn = 'The term must end after it starts.';
  } else if (input.autoRenew) e.renewsOn = 'An auto-renewing contract needs a term end date.';
  if (!Number.isInteger(input.noticeDays) || input.noticeDays < 0 || input.noticeDays > 365)
    e.noticeDays = 'Notice must be 0 to 365 days.';
  if (!Number.isFinite(input.annualValueUsd) || input.annualValueUsd < 0)
    e.annualValueUsd = 'Enter a value of 0 or more.';
  return e;
}

export function nextVendorId(existing: readonly string[]): string {
  const max = existing.reduce((m, id) => Math.max(m, Number(id.replace(/\D/g, '')) || 0), 0);
  return `V-${String(max + 1).padStart(3, '0')}`;
}

export function createVendor(input: IntakeInput, id: string): Vendor {
  const phi = input.dataTypes.includes('phi');
  return {
    id,
    name: input.name.trim(),
    service: input.service.trim(),
    category: input.category,
    status: 'onboarding',
    owner: input.owner.trim(),
    website: input.website.trim(),
    dataTypes: [...input.dataTypes],
    phi: phi
      ? {
          functions: input.exception ? [] : [...input.phiFunctions],
          persistentStorage: !input.exception && input.persistentStorage,
          encryptedNoKey: false,
          exception: input.exception,
          volume: input.volume,
          sources: [...input.sources],
        }
      : null,
    access: input.access,
    criticality: input.criticality,
    contract: {
      startedOn: input.startedOn,
      renewsOn: input.renewsOn || null,
      autoRenew: input.autoRenew,
      noticeDays: input.noticeDays,
      annualValueUsd: Math.round(input.annualValueUsd),
    },
    baa: {
      status: 'none',
      requestedOn: null,
      signedOn: null,
      expiresOn: null,
      breachNoticeDays: null,
      clauses: {},
    },
    evidence: { soc2: null, pentest: null, insurance: null, certification: null },
    questionnaire: { sentOn: null, receivedOn: null, answers: {} },
    reviews: [],
    offboarding: null,
  };
}
