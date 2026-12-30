import { describe, expect, it } from 'vitest';
import {
  completeOffboardStep,
  finishOffboarding,
  offboardProgress,
  OFFBOARD_STEPS,
  retainUntil,
  startOffboarding,
  stepsFor,
} from './offboarding';
import { makeVendor, phiVendor, TODAY } from './testkit';
import type { OffboardStepId, Vendor } from './types';

const ok = <T>(r: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

function runAll(v: Vendor, ids: OffboardStepId[], baaRequired: boolean): Vendor {
  return ids.reduce((acc, id) => ok(completeOffboardStep(acc, id, TODAY, 'Kwame Mensah', baaRequired)), v);
}

describe('offboarding steps', () => {
  it('adds the PHI return, destruction certificate and subcontractor steps only when a BAA applied', () => {
    expect(stepsFor(false).map((s) => s.id)).toEqual([
      'revoke-access',
      'disable-integrations',
      'terminate-contract',
      'update-data-map',
      'retain-records',
    ]);
    expect(stepsFor(true)).toHaveLength(OFFBOARD_STEPS.length);
  });

  it('needs a reason to start, and cannot start twice', () => {
    expect(startOffboarding(makeVendor(), TODAY, '  ').ok).toBe(false);
    const v = ok(startOffboarding(makeVendor(), TODAY, 'Contract ended'));
    expect(v).toMatchObject({ status: 'offboarding', offboarding: { startedOn: TODAY, completedOn: null } });
    expect(startOffboarding(v, TODAY, 'again').ok).toBe(false);
    expect(startOffboarding(makeVendor({ status: 'offboarded' }), TODAY, 'x').ok).toBe(false);
  });

  it('enforces order: no destruction certificate before PHI is returned or destroyed', () => {
    const v = ok(startOffboarding(phiVendor(), TODAY, 'Replaced'));
    const r = completeOffboardStep(v, 'destruction-certificate', TODAY, 'Tomás Herrera', true);
    expect(r).toEqual({ ok: false, error: 'Finish first: Return or destroy all PHI.' });
    const blocked = completeOffboardStep(v, 'return-or-destroy-phi', TODAY, 'Tomás Herrera', true);
    expect(blocked.ok).toBe(false);
  });

  it('rejects steps that do not apply, repeats, and work before offboarding starts', () => {
    const v = ok(startOffboarding(makeVendor(), TODAY, 'Done'));
    expect(completeOffboardStep(v, 'return-or-destroy-phi', TODAY, 'x', false).ok).toBe(false);
    const once = ok(completeOffboardStep(v, 'revoke-access', TODAY, 'x', false));
    expect(completeOffboardStep(once, 'revoke-access', TODAY, 'x', false).ok).toBe(false);
    expect(completeOffboardStep(makeVendor(), 'revoke-access', TODAY, 'x', false).ok).toBe(false);
  });

  it('tracks progress and which steps are ready to do next', () => {
    let v = ok(startOffboarding(phiVendor(), TODAY, 'Replaced'));
    expect(offboardProgress(v, true).ready.map((s) => s.id)).toEqual([
      'revoke-access',
      'terminate-contract',
      'retain-records',
    ]);
    v = runAll(v, ['revoke-access', 'disable-integrations'], true);
    const p = offboardProgress(v, true);
    expect(p).toMatchObject({ done: 2, total: 8, canFinish: false });
    expect(p.ready.map((s) => s.id)).toContain('return-or-destroy-phi');
  });

  it('only finishes once every applicable step is done, then keeps records for six years', () => {
    let v = ok(startOffboarding(phiVendor(), '2026-06-01', 'Replaced'));
    expect(finishOffboarding(v, TODAY, true)).toEqual({ ok: false, error: '8 steps still open.' });
    v = runAll(
      v,
      [
        'revoke-access',
        'disable-integrations',
        'return-or-destroy-phi',
        'destruction-certificate',
        'subcontractor-destruction',
        'terminate-contract',
        'update-data-map',
      ],
      true,
    );
    expect(finishOffboarding(v, TODAY, true)).toEqual({ ok: false, error: '1 step still open.' });
    v = runAll(v, ['retain-records'], true);
    const done = ok(finishOffboarding(v, TODAY, true));
    expect(done.status).toBe('offboarded');
    expect(retainUntil(done)).toBe('2032-06-15');
    expect(retainUntil(v)).toBeNull();
  });
});
