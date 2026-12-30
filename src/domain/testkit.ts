/** Builders for unit tests. Not used by the app. */
import type { Vendor } from './types';

export const TODAY = '2026-06-15';

export function makeVendor(overrides: Partial<Vendor> = {}): Vendor {
  return {
    id: 'V-900',
    name: 'Test Vendor',
    service: 'Testing',
    category: 'IT and security',
    status: 'active',
    owner: 'Lena Fischer',
    website: 'test.example',
    dataTypes: [],
    phi: null,
    access: 'none',
    criticality: 'low',
    contract: {
      startedOn: '2024-01-01',
      renewsOn: null,
      autoRenew: false,
      noticeDays: 0,
      annualValueUsd: 1000,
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
    ...overrides,
  };
}

/** A vendor that creates, receives, maintains and transmits PHI and stores it. */
export function phiVendor(overrides: Partial<Vendor> = {}): Vendor {
  return makeVendor({
    dataTypes: ['phi'],
    phi: {
      functions: ['creates', 'receives', 'maintains', 'transmits'],
      persistentStorage: true,
      encryptedNoKey: false,
      exception: null,
      volume: 'moderate',
      sources: ['ehr'],
    },
    ...overrides,
  });
}
