import { DownloadSimple, ArrowDown, ArrowUp } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Assessment } from '../domain/assess';
import { DATA_LABEL, ACCESS_LABEL, registerCsv } from '../domain/export';
import { residualRank } from '../domain/residual';
import { BaaTag, Empty, ResidualTag, ReviewText, RatingText, TierPips, VendorLink } from '../components/ui';
import { downloadText } from '../lib/download';
import { useStore } from '../state/store';

type SortKey = 'name' | 'inherent' | 'controls' | 'residual' | 'review';

const SORTS: Record<SortKey, (a: Assessment, b: Assessment) => number> = {
  name: (a, b) => a.vendor.name.localeCompare(b.vendor.name),
  inherent: (a, b) => b.inherent.score - a.inherent.score,
  controls: (a, b) => a.controls.score - b.controls.score,
  residual: (a, b) =>
    residualRank(b.residual.level) - residualRank(a.residual.level) || b.residual.score - a.residual.score,
  review: (a, b) => (a.review.daysUntilDue ?? 1e9) - (b.review.daysUntilDue ?? 1e9),
};

const BAA_FILTERS: Record<string, { label: string; test: (a: Assessment) => boolean }> = {
  all: { label: 'Any', test: () => true },
  phi: { label: 'Touches PHI', test: (a) => a.vendor.dataTypes.includes('phi') },
  required: { label: 'BAA required', test: (a) => a.baa.requirement.required },
  gap: { label: 'Missing or lapsed BAA', test: (a) => a.baa.gap },
  clauses: { label: 'Clause gaps', test: (a) => a.baa.position === 'clause-gaps' },
  exempt: {
    label: 'Conduit or exception',
    test: (a) => a.vendor.dataTypes.includes('phi') && !a.baa.requirement.required,
  },
};

const STATUS_FILTERS: Record<string, { label: string; test: (a: Assessment) => boolean }> = {
  live: { label: 'Current vendors', test: (a) => a.vendor.status !== 'offboarded' },
  onboarding: { label: 'Onboarding', test: (a) => a.vendor.status === 'onboarding' },
  offboarding: { label: 'Offboarding', test: (a) => a.vendor.status === 'offboarding' },
  offboarded: { label: 'Offboarded', test: (a) => a.vendor.status === 'offboarded' },
  all: { label: 'Everything', test: () => true },
};

const REVIEW_FILTERS: Record<string, { label: string; test: (a: Assessment) => boolean }> = {
  all: { label: 'Any', test: () => true },
  overdue: { label: 'Overdue', test: (a) => a.review.state === 'overdue' },
  soon: { label: 'Due in 30 days', test: (a) => a.review.state === 'due-soon' },
};

