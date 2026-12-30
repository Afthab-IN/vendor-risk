import { Link } from 'react-router-dom';
import { headline, RATINGS, TIERS } from '../domain/assess';
import { RATING_LABEL, type ControlRating } from '../domain/questionnaire';
import { TIER_NAME } from '../domain/tiering';
import {
  BaaTag,
  ReviewText,
  ResidualTag,
  Section,
  Stat,
  TierPips,
  VendorLink,
  DateText,
} from '../components/ui';
import { alertWhen } from '../lib/alerts';
import { plural, usd } from '../lib/format';
import { useStore } from '../state/store';

function gapStory(position: string): string {
  if (position === 'missing') return 'No agreement on file while PHI is shared.';
  if (position === 'requested') return 'Agreement sent for signature, not yet countersigned.';
  return 'The agreement has lapsed.';
}

export default function FrontPage() {
  const { portfolio: p, introOpen, setIntroOpen } = useStore();
  const h = headline(p);
  const covered = p.baaRequired.filter((a) => !a.baa.gap).length;
  const heatCols: ControlRating[] = [...RATINGS, 'not-assessed'];
  const heatClass = (n: number) => (n === 0 ? '' : n >= 6 ? 'h4' : n >= 4 ? 'h3' : n >= 2 ? 'h2' : 'h1');

  return (
    <>
      {introOpen && (
        <aside className="intro reveal" aria-labelledby="intro-title">
          <div>
            <h2 id="intro-title">Start here</h2>
            <p>
              Cedarline Health shares data with 41 outside companies, from its EHR host to the shredding
              service. This tracker answers three questions for each one: how much harm could it do (its risk
              tier), how good are its defences (a 30-question security review backed by evidence), and, if it
              handles patient records, has it signed the business associate agreement that HIPAA requires.
            </p>
            <ol>
              <li>
                Read the headline below, then open <Link to="/vendors/V-006">Lumen Fax Cloud</Link> to see why
                a fax service with an archive needs a BAA when a plain internet line does not.
              </li>
              <li>
                See every flow of patient data on the <Link to="/data-flow">data-flow map</Link>.
              </li>
              <li>
                Press <strong>+30 days</strong> at the top to watch reviews and renewals fall due, then print
                the <Link to="/board">board report</Link>.
              </li>
            </ol>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setIntroOpen(false)}>
            Got it, hide this
          </button>
        </aside>
      )}

      <div className="lead">
        <article aria-labelledby="lead-title">
          <p className="kicker">Business associate agreements</p>
          <h1 id="lead-title" className="lead-title">
            {h.title}
          </h1>
          <p className="deck">{h.deck}</p>
          {p.baaGaps.length > 0 && (
            <div className="lead-body">
              {[
                p.baaGaps.slice(0, Math.ceil(p.baaGaps.length / 2)),
                p.baaGaps.slice(Math.ceil(p.baaGaps.length / 2)),
              ].map((col, i) => (
                <ul key={i} className="story-list">
                  {col.map((a) => (
                    <li key={a.vendor.id}>
                      <div className="story-head">
                        <h2 className="story-title">
                          <Link to={`/vendors/${a.vendor.id}`}>{a.vendor.name}</Link>
                        </h2>
                        <BaaTag position={a.baa.position} />
                      </div>
                      <p className="story-text">
                        {a.vendor.service}. {gapStory(a.baa.position)}
                      </p>
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          )}
        </article>

        <aside className="rail" aria-labelledby="numbers-title">
          <h2 id="numbers-title" className="rail-title">
            By the numbers
          </h2>
          <dl className="stats">
            <Stat
              value={p.vendorCount}
              label="Vendors in the register"
              note={`${usd(p.annualSpendUsd)} a year`}
            />
            <Stat
              value={p.phiVendors.length}
              label="Touch patient data (PHI)"
              note={`${p.baaRequired.length} need a BAA`}
            />
            <Stat
              value={`${covered}/${p.baaRequired.length}`}
              label="Required BAAs signed and current"
              note={
                p.clauseGaps.length ? `${plural(p.clauseGaps.length, 'has', 'have')} clause gaps` : undefined
              }
            />
            <Stat
              value={p.overdue.length}
              label="Reviews overdue"
              note={`${p.dueSoon.length} more due within 30 days`}
            />
            <Stat value={p.byTier[1]} label="Tier 1 (critical) vendors" />
          </dl>
        </aside>
      </div>

      <div className="columns-3 section">
        <section aria-labelledby="renewals-title">
          <h2 id="renewals-title" className="col-title">
            Coming up in 90 days
          </h2>
          <ul className="brief-list">
            {p.alerts.slice(0, 6).map((a) => (
              <li key={`${a.vendorId}-${a.kind}`}>
                <span className="when">{alertWhen(a)}</span>
                <Link to={`/vendors/${a.vendorId}`} className="vendor-link">
                  {a.vendorName}
                </Link>
                <p>{a.message}</p>
              </li>
            ))}
          </ul>
          <Link to="/calendar" className="col-more">
            Every date on the calendar
          </Link>
        </section>

        <section aria-labelledby="overdue-title">
          <h2 id="overdue-title" className="col-title">
            Reviews overdue
          </h2>
          <ul className="brief-list">
            {p.overdue.slice(0, 6).map((a) => (
              <li key={a.vendor.id}>
                <span className="when">
                  <ReviewText review={a.review} />
                </span>
                <VendorLink a={a} />
                <p>
                  <TierPips tier={a.inherent.tier} /> reviewed every {a.review.months} months
                </p>
              </li>
            ))}
          </ul>
          <Link to="/calendar" className="col-more">
            Review calendar
          </Link>
        </section>

        <section aria-labelledby="fig-title">
          <h2 id="fig-title" className="col-title">
            Where the risk sits
          </h2>
          <figure className="figure">
            <div className="heat" role="table" aria-label="Live vendors by inherent tier and control rating">
              <div role="row" className="heat-row">
                <span role="columnheader" className="heat-h">
                  <span className="sr-only">Tier</span>
                </span>
                {heatCols.map((c) => (
                  <span key={c} role="columnheader" className="heat-h">
                    {c === 'not-assessed' ? 'None' : RATING_LABEL[c]}
                  </span>
                ))}
              </div>
              {TIERS.map((t) => (
                <div key={t} role="row" className="heat-row">
                  <span role="rowheader" className="heat-r">
                    Tier {t}
                  </span>
                  {heatCols.map((c) => {
                    const n = p.heatmap[t][c];
                    return (
                      <span
                        key={c}
                        role="cell"
                        className={`heat-c ${heatClass(n)}`}
                        data-n={n}
                        aria-label={`Tier ${t} ${TIER_NAME[t]}, ${c === 'not-assessed' ? 'not assessed' : RATING_LABEL[c]}: ${n}`}
                      >
                        {n}
                      </span>
                    );
                  })}
                </div>
              ))}
            </div>
            <figcaption>
              <span className="figure-label">Figure 1.</span>
              Vendors by inherent tier (rows) and the strength of their controls (columns). The top right
              corner is where attention goes first.
            </figcaption>
          </figure>
        </section>
      </div>

      <Section
        id="top"
        title="Highest residual risk"
        lede="What is left after each vendor's controls are counted."
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Vendor</th>
                <th scope="col">Inherent</th>
                <th scope="col" className="num">
                  Controls
                </th>
                <th scope="col">Residual</th>
                <th scope="col">BAA</th>
                <th scope="col">Next review</th>
              </tr>
            </thead>
            <tbody>
              {p.topResidual.map((a) => (
                <tr key={a.vendor.id}>
                  <td>
                    <VendorLink a={a} />
                    <span className="cell-sub">{a.vendor.service}</span>
                  </td>
                  <td>
                    <TierPips tier={a.inherent.tier} />
                  </td>
                  <td className="num">{a.controls.rating === 'not-assessed' ? 'None' : a.controls.score}</td>
                  <td>
                    <ResidualTag level={a.residual.level} />{' '}
                    <span className="num muted">{a.residual.score}</span>
                  </td>
                  <td>
                    <BaaTag position={a.baa.position} />
                  </td>
                  <td>
                    <ReviewText review={a.review} />
                    {a.review.lastReviewedOn && (
                      <span className="cell-sub">
                        Last <DateText date={a.review.lastReviewedOn} />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
