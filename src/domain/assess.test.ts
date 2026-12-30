import { describe, expect, it } from 'vitest';
import { assessVendor, headline, portfolio, type Assessment } from './assess';
import { boardActions } from './board';
import { buildFlowMap, flowGroup, SYSTEMS } from './dataflow';
import { registerCsv, REGISTER_HEADER, registerRows, vendorFile } from './export';
import { QUESTION_BY_ID } from './questionnaire';
import { seedActivity, seedVendors } from './seed';

const TODAY = '2026-12-30';
const vendors = seedVendors(TODAY);
const all = vendors.map((v) => assessVendor(v, TODAY));
const byName = (name: string): Assessment => {
  const a = all.find((x) => x.vendor.name === name);
  if (!a) throw new Error(`no ${name}`);
  return a;
};

describe('seed', () => {
  it('has 42 fictional vendors with unique ids and names on .example domains', () => {
    expect(vendors).toHaveLength(42);
    expect(new Set(vendors.map((v) => v.id)).size).toBe(42);
    expect(new Set(vendors.map((v) => v.name)).size).toBe(42);
    for (const v of vendors) expect(v.website).toMatch(/\.example$/);
  });

  it('is deterministic for the same anchor date and moves with the anchor', () => {
    expect(seedVendors(TODAY)).toEqual(vendors);
    const later = seedVendors('2027-01-30');
    expect(later[0]?.contract.renewsOn).not.toBe(vendors[0]?.contract.renewsOn);
    const values = (vs: typeof vendors) =>
      vs.map((v) => Object.values(v.questionnaire.answers).map((a) => a?.value));
    expect(values(later)).toEqual(values(vendors));
  });

  it('only answers questions that exist, and dates documents in the past', () => {
    for (const v of vendors) {
      for (const [id, ans] of Object.entries(v.questionnaire.answers)) {
        expect(QUESTION_BY_ID.has(id)).toBe(true);
        if (ans?.documentOn) expect(ans.documentOn <= TODAY).toBe(true);
      }
    }
  });

  it('gives every PHI vendor without an exception at least one source system', () => {
    for (const v of vendors.filter((x) => x.dataTypes.includes('phi') && !x.phi?.exception)) {
      expect(v.phi?.sources.length, v.name).toBeGreaterThan(0);
    }
  });

  it('builds an ordered activity log from the records', () => {
    const log = seedActivity(vendors);
    expect(log.map((e) => e.seq)).toEqual(log.map((_, i) => i + 1));
    expect([...log].sort((a, b) => (a.at < b.at ? -1 : 1)).map((e) => e.at)).toEqual(log.map((e) => e.at));
    expect(log.some((e) => e.action === 'offboarding.completed' && e.vendorId === 'V-042')).toBe(true);
  });
});