export default function Register() {
  const { assessments, today } = useStore();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const tier = params.get('tier') ?? 'all';
  const baa = params.get('baa') ?? 'all';
  const status = params.get('status') ?? 'live';
  const review = params.get('review') ?? 'all';
  const sort = (params.get('sort') as SortKey | null) ?? 'residual';
  const sortKey: SortKey = sort in SORTS ? sort : 'residual';

  // Functional update, so quick successive changes never start from a stale copy of the URL.
  const set = (key: string, value: string, fallback: string) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === fallback || value === '') next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  };

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return assessments
      .filter((a) => (STATUS_FILTERS[status] ?? STATUS_FILTERS.live!).test(a))
      .filter((a) => tier === 'all' || String(a.inherent.tier) === tier)
      .filter((a) => (BAA_FILTERS[baa] ?? BAA_FILTERS.all!).test(a))
      .filter((a) => (REVIEW_FILTERS[review] ?? REVIEW_FILTERS.all!).test(a))
      .filter(
        (a) =>
          !needle ||
          [a.vendor.name, a.vendor.service, a.vendor.owner, a.vendor.category, a.vendor.id].some((s) =>
            s.toLowerCase().includes(needle),
          ),
      )
      .sort((a, b) => SORTS[sortKey](a, b) || a.vendor.name.localeCompare(b.vendor.name));
  }, [assessments, q, tier, baa, status, review, sortKey]);

  const sortHeader = (k: SortKey, children: string) => (
    <th scope="col" aria-sort={sortKey === k ? (k === 'name' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        className="sort-btn"
        data-active={sortKey === k}
        onClick={() => set('sort', k, 'residual')}
      >
        {children}
        {sortKey === k &&
          (k === 'name' || k === 'controls' || k === 'review' ? (
            <ArrowUp size={12} weight="bold" aria-hidden="true" />
          ) : (
            <ArrowDown size={12} weight="bold" aria-hidden="true" />
          ))}
      </button>
    </th>
  );

  return (
    <>
      <header className="page-head">
        <div className="page-head-row">
          <div>
            <p className="kicker">Vendor register</p>
            <h1 className="page-title">Every vendor, scored the same way</h1>
            <p className="deck">
              Inherent tier from data, access and criticality. Controls from the questionnaire and its
              evidence. Residual risk is what remains.
            </p>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn"
              onClick={() => downloadText(`cedarline-vendor-register-${today}.csv`, registerCsv(rows))}
            >
              <DownloadSimple size={16} aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </div>
      </header>

      <div className="filters" role="search" aria-label="Filter the register">
        <label className="field field-search">
          <span>Search</span>
          <input
            type="search"
            value={q}
            placeholder="Name, service, owner or ID"
            onChange={(e) => set('q', e.target.value, '')}
          />
        </label>
        <label className="field">
          <span>Tier</span>
          <select value={tier} onChange={(e) => set('tier', e.target.value, 'all')}>
            <option value="all">All tiers</option>
            <option value="1">Tier 1, critical</option>
            <option value="2">Tier 2, high</option>
            <option value="3">Tier 3, moderate</option>
            <option value="4">Tier 4, low</option>
          </select>
        </label>
        <label className="field">
          <span>BAA</span>
          <select value={baa} onChange={(e) => set('baa', e.target.value, 'all')}>
            {Object.entries(BAA_FILTERS).map(([k, f]) => (
              <option key={k} value={k}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Review</span>
          <select value={review} onChange={(e) => set('review', e.target.value, 'all')}>
            {Object.entries(REVIEW_FILTERS).map(([k, f]) => (
              <option key={k} value={k}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Status</span>
          <select value={status} onChange={(e) => set('status', e.target.value, 'live')}>
            {Object.entries(STATUS_FILTERS).map(([k, f]) => (
              <option key={k} value={k}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn btn-quiet"
          disabled={params.toString() === ''}
          onClick={() => setParams(new URLSearchParams(), { replace: true })}
        >
          Clear
        </button>
      </div>

      <p className="filter-count" aria-live="polite">
        Showing {rows.length} of {assessments.length} vendors
      </p>

      {rows.length === 0 ? (
        <Empty>No vendor matches these filters. Clear them to see the whole register.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="register">
            <thead>
              <tr>
                {sortHeader('name', 'Vendor')}
                <th scope="col">Data</th>
                <th scope="col">Access</th>
                {sortHeader('inherent', 'Inherent')}
                {sortHeader('controls', 'Controls')}
                {sortHeader('residual', 'Residual')}
                <th scope="col">BAA</th>
                {sortHeader('review', 'Next review')}
                <th scope="col">Owner</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.vendor.id}>
                  <td>
                    <VendorLink a={a} />
                    <span className="cell-sub">
                      {a.vendor.service}
                      {a.vendor.status !== 'active' && <em> ({a.vendor.status})</em>}
                    </span>
                  </td>
                  <td>
                    {a.vendor.dataTypes.length
                      ? a.vendor.dataTypes.map((d) => DATA_LABEL[d]).join(', ')
                      : 'None'}
                  </td>
                  <td>{ACCESS_LABEL[a.vendor.access]}</td>
                  <td>
                    <TierPips tier={a.inherent.tier} label={false} />{' '}
                    <span className="num">{a.inherent.score}</span>
                    <span className="cell-sub">Tier {a.inherent.tier}</span>
                  </td>
                  <td>
                    <RatingText rating={a.controls.rating} score={a.controls.score} />
                    {a.controls.rating !== 'not-assessed' && !a.controls.complete && (
                      <span className="cell-sub">
                        {a.controls.answered} of {a.controls.total} answered
                      </span>
                    )}
                  </td>
                  <td>
                    <ResidualTag level={a.residual.level} />{' '}
                    <span className="num muted">{a.residual.score}</span>
                  </td>
                  <td>
                    <BaaTag position={a.baa.position} />
                  </td>
                  <td>
                    <ReviewText review={a.review} />
                  </td>
                  <td>{a.vendor.owner}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
