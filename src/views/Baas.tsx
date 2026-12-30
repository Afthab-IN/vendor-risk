import { Link } from 'react-router-dom';
import type { Assessment } from '../domain/assess';
import { CLAUSES, listVerbs, POLICY_NOTICE_DAYS, REGULATORY_NOTICE_DAYS, type BaaBasis } from '../domain/baa';
import { BaaTag, DateText, Empty, Section, VendorLink } from '../components/ui';
import { alertWhen } from '../lib/alerts';
import { plural } from '../lib/format';
import { useStore } from '../state/store';

export const BASIS_LABEL: Record<BaaBasis, string> = {
  'no-phi': 'No PHI',
  'business-associate': 'Business associate',
  'stores-not-conduit': 'Stores PHI, not a conduit',
  'unspecified-phi': 'PHI, scope not documented',
  conduit: 'Conduit exception',
  workforce: 'Workforce exception',
  'treatment-provider': 'Treatment provider exception',
  incidental: 'Incidental exposure',
  'financial-1179': 'Section 1179 exception',
};

function handling(a: Assessment): string {
  const phi = a.vendor.phi;
  if (!phi || phi.exception) return 'Not applicable';
  const verbs = listVerbs(phi.functions);
  return verbs
    ? `${verbs[0]?.toUpperCase()}${verbs.slice(1)}${phi.persistentStorage ? ', stores' : ''}`
    : 'Not documented';
}

