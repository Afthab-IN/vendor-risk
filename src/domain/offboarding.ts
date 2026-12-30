/**
 * Offboarding a vendor: the steps that close a relationship safely.
 *
 * Every vendor loses its access and integrations, has its contract ended and comes off the data-flow
 * map. A vendor that held PHI under a BAA must also return or destroy it (164.504(e)(2)(ii)(J)), prove it
 * with a certificate, and confirm its subcontractors did the same. The BAA and evidence are kept for six
 * years from the end of the relationship (164.316(b)(2)(i), 164.530(j)(2)).
 */
import { addYears } from './dates';
import type { Result } from './baa';
import type { OffboardStepId, Offboarding, Vendor } from './types';

export const RETENTION_YEARS = 6;

export interface OffboardStep {
  id: OffboardStepId;
  label: string;
  detail: string;
  /** Steps that must be done first. */
  after: OffboardStepId[];
  phiOnly: boolean;
}

export const OFFBOARD_STEPS: readonly OffboardStep[] = [
  {
    id: 'revoke-access',
    label: 'Revoke accounts, SSO and API keys',
    detail: 'Disable vendor logins, service accounts, VPN profiles and API credentials.',
    after: [],
    phiOnly: false,
  },
  {
    id: 'disable-integrations',
    label: 'Turn off integrations and data feeds',
    detail: 'Stop interfaces, SFTP drops and scheduled exports so no new data reaches the vendor.',
    after: ['revoke-access'],
    phiOnly: false,
  },
  {
    id: 'return-or-destroy-phi',
    label: 'Return or destroy all PHI',
    detail: 'Per the BAA, the vendor returns or destroys every copy, including backups.',
    after: ['disable-integrations'],
    phiOnly: true,
  },
  {
    id: 'destruction-certificate',
    label: 'Certificate of destruction received',
    detail: 'Signed certificate naming the data, the method and the date.',
    after: ['return-or-destroy-phi'],
    phiOnly: true,
  },
  {
    id: 'subcontractor-destruction',
    label: 'Subcontractors confirm destruction',
    detail: 'The vendor confirms its subcontractors returned or destroyed PHI too.',
    after: ['return-or-destroy-phi'],
    phiOnly: true,
  },
  {
    id: 'terminate-contract',
    label: 'Contract terminated and final invoice settled',
    detail: 'Written notice sent, auto-renewal stopped, final invoice paid or disputed.',
    after: [],
    phiOnly: false,
  },
  {
    id: 'update-data-map',
    label: 'Removed from the data-flow map and register',
    detail: 'The vendor no longer appears as receiving Cedarline data.',
    after: ['disable-integrations'],
    phiOnly: false,
  },
  {
    id: 'retain-records',
    label: 'Records archived for six years',
    detail: 'BAA, questionnaire, evidence and this checklist filed for six years.',
    after: [],
    phiOnly: false,
  },
];

/** Steps that apply to this vendor. PHI steps apply when a BAA was required. */
export function stepsFor(baaRequired: boolean): OffboardStep[] {
  return OFFBOARD_STEPS.filter((s) => baaRequired || !s.phiOnly);
}

export function startOffboarding(v: Vendor, on: string, reason: string): Result<Vendor> {
  if (v.status === 'offboarding') return { ok: false, error: 'Offboarding has already started.' };
  if (v.status === 'offboarded') return { ok: false, error: 'This vendor has already been offboarded.' };
  if (!reason.trim()) return { ok: false, error: 'Give a reason for ending the relationship.' };
  const offboarding: Offboarding = { startedOn: on, reason: reason.trim(), steps: {}, completedOn: null };
  return { ok: true, value: { ...v, status: 'offboarding', offboarding } };
}

export function completeOffboardStep(
  v: Vendor,
  stepId: OffboardStepId,
  on: string,
  by: string,
  baaRequired: boolean,
  note?: string,
): Result<Vendor> {
  const ob = v.offboarding;
  if (v.status !== 'offboarding' || !ob) return { ok: false, error: 'Start offboarding first.' };
  const step = stepsFor(baaRequired).find((s) => s.id === stepId);
  if (!step) return { ok: false, error: 'That step does not apply to this vendor.' };
  if (ob.steps[stepId]) return { ok: false, error: 'That step is already done.' };
  const waiting = step.after.filter((id) => !ob.steps[id]);
  if (waiting.length > 0) {
    const names = waiting.map((id) => OFFBOARD_STEPS.find((s) => s.id === id)?.label ?? id);
    return { ok: false, error: `Finish first: ${names.join('; ')}.` };
  }
  return {
    ok: true,
    value: {
      ...v,
      offboarding: { ...ob, steps: { ...ob.steps, [stepId]: { doneOn: on, by, ...(note ? { note } : {}) } } },
    },
  };
}

export interface OffboardProgress {
  done: number;
  total: number;
  remaining: OffboardStep[];
  /** Steps whose prerequisites are complete and that are not done yet. */
  ready: OffboardStep[];
  canFinish: boolean;
}

export function offboardProgress(v: Vendor, baaRequired: boolean): OffboardProgress {
  const steps = stepsFor(baaRequired);
  const done = v.offboarding?.steps ?? {};
  const remaining = steps.filter((s) => !done[s.id]);
  return {
    done: steps.length - remaining.length,
    total: steps.length,
    remaining,
    ready: remaining.filter((s) => s.after.every((id) => done[id])),
    canFinish: remaining.length === 0,
  };
}

export function finishOffboarding(v: Vendor, on: string, baaRequired: boolean): Result<Vendor> {
  if (v.status !== 'offboarding' || !v.offboarding) return { ok: false, error: 'Start offboarding first.' };
  const p = offboardProgress(v, baaRequired);
  if (!p.canFinish)
    return {
      ok: false,
      error: `${p.remaining.length} step${p.remaining.length === 1 ? '' : 's'} still open.`,
    };
  return {
    ok: true,
    value: { ...v, status: 'offboarded', offboarding: { ...v.offboarding, completedOn: on } },
  };
}

/** Date the archived records can be destroyed. */
export function retainUntil(v: Vendor): string | null {
  const done = v.offboarding?.completedOn;
  return done ? addYears(done, RETENTION_YEARS) : null;
}
