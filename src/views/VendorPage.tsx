import { DownloadSimple, Printer } from '@phosphor-icons/react';
import { Link, useParams } from 'react-router-dom';
import { listVerbs } from '../domain/baa';
import { formatDate } from '../domain/dates';
import { ACCESS_LABEL, DATA_LABEL, vendorFile } from '../domain/export';
import { ROLES } from '../domain/seed';
import { EvidenceSection, QuestionnaireSection } from '../components/QuestionnaireSection';
import {
  AgreementSection,
  BaaRequirementSection,
  HistorySection,
  OffboardingSection,
  ReviewsSection,
  RiskSection,
} from '../components/VendorSections';
import { BaaTag, DateText, RatingText, ResidualTag, ReviewText, TierPips } from '../components/ui';
import { downloadText } from '../lib/download';
import { usd } from '../lib/format';
import { useAssessment, useStore } from '../state/store';
import { alertWhen } from '../lib/alerts';

const EXCEPTION_LABEL = {
  workforce: 'Workforce members (exception)',
  'treatment-provider': 'Treatment provider (exception)',
  incidental: 'Incidental exposure only',
  'financial-1179': 'Payment processing (section 1179)',
};

const STATUS_LABEL = {
  onboarding: 'Onboarding',
  active: 'Active',
  offboarding: 'Offboarding',
  offboarded: 'Offboarded',
};

export default function VendorPage() {
  const { id } = useParams();
  const a = useAssessment(id);
  const { today } = useStore();

  if (!a) {
    return (
      <div className="notice">
        <p className="kicker">Not in the register</p>
        <h1 className="page-title">No vendor with the ID {id}</h1>
        <p className="deck">It may have been added in another browser, or the demo data was reset.</p>
        <p>
          <Link to="/vendors">Back to the register</Link>
        </p>
      </div>
    );
  }

  const v = a.vendor;
  const phi = v.phi;
  return (
    <article aria-labelledby="vendor-title">
      <nav className="crumbs no-print" aria-label="Breadcrumb">
        <Link to="/vendors">Register</Link> /{' '}
        <Link to={`/vendors?q=${encodeURIComponent(v.category)}`}>{v.category}</Link>
      </nav>
      <header className="vendor-head">
        <div>
          <p className="kicker">
            {v.category}, {v.id}
          </p>
          <h1 id="vendor-title" className="page-title">
            {v.name}
          </h1>
          <p className="deck">{v.service}.</p>
          <p className="byline">
            Owned by <strong>{v.owner}</strong>
            {ROLES[v.owner] ? `, ${ROLES[v.owner]}` : ''}. Contract since {formatDate(v.contract.startedOn)}.{' '}
            {STATUS_LABEL[v.status]}.
          </p>
        </div>
        <div className="btn-row no-print">
          <button
            type="button"
            className="btn"
            onClick={() =>
              downloadText(
                `${v.id}-${v.name.replace(/\W+/g, '-').toLowerCase()}.json`,
                vendorFile(a, today),
                'application/json',
              )
            }
          >
            <DownloadSimple size={16} aria-hidden="true" />
            Vendor file
          </button>
          <button type="button" className="btn" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" />
            Print
          </button>
        </div>
      </header>

      <dl className="verdicts">
        <div className="verdict">
          <dt>Inherent risk</dt>
          <dd>
            <TierPips tier={a.inherent.tier} />
          </dd>
        </div>
        <div className="verdict">
          <dt>Controls</dt>
          <dd>
            <RatingText rating={a.controls.rating} score={a.controls.score} />
          </dd>
        </div>
        <div className="verdict">
          <dt>Residual risk</dt>
          <dd>
            <ResidualTag level={a.residual.level} /> <span className="num muted">{a.residual.score}</span>
          </dd>
        </div>
        <div className="verdict">
          <dt>BAA</dt>
          <dd data-testid="baa-position">
            <BaaTag position={a.baa.position} />
          </dd>
        </div>
      </dl>

      <div className="article">
        <div className="article-main">
          <BaaRequirementSection a={a} />
          <AgreementSection a={a} />
          <RiskSection a={a} />
          <QuestionnaireSection a={a} />
          <EvidenceSection a={a} />
          <ReviewsSection a={a} />
          <OffboardingSection a={a} />
          <HistorySection a={a} />
        </div>
        <aside className="sidebar" aria-labelledby="facts-title">
          <h2 id="facts-title">At a glance</h2>
          <dl className="facts">
            <div>
              <dt>Data</dt>
              <dd>{v.dataTypes.length ? v.dataTypes.map((d) => DATA_LABEL[d]).join(', ') : 'None'}</dd>
            </div>
            {phi && (
              <div>
                <dt>PHI handling</dt>
                <dd>
                  {phi.exception
                    ? EXCEPTION_LABEL[phi.exception]
                    : phi.functions.length
                      ? `${listVerbs(phi.functions)[0]?.toUpperCase()}${listVerbs(phi.functions).slice(1)}`
                      : 'Not documented'}
                  {phi.volume === 'bulk' && ', bulk volume'}
                </dd>
              </div>
            )}
            <div>
              <dt>Access</dt>
              <dd>{ACCESS_LABEL[v.access]}</dd>
            </div>
            <div>
              <dt>Criticality</dt>
              <dd>{v.criticality[0]?.toUpperCase() + v.criticality.slice(1)}</dd>
            </div>
            <div>
              <dt>Next review</dt>
              <dd>
                <ReviewText review={a.review} />
              </dd>
            </div>
            <div>
              <dt>{v.contract.autoRenew ? 'Renews' : 'Term ends'}</dt>
              <dd>
                <DateText date={a.renewsOn} fallback="No end date" />
                {v.contract.autoRenew && ' (auto)'}
              </dd>
            </div>
            {a.noticeBy && (
              <div>
                <dt>Notice by</dt>
                <dd>
                  <DateText date={a.noticeBy} /> ({v.contract.noticeDays} days)
                </dd>
              </div>
            )}
            <div>
              <dt>Annual value</dt>
              <dd>{usd(v.contract.annualValueUsd)}</dd>
            </div>
            <div>
              <dt>Website</dt>
              <dd>{v.website}</dd>
            </div>
          </dl>
          <h2 className="sidebar-next">Dates to watch</h2>
          {a.alerts.length ? (
            <ul className="brief-list" aria-label="Dates to watch">
              {a.alerts.map((al) => (
                <li key={al.kind}>
                  <span className="when">{alertWhen(al)}</span>
                  <p>{al.message}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nothing in the next 90 days.</p>
          )}
        </aside>
      </div>
    </article>
  );
}