describe('seeded storylines', () => {
  it('Lumen Fax Cloud keeps a fax archive, so it is not a conduit and needs a BAA it does not have', () => {
    const a = byName('Lumen Fax Cloud');
    expect(a.baa.requirement.basis).toBe('stores-not-conduit');
    expect(a.baa.position).toBe('missing');
    expect(a.residual.level).toBe('high');
    expect(a.residual.floors.length).toBe(1);
  });

  it('Carolina Fiber and Swiftpath Courier are conduits; Pinecrest, Cascade, Meridian and Brightmop are exceptions', () => {
    expect(byName('Carolina Fiber Networks').baa.requirement.basis).toBe('conduit');
    expect(byName('Swiftpath Courier').baa.requirement.basis).toBe('conduit');
    expect(byName('Pinecrest Labs').baa.requirement.basis).toBe('treatment-provider');
    expect(byName('Cascade Clinical Staffing').baa.requirement.basis).toBe('workforce');
    expect(byName('Meridian Payments').baa.requirement.basis).toBe('financial-1179');
    expect(byName('Brightmop Facility Services')).toMatchObject({
      baa: { requirement: { basis: 'incidental' } },
      inherent: { tier: 4 },
      questionnaireRequired: false,
    });
  });

  it('Ironleaf’s BAA lapsed 12 days ago and Harborview’s old template misses subcontractor flow-down', () => {
    const iron = byName('Ironleaf Records Storage');
    expect(iron.baa).toMatchObject({ position: 'expired', daysToExpiry: -12 });
    expect(iron.alerts[0]).toMatchObject({ kind: 'baa-expiry', band: 'lapsed' });
    const harbor = byName('Harborview Shredding');
    expect(harbor.baa.position).toBe('clause-gaps');
    expect(harbor.baa.clauses.notice).toBe('non-compliant');
    expect(harbor.baa.clauses.missingRegulatory.map((c) => c.id)).toEqual([
      'subcontractors',
      'cover-obligations',
    ]);
  });

  it('Vaultline holds only encrypted backups but still needs its BAA', () => {
    const a = byName('Vaultline Backup');
    expect(a.baa.requirement.required).toBe(true);
    expect(a.baa.requirement.notes.join(' ')).toMatch(/encrypted/);
  });

  it('Sparrow Survey fails the MFA must-have, so its controls rate no better than weak', () => {
    const a = byName('Sparrow Survey Co');
    expect(a.controls.mustHaveFailures.map((q) => q.id)).toContain('A1');
    expect(['weak', 'poor']).toContain(a.controls.rating);
    expect(a.residual.reduction).toBeLessThanOrEqual(0.2);
  });

  it('Alder Biomedical is unreviewed, half-answered and carries critical residual risk', () => {
    const a = byName('Alder Biomedical Services');
    expect(a.review).toMatchObject({ state: 'overdue', lastReviewedOn: null });
    expect(a.controls.complete).toBe(false);
    expect(a.residual.level).toBe('critical');
  });

  it('Echo Dictation is mid-offboarding and drops out of the review schedule', () => {
    const a = byName('Echo Dictation');
    expect(a.vendor.status).toBe('offboarding');
    expect(a.review.state).toBe('not-applicable');
  });
});

describe('portfolio roll-up', () => {
  const p = portfolio(all);

  it('excludes offboarded vendors from every count', () => {
    expect(p.vendorCount).toBe(41);
    expect(p.live.some((a) => a.vendor.status === 'offboarded')).toBe(false);
    const tiers = Object.values(p.byTier).reduce((s, n) => s + n, 0);
    expect(tiers).toBe(41);
    const heat = Object.values(p.heatmap).reduce(
      (s, row) => s + Object.values(row).reduce((x, y) => x + y, 0),
      0,
    );
    expect(heat).toBe(41);
  });

  it('finds the five BAA gaps and leads the front page with them', () => {
    expect(p.baaGaps.map((a) => a.vendor.name).sort()).toEqual([
      'Alder Biomedical Services',
      'Bluefin Transcription',
      'Ironleaf Records Storage',
      'Lumen Fax Cloud',
      'Sparrow Survey Co',
    ]);
    const h = headline(p);
    expect(h.title).toBe('Five vendors handle patient data without a signed BAA');
    expect(h.deck).toMatch(
      /^Bluefin Transcription, Lumen Fax Cloud and 3 more need a business associate agreement/,
    );
  });

  it('sorts overdue reviews most overdue first and ranks top residual risks', () => {
    const days = p.overdue.map((a) => a.review.daysUntilDue ?? 0);
    expect([...days].sort((a, b) => a - b)).toEqual(days);
    expect(p.topResidual[0]?.vendor.name).toBe('Alder Biomedical Services');
  });

  it('changes the headline once the gaps are closed', () => {
    const closed = portfolio(all.filter((a) => !a.baa.gap));
    expect(headline(closed).title).toMatch(/reviews? (is|are) overdue/);
    const clean = portfolio(all.filter((a) => !a.baa.gap && a.review.state !== 'overdue'));
    expect(headline(clean).title).toBe('Every PHI vendor is under a signed BAA and every review is on time');
  });
});

