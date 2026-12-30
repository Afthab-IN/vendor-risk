import { Printer } from '@phosphor-icons/react';
import { headline, LEVELS, TIERS } from '../domain/assess';
import { boardActions } from '../domain/board';
import { RESIDUAL_LABEL } from '../domain/residual';
import { TIER_NAME } from '../domain/tiering';
import { BaaTag, DateText, ResidualTag, Section, Stat, TierPips } from '../components/ui';
import { alertWhen } from '../lib/alerts';
import { longDate, quarterLabel, usd } from '../lib/format';
import { useStore } from '../state/store';

export default function Board() {
  const { portfolio: p, today } = useStore();
  const h = headline(p);
  const actions = boardActions(p);
  const covered = p.baaRequired.filter((a) => !a.baa.gap).length;

  return (
    <article className="report" aria-labelledby="board-title">
      <header className="page-head">
        <div className="page-head-row">
          <div>
            <p className="kicker">Board summary, {quarterLabel(today)}</p>
            <h1 id="board-title" className="page-title">
              Third-party risk at Cedarline Health
            </h1>
            <p className="byline">
              Prepared {longDate(today)} by the IT and compliance team for the Board Audit and Compliance
              Committee.
            </p>
          </div>
          <button type="button" className="btn no-print" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" />
            Print or save as PDF
          </button>
        </div>
      </header>

      <Section id="summary" title={h.title}>
        <p className="prose">{h.deck}</p>
        <dl className="report-figures">
          <Stat value={p.vendorCount} label="Vendors" note={`${usd(p.annualSpendUsd)} a year`} />
          <Stat value={`${covered}/${p.baaRequired.length}`} label="Required BAAs in place" />
          <Stat value={p.byResidual.critical + p.byResidual.high} label="High or critical residual" />
          <Stat value={p.overdue.length} label="Reviews overdue" />
        </dl>
      </Section>

      <Section id="actions" title="Actions for the committee">
        {actions.length ? (
          <ol className="actions-list">
            {actions.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
        ) : (
          <p className="prose">No actions needed this quarter.</p>
        )}
      </Section>

      <Section id="distribution" title="Risk across the portfolio">
        <div className="split">
          <div className="table-wrap">
            <table>
              <caption>Vendors by inherent tier, before controls.</caption>
              <thead>
                <tr>
                  <th scope="col">Inherent tier</th>
                  <th scope="col" className="num">
                    Vendors
                  </th>
                </tr>
              </thead>
              <tbody>
                {TIERS.map((t) => (
                  <tr key={t}>
                    <td>
                      <TierPips tier={t} label={false} /> Tier {t}, {TIER_NAME[t].toLowerCase()}
                    </td>
                    <td className="num">{p.byTier[t]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-wrap">
            <table>
              <caption>Vendors by residual risk, after controls.</caption>
              <thead>
                <tr>
                  <th scope="col">Residual risk</th>
                  <th scope="col" className="num">
                    Vendors
                  </th>
                </tr>
              </thead>
              <tbody>
                {LEVELS.map((l) => (
                  <tr key={l}>
                    <td>
                      <ResidualTag level={l} />
                    </td>
                    <td className="num" aria-label={`${RESIDUAL_LABEL[l]}: ${p.byResidual[l]}`}>
                      {p.byResidual[l]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      <Section id="top-risks" title="Highest residual risks">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Vendor</th>
                <th scope="col">Tier</th>
                <th scope="col">Residual</th>
                <th scope="col">BAA</th>
                <th scope="col">Owner</th>
              </tr>
            </thead>
            <tbody>
              {p.topResidual.map((a) => (
                <tr key={a.vendor.id}>
                  <td>
                    {a.vendor.name}
                    <span className="cell-sub">{a.vendor.service}</span>
                  </td>
                  <td>{a.inherent.tier}</td>
                  <td>
                    <ResidualTag level={a.residual.level} />
                  </td>
                  <td>
                    <BaaTag position={a.baa.position} />
                  </td>
                  <td>{a.vendor.owner}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="dates" title="Dates in the next 90 days">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Vendor</th>
                <th scope="col">What</th>
                <th scope="col">Date</th>
              </tr>
            </thead>
            <tbody>
              {p.alerts.map((al) => (
                <tr key={`${al.vendorId}-${al.kind}`}>
                  <td>{al.vendorName}</td>
                  <td>{alertWhen(al)}</td>
                  <td>
                    <DateText date={al.date} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <p className="byline">
        Method: inherent risk from data sensitivity, access and criticality; controls from a 30-question
        questionnaire weighted by evidence; residual risk is inherent risk reduced by up to 70% for strong
        controls. All data is fictional.
      </p>
    </article>
  );
}
