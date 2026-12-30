import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { buildFlowMap, GROUP_LABEL, LAYOUT, SYSTEMS } from '../domain/dataflow';
import type { SystemId } from '../domain/types';
import { BaaTag, Section } from '../components/ui';
import { useStore } from '../state/store';

const SYS_W = 230;
const SYS_H = 46;

export default function DataFlow() {
  const { assessments, byId, portfolio: p } = useStore();
  const navigate = useNavigate();
  const map = useMemo(() => buildFlowMap(assessments), [assessments]);
  const [focus, setFocus] = useState<{ kind: 'vendor' | 'system'; id: string } | null>(null);
  const sysY = new Map(map.systems.map((s) => [s.id, s.y]));
  const vendorY = new Map(map.vendors.map((v) => [v.id, v.y]));
  const x1 = LAYOUT.systemX + SYS_W;
  const x2 = LAYOUT.vendorX - 7;
  const mid = (x1 + x2) / 2;

  const lit = (from: SystemId, to: string) =>
    focus !== null &&
    ((focus.kind === 'vendor' && focus.id === to) || (focus.kind === 'system' && focus.id === from));

  return (
    <>
      <header className="page-head">
        <p className="kicker">Data-flow map</p>
        <h1 className="page-title">Where patient data goes</h1>
        <p className="deck">
          {p.phiVendors.length} vendors receive PHI from Cedarline systems. {p.baaGaps.length} of those flows
          run without a current BAA, drawn in heavy black.
        </p>
      </header>

      <figure className="figure section">
        <div className="flow-scroll">
          <svg
            className={`flow-svg ${focus ? 'has-focus' : ''}`}
            viewBox={`0 0 ${map.width} ${map.height}`}
            role="group"
            aria-labelledby="flow-caption"
          >
            {map.edges.map((e) => {
              const y1 = sysY.get(e.from) ?? 0;
              const y2 = vendorY.get(e.to) ?? 0;
              return (
                <path
                  key={`${e.from}-${e.to}`}
                  className={`flow-edge ${e.group} ${e.conduit ? 'conduit' : ''} ${lit(e.from, e.to) ? 'lit' : ''}`}
                  d={`M${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
                />
              );
            })}
            {map.systems.map((s) => (
              <g
                key={s.id}
                tabIndex={0}
                role="img"
                aria-label={`${s.label}: ${map.edges.filter((e) => e.from === s.id).length} vendor flows`}
                onMouseEnter={() => setFocus({ kind: 'system', id: s.id })}
                onMouseLeave={() => setFocus(null)}
                onFocus={() => setFocus({ kind: 'system', id: s.id })}
                onBlur={() => setFocus(null)}
              >
                <rect className="flow-sys-box" x={s.x} y={s.y - SYS_H / 2} width={SYS_W} height={SYS_H} />
                <text className="flow-sys-label" x={s.x + 14} y={s.y + 5}>
                  {s.label}
                </text>
                <text className="flow-sys-detail" x={s.x} y={s.y + SYS_H / 2 + 16}>
                  {s.detail}
                </text>
              </g>
            ))}
            {map.groups.map((g) => (
              <text key={g.group} className="flow-group-label" x={LAYOUT.vendorX - 7} y={g.y + 4}>
                {g.label} ({g.count})
              </text>
            ))}
            {map.vendors.map((n) => (
              <g key={n.id} className={`flow-vendor ${n.group}`}>
                <a
                  href={`/vendors/${n.id}`}
                  aria-label={`${n.label}: ${n.note}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(`/vendors/${n.id}`);
                  }}
                  onMouseEnter={() => setFocus({ kind: 'vendor', id: n.id })}
                  onMouseLeave={() => setFocus(null)}
                  onFocus={() => setFocus({ kind: 'vendor', id: n.id })}
                  onBlur={() => setFocus(null)}
                >
                  <circle className="flow-dot" cx={n.x} cy={n.y} r={6} />
                  <text className="flow-name" x={n.x + 16} y={n.y + 5}>
                    {n.label}
                    {n.offboarding ? ' (offboarding)' : ''}
                  </text>
                  <text className="flow-note" x={map.width - 6} y={n.y + 5} textAnchor="end">
                    {n.note}
                  </text>
                </a>
              </g>
            ))}
          </svg>
        </div>
        <ul className="legend" aria-label="Legend">
          <li>
            <svg viewBox="0 0 36 10" aria-hidden="true">
              <path className="flow-edge covered" d="M0 5 H36" />
            </svg>
            {GROUP_LABEL.covered}
          </li>
          <li>
            <svg viewBox="0 0 36 10" aria-hidden="true">
              <path className="flow-edge gap" d="M0 5 H36" />
            </svg>
            {GROUP_LABEL.gap}
          </li>
          <li>
            <svg viewBox="0 0 36 10" aria-hidden="true">
              <path className="flow-edge exempt conduit" d="M0 5 H36" />
            </svg>
            Conduit
          </li>
          <li>
            <svg viewBox="0 0 36 10" aria-hidden="true">
              <path className="flow-edge exempt" d="M0 5 H36" />
            </svg>
            Other exception
          </li>
        </ul>
        <figcaption id="flow-caption">
          <span className="figure-label">Figure 2.</span>
          Cedarline systems (left) and the vendors that receive patient data from them (right), grouped by
          whether a BAA covers the flow. Hover or tab to a system or vendor to trace its lines; select a
          vendor to open its file.
        </figcaption>
      </figure>

      <Section id="flows" title="The same flows, as a list">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Source system</th>
                <th scope="col">Vendors receiving PHI</th>
              </tr>
            </thead>
            <tbody>
              {SYSTEMS.map((s) => {
                const ids = map.edges.filter((e) => e.from === s.id).map((e) => e.to);
                return (
                  <tr key={s.id}>
                    <th scope="row">{s.label}</th>
                    <td>
                      {ids.length === 0
                        ? 'None'
                        : ids.map((id) => {
                            const a = byId.get(id);
                            if (!a) return null;
                            return (
                              <span key={id} className="cell-sub">
                                <Link to={`/vendors/${id}`}>{a.vendor.name}</Link>{' '}
                                <BaaTag position={a.baa.position} />
                              </span>
                            );
                          })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