describe('data-flow map', () => {
  const map = buildFlowMap(all);

  it('draws every live PHI vendor exactly once, and leaves the retired one off', () => {
    const expected = all.filter(
      (a) => a.vendor.status !== 'offboarded' && a.vendor.dataTypes.includes('phi'),
    );
    expect(map.vendors.map((n) => n.id).sort()).toEqual(expected.map((a) => a.vendor.id).sort());
    expect(map.vendors.some((n) => n.id === 'V-042')).toBe(false);
  });

  it('puts gaps first and never stacks two nodes on the same row', () => {
    expect(map.groups.map((g) => g.group)).toEqual(['gap', 'covered', 'exempt']);
    const ys = map.vendors.map((n) => n.y);
    expect(new Set(ys).size).toBe(ys.length);
    expect(map.groups.find((g) => g.group === 'gap')?.count).toBe(5);
  });

  it('only connects known systems to drawn vendors, and dashes conduits', () => {
    const systemIds = new Set(SYSTEMS.map((s) => s.id));
    const vendorIds = new Set(map.vendors.map((n) => n.id));
    for (const e of map.edges) {
      expect(systemIds.has(e.from)).toBe(true);
      expect(vendorIds.has(e.to)).toBe(true);
    }
    expect(map.edges.filter((e) => e.conduit).map((e) => e.to)).toContain('V-007');
    expect(map.height).toBeGreaterThan(Math.max(...ys(map)));
  });

  it('marks the offboarding vendor whose PHI is still out there', () => {
    expect(map.vendors.find((n) => n.id === 'V-041')).toMatchObject({ offboarding: true, group: 'covered' });
    expect(flowGroup(byName('Lumen Fax Cloud'))).toBe('gap');
  });
});

function ys(map: ReturnType<typeof buildFlowMap>): number[] {
  return [...map.vendors.map((n) => n.y), ...map.systems.map((s) => s.y)];
}

describe('exports', () => {
  it('writes one CSV row per vendor with every header column', () => {
    const rows = registerRows(all);
    expect(rows).toHaveLength(42);
    for (const r of rows) expect(r).toHaveLength(REGISTER_HEADER.length);
    const csv = registerCsv(all);
    expect(csv.split('\r\n')[0]).toBe(REGISTER_HEADER.join(','));
    expect(csv).toContain('"Elmstead & Rowe LLP"'.replace(/"/g, ''));
  });

  it('labels evergreen BAAs and leaves the questionnaire score blank when not assessed', () => {
    const chart = registerRows([byName('ChartWell Systems')])[0]!;
    expect(chart[REGISTER_HEADER.indexOf('BAA expires')]).toBe('Evergreen');
    const coffee = registerRows([byName('Fernbrook Coffee Supply')])[0]!;
    expect(coffee[REGISTER_HEADER.indexOf('Questionnaire score')]).toBe('');
    expect(coffee[REGISTER_HEADER.indexOf('Data types')]).toBe('None');
  });

  it('exports a vendor file with the BAA reasoning and citations', () => {
    const file = JSON.parse(vendorFile(byName('Lumen Fax Cloud'), TODAY)) as {
      assessment: { baa: { basis: string; citations: string[] } };
    };
    expect(file.assessment.baa.basis).toBe('stores-not-conduit');
    expect(file.assessment.baa.citations.length).toBeGreaterThan(0);
  });
});

describe('board actions', () => {
  it('asks for each BAA gap to be closed with its owner, then re-papering, then overdue Tier 1 reviews', () => {
    const actions = boardActions(portfolio(all));
    expect(actions[0]).toMatch(
      /: (sign a BAA|get the requested BAA countersigned|re-sign the lapsed BAA) within 30 days/,
    );
    expect(actions.filter((x) => x.includes('within 30 days, or stop sending it PHI'))).toHaveLength(5);
    expect(actions.some((x) => x.startsWith('Harborview Shredding: re-paper the BAA'))).toBe(true);
    expect(actions.some((x) => x.startsWith('Complete the overdue Tier 1 reviews'))).toBe(true);
    expect(actions.find((x) => x.startsWith('Ironleaf'))).toMatch(/re-sign the lapsed BAA/);
  });
});
