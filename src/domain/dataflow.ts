/**
 * The PHI data-flow map: which Cedarline systems send patient data to which vendors, grouped by whether
 * a BAA covers the flow. Layout is computed here (not in the view) so it can be tested.
 */
import type { Assessment } from './assess';
import type { SystemId } from './types';

export const SYSTEMS: readonly { id: SystemId; label: string; detail: string }[] = [
  { id: 'ehr', label: 'ChartWell EHR', detail: 'Charts, orders, results' },
  { id: 'billing', label: 'Billing and claims', detail: 'Charges, claims, statements' },
  { id: 'clinics', label: 'Clinic front desks', detail: 'Scheduling, intake, consent' },
  { id: 'phones', label: 'Phones and fax', detail: 'Calls, voicemail, faxes' },
  { id: 'email', label: 'Email and files', detail: 'Mailboxes, shared drives' },
  { id: 'paper', label: 'Paper records', detail: 'Charts, forms, mail' },
];

export type FlowGroup = 'covered' | 'gap' | 'exempt';

export const GROUP_LABEL: Record<FlowGroup, string> = {
  covered: 'Covered by a signed BAA',
  gap: 'PHI flowing without a current BAA',
  exempt: 'No BAA needed (conduit or exception)',
};

export interface FlowNode {
  id: string;
  label: string;
  x: number;
  y: number;
}
export interface VendorNode extends FlowNode {
  group: FlowGroup;
  /** The conduit exception, drawn with a dashed line. */
  conduit: boolean;
  offboarding: boolean;
  note: string;
}
export interface FlowEdge {
  from: SystemId;
  to: string;
  group: FlowGroup;
  conduit: boolean;
}
export interface FlowMap {
  width: number;
  height: number;
  systems: (FlowNode & { id: SystemId; detail: string })[];
  groups: { group: FlowGroup; label: string; y: number; count: number }[];
  vendors: VendorNode[];
  edges: FlowEdge[];
}

export const LAYOUT = { width: 980, top: 40, row: 30, groupGap: 54, systemX: 40, vendorX: 600 };

export function flowGroup(a: Assessment): FlowGroup {
  if (a.baa.gap) return 'gap';
  if (!a.baa.requirement.required) return 'exempt';
  return 'covered';
}

export function buildFlowMap(assessments: readonly Assessment[]): FlowMap {
  const phi = assessments.filter(
    (a) => a.vendor.status !== 'offboarded' && a.vendor.dataTypes.includes('phi'),
  );
  const order: FlowGroup[] = ['gap', 'covered', 'exempt'];
  const vendors: VendorNode[] = [];
  const groups: FlowMap['groups'] = [];
  let y = LAYOUT.top;
  for (const group of order) {
    const members = phi
      .filter((a) => flowGroup(a) === group)
      .sort((a, b) => a.vendor.name.localeCompare(b.vendor.name));
    if (members.length === 0) continue;
    groups.push({ group, label: GROUP_LABEL[group], y, count: members.length });
    y += LAYOUT.row;
    for (const a of members) {
      vendors.push({
        id: a.vendor.id,
        label: a.vendor.name,
        x: LAYOUT.vendorX,
        y,
        group,
        conduit: a.baa.requirement.basis === 'conduit',
        offboarding: a.vendor.status === 'offboarding',
        note:
          group === 'gap'
            ? a.baa.position === 'expired'
              ? 'BAA expired'
              : a.baa.position === 'requested'
                ? 'BAA requested, not signed'
                : 'No BAA'
            : group === 'exempt'
              ? a.baa.requirement.basis === 'conduit'
                ? 'Conduit'
                : 'Exception'
              : a.baa.position === 'clause-gaps'
                ? 'Signed, clauses missing'
                : 'Signed',
      });
      y += LAYOUT.row;
    }
    y += LAYOUT.groupGap - LAYOUT.row;
  }
  const bottom = Math.max(y, LAYOUT.top + SYSTEMS.length * 70);
  const span = bottom - LAYOUT.top - 40;
  const step = SYSTEMS.length > 1 ? span / (SYSTEMS.length - 1) : 0;
  const systems = SYSTEMS.map((s, i) => ({
    ...s,
    x: LAYOUT.systemX,
    y: Math.round(LAYOUT.top + 20 + i * step),
  }));

  const byId = new Map(phi.map((a) => [a.vendor.id, a]));
  const edges: FlowEdge[] = [];
  for (const node of vendors) {
    const a = byId.get(node.id);
    const sources = a?.vendor.phi?.sources ?? [];
    for (const from of sources.length > 0 ? sources : (['ehr'] as SystemId[])) {
      edges.push({ from, to: node.id, group: node.group, conduit: node.conduit });
    }
  }
  return { width: LAYOUT.width, height: bottom + 10, systems, groups, vendors, edges };
}