export default function Baas() {
  const { portfolio: p } = useStore();
  const phiVendors = [...p.phiVendors].sort((a, b) => a.vendor.name.localeCompare(b.vendor.name));
  const signed = p.live.filter((a) => a.baa.status === 'signed');
  const baaAlerts = p.alerts.filter((x) => x.kind === 'baa-expiry');
  const inPlace = p.baaRequired.filter((a) => a.baa.position === 'in-place').length;

  return (
    <>
      <header className="page-head">
        <p className="kicker">HIPAA, 45 CFR 164.502(e) and 164.504(e)</p>
        <h1 className="page-title">Business associate agreements</h1>
        <p className="deck">
          {p.baaRequired.length} vendors need a BAA. {inPlace} {inPlace === 1 ? 'is' : 'are'} signed with
          every required clause, {p.clauseGaps.length} {p.clauseGaps.length === 1 ? 'is' : 'are'} signed with
          gaps, and {p.baaGaps.length} {p.baaGaps.length === 1 ? 'is' : 'are'} missing or lapsed.
        </p>
      </header>

      <div className="split section">
        <section aria-labelledby="gaps-title">
          <h2 id="gaps-title" className="col-title">
            PHI shared without a current BAA
          </h2>
          {p.baaGaps.length === 0 ? (
            <Empty>Every vendor that needs a BAA has a current one.</Empty>
          ) : (
            <ul className="story-list">
              {p.baaGaps.map((a) => (
                <li key={a.vendor.id}>
                  <div className="story-head">
                    <h3 className="story-title">
                      <Link to={`/vendors/${a.vendor.id}#agreement`}>{a.vendor.name}</Link>
                    </h3>
                    <BaaTag position={a.baa.position} />
                  </div>
                  <p className="story-text">
                    {BASIS_LABEL[a.baa.requirement.basis]}. {handling(a)} PHI.{' '}
                    {a.baa.position === 'requested' && a.vendor.baa.requestedOn && (
                      <>
                        Requested <DateText date={a.vendor.baa.requestedOn} />.
                      </>
                    )}
                    {a.baa.position === 'expired' && (
                      <>
                        Lapsed <DateText date={a.vendor.baa.expiresOn} />.
                      </>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="explainer" aria-labelledby="rule-title">
          <h2 id="rule-title">When is a BAA required?</h2>
          <ol>
            <li>
              When a vendor <em>creates, receives, maintains or transmits</em> PHI on Cedarline’s behalf (45
              CFR 160.103). Signing comes before any PHI is shared.
            </li>
            <li>
              Not for a pure <em>conduit</em>: a carrier or courier that only moves PHI and keeps it no longer
              than the trip needs. Storing it, even encrypted, ends the exception.
            </li>
            <li>
              Not for treatment disclosures to another provider, workforce members under Cedarline’s control,
              incidental exposure, or a bank only processing payments.
            </li>
            <li>
              The agreement must contain every element of 164.504(e)(2) and report breaches within{' '}
              {REGULATORY_NOTICE_DAYS} days at the latest (164.410). Cedarline asks for {POLICY_NOTICE_DAYS}.
            </li>
          </ol>
          <p>This is a working rule set for the demo, not legal advice.</p>
        </aside>
      </div>

      <Section
        id="lapsing"
        title="Renewals and lapses"
        lede="Signed BAAs that end within 90 days, or have ended."
      >
        {baaAlerts.length === 0 ? (
          <Empty>No BAA ends in the next 90 days.</Empty>
        ) : (
          <ul className="brief-list">
            {baaAlerts.map((al) => (
              <li key={al.vendorId}>
                <span className="when">{alertWhen(al)}</span>
                <Link to={`/vendors/${al.vendorId}`} className="vendor-link">
                  {al.vendorName}
                </Link>
                <p>{al.message}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="clause-gaps" title="Signed, but missing required terms">
        {p.clauseGaps.length === 0 ? (
          <Empty>Every signed BAA has all the required elements.</Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Vendor</th>
                  <th scope="col">Missing elements</th>
                  <th scope="col">Breach notice</th>
                  <th scope="col">Signed</th>
                </tr>
              </thead>
              <tbody>
                {p.clauseGaps.map((a) => (
                  <tr key={a.vendor.id}>
                    <td>
                      <VendorLink a={a} />
                    </td>
                    <td>
                      {a.baa.clauses.missingRegulatory.length
                        ? a.baa.clauses.missingRegulatory.map((c) => (
                            <span key={c.id} className="cell-sub">
                              {c.label} ({c.cite.split(';')[0]})
                            </span>
                          ))
                        : 'None'}
                    </td>
                    <td>
                      {a.vendor.baa.breachNoticeDays ? `${a.vendor.baa.breachNoticeDays} days` : 'Not stated'}
                      {a.baa.clauses.notice === 'non-compliant' && (
                        <span className="cell-sub">Over the 60-day limit</span>
                      )}
                    </td>
                    <td>
                      <DateText date={a.vendor.baa.signedOn} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section
        id="phi-vendors"
        title="Every vendor that touches PHI"
        lede={`${plural(phiVendors.length, 'vendor')}, including those that need no BAA and why.`}
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Vendor</th>
                <th scope="col">What it does with PHI</th>
                <th scope="col">Basis</th>
                <th scope="col">BAA</th>
                <th scope="col">Runs to</th>
                <th scope="col" className="num">
                  Notice
                </th>
                <th scope="col" className="num">
                  Clauses
                </th>
              </tr>
            </thead>
            <tbody>
              {phiVendors.map((a) => (
                <tr key={a.vendor.id}>
                  <td>
                    <VendorLink a={a} />
                    <span className="cell-sub">{a.vendor.service}</span>
                  </td>
                  <td>{handling(a)}</td>
                  <td>{BASIS_LABEL[a.baa.requirement.basis]}</td>
                  <td>
                    <BaaTag position={a.baa.position} />
                  </td>
                  <td>
                    {a.vendor.baa.signedOn ? (
                      a.vendor.baa.expiresOn ? (
                        <DateText date={a.vendor.baa.expiresOn} />
                      ) : (
                        'Evergreen'
                      )
                    ) : (
                      <span className="muted">None</span>
                    )}
                  </td>
                  <td className="num">
                    {a.vendor.baa.breachNoticeDays ? `${a.vendor.baa.breachNoticeDays}d` : ''}
                  </td>
                  <td className="num">
                    {a.vendor.baa.signedOn ? `${a.baa.clauses.present}/${a.baa.clauses.total}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        id="clause-coverage"
        title="Clause coverage across signed BAAs"
        lede={`How many of the ${signed.length} signed agreements contain each element.`}
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Element</th>
                <th scope="col">Source</th>
                <th scope="col" className="num">
                  Present
                </th>
              </tr>
            </thead>
            <tbody>
              {CLAUSES.map((c) => {
                const n = signed.filter((a) => a.vendor.baa.clauses[c.id]).length;
                return (
                  <tr key={c.id}>
                    <td>{c.label}</td>
                    <td>{c.cite}</td>
                    <td className="num">
                      {n}/{signed.length}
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
