import { Link } from 'react-router-dom';
import { TIERS } from '../domain/assess';
import { TIER_CADENCE_MONTHS } from '../domain/cadence';
import { addMonths } from '../domain/dates';
import { offboardProgress } from '../domain/offboarding';
import { TIER_NAME } from '../domain/tiering';
import { DateText, Empty, ReviewText, Section, TierPips, VendorLink } from '../components/ui';
import { alertWhen } from '../lib/alerts';
import { monthYear } from '../lib/format';
import { useStore } from '../state/store';

const BANDS = [
  { key: 'lapsed', label: 'Lapsed' },
  { key: '30', label: 'Within 30 days' },
  { key: '60', label: '31 to 60 days' },
  { key: '90', label: '61 to 90 days' },
] as const;

export default function Calendar() {
  const { portfolio: p, today } = useStore();
  const horizon = addMonths(today, 6);
  const upcoming = p.live
    .filter((a) => a.review.state === 'scheduled' && a.review.nextDueOn && a.review.nextDueOn <= horizon)
    .sort((a, b) => (a.review.nextDueOn ?? '').localeCompare(b.review.nextDueOn ?? ''));
  const byMonth = new Map<string, typeof upcoming>();
  for (const a of upcoming) {
    const key = monthYear(a.review.nextDueOn ?? today);
    byMonth.set(key, [...(byMonth.get(key) ?? []), a]);
  }

  return (
    <>
      <header className="page-head">
        <p className="kicker">Cadence and deadlines</p>
        <h1 className="page-title">Reviews and renewals</h1>
        <p className="deck">
          {p.overdue.length} reviews overdue, {p.dueSoon.length} due within 30 days, and {p.alerts.length}{' '}
          contract, BAA, report and insurance dates in the next 90 days.
        </p>
      </header>

      <div className="split section">
        <section aria-labelledby="overdue-title">
          <h2 id="overdue-title" className="col-title">
            Overdue and due soon
          </h2>
          {p.overdue.length + p.dueSoon.length === 0 ? (
            <Empty>Every review is on schedule.</Empty>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Vendor</th>
                    <th scope="col">Tier</th>
                    <th scope="col">Every</th>
                    <th scope="col">Last review</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {[...p.overdue, ...p.dueSoon].map((a) => (
                    <tr key={a.vendor.id}>
                      <td>
                        <VendorLink a={a} />
                      </td>
                      <td>
                        <TierPips tier={a.inherent.tier} label={false} /> {a.inherent.tier}
                      </td>
                      <td>{a.review.months} mo</td>
                      <td>
                        <DateText date={a.review.lastReviewedOn} fallback="Never" />
                      </td>
                      <td>
                        <ReviewText review={a.review} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <aside className="explainer" aria-labelledby="cadence-title">
          <h2 id="cadence-title">How often each tier is reviewed</h2>
          <table className="cadence-table">
            <thead>
              <tr>
                <th scope="col">Tier</th>
                <th scope="col">Every</th>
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
                  <td>{TIER_CADENCE_MONTHS[t]} months</td>
                  <td className="num">{p.byTier[t]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            A vendor whose residual risk is High or Critical is reviewed every 6 months whatever its tier. A
            vendor never reviewed is due from the day its contract started.
          </p>
        </aside>
      </div>

      <Section id="next-six" title="The next six months">
        {byMonth.size === 0 ? (
          <Empty>No scheduled reviews in the next six months.</Empty>
        ) : (
          <div className="months">
            {[...byMonth.entries()].map(([month, list]) => (
              <div key={month} className="month">
                <h3>{month}</h3>
                <ul>
                  {list.map((a) => (
                    <li key={a.vendor.id}>
                      <VendorLink a={a} />
                      <DateText date={a.review.nextDueOn} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section
        id="renewals"
        title="Renewal alerts"
        lede="Contract notice deadlines, BAA expiries, SOC 2 reports going stale and insurance certificates."
      >
        {p.alerts.length === 0 ? (
          <Empty>Nothing needs action in the next 90 days.</Empty>
        ) : (
          <div className="months">
            {BANDS.map((b) => {
              const list = p.alerts.filter((x) => x.band === b.key);
              if (list.length === 0) return null;
              return (
                <div key={b.key} className="month">
                  <h3>
                    {b.label} <span className="muted">({list.length})</span>
                  </h3>
                  <ul className="brief-list">
                    {list.map((al) => (
                      <li key={`${al.vendorId}-${al.kind}`}>
                        <span className="when">{alertWhen(al)}</span>
                        <Link to={`/vendors/${al.vendorId}`} className="vendor-link">
                          {al.vendorName}
                        </Link>
                        <p>{al.message}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section id="offboarding" title="Offboarding in progress">
        {p.offboarding.length === 0 ? (
          <Empty>No vendor is being offboarded.</Empty>
        ) : (
          <ul className="story-list">
            {p.offboarding.map((a) => {
              const pr = offboardProgress(a.vendor, a.baa.requirement.required);
              return (
                <li key={a.vendor.id}>
                  <div className="story-head">
                    <h3 className="story-title">
                      <Link to={`/vendors/${a.vendor.id}#offboarding`}>{a.vendor.name}</Link>
                    </h3>
                    <span className="tag res-medium">
                      {pr.done} of {pr.total} steps
                    </span>
                  </div>
                  <p className="story-text">
                    {a.vendor.offboarding?.reason} Next:{' '}
                    {pr.ready.map((s) => s.label.toLowerCase()).join('; ') || 'close the relationship'}.
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </>
  );
}
