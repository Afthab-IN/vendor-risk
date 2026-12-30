import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Assessment } from '../domain/assess';
import type { BaaPosition } from '../domain/baa';
import type { ReviewSchedule } from '../domain/cadence';
import { formatDate } from '../domain/dates';
import { RATING_LABEL, type ControlRating } from '../domain/questionnaire';
import { RESIDUAL_LABEL, type ResidualLevel } from '../domain/residual';
import { TIER_NAME, type Tier } from '../domain/tiering';

/** Four squares, filled for severity: Tier 1 fills all four. */
export function TierPips({ tier, label = true }: { tier: Tier; label?: boolean }) {
  const filled = 5 - tier;
  return (
    <span className="tier" title={`Tier ${tier}, ${TIER_NAME[tier]}`}>
      <span className="pips" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className={i < filled ? 'on' : undefined} />
        ))}
      </span>
      {label ? (
        <span className="tier-text">
          Tier {tier}
          <span className="tier-name"> {TIER_NAME[tier]}</span>
        </span>
      ) : (
        <span className="sr-only">
          Tier {tier}, {TIER_NAME[tier]}
        </span>
      )}
    </span>
  );
}

export function ResidualTag({ level }: { level: ResidualLevel }) {
  return <span className={`tag res-${level}`}>{RESIDUAL_LABEL[level]}</span>;
}

export const BAA_POSITION_LABEL: Record<BaaPosition, string> = {
  'not-required': 'Not required',
  missing: 'No BAA',
  requested: 'Requested',
  expired: 'Expired',
  'clause-gaps': 'Clause gaps',
  'in-place': 'In place',
  'not-applicable': 'Closed',
};

export function BaaTag({ position }: { position: BaaPosition }) {
  return <span className={`tag baa-${position}`}>{BAA_POSITION_LABEL[position]}</span>;
}

export function RatingText({ rating, score }: { rating: ControlRating; score?: number }) {
  if (rating === 'not-assessed') return <span className="muted">Not assessed</span>;
  return (
    <span className={`rating rating-${rating}`}>
      {score !== undefined && <span className="num">{score}</span>} {RATING_LABEL[rating]}
    </span>
  );
}

export function ReviewText({ review }: { review: ReviewSchedule }) {
  if (review.state === 'not-applicable') return <span className="muted">Not scheduled</span>;
  const days = review.daysUntilDue ?? 0;
  if (review.state === 'overdue')
    return (
      <span className="review-overdue">
        Overdue {-days} {days === -1 ? 'day' : 'days'}
      </span>
    );
  if (review.state === 'due-soon')
    return (
      <span className="review-soon">
        {days === 0 ? 'Due today' : `Due in ${days} ${days === 1 ? 'day' : 'days'}`}
      </span>
    );
  return <span>{formatDate(review.nextDueOn)}</span>;
}

export function DateText({ date, fallback = '' }: { date: string | null | undefined; fallback?: string }) {
  if (!date) return <>{fallback}</>;
  return <time dateTime={date}>{formatDate(date)}</time>;
}

export function VendorLink({ a }: { a: Assessment }) {
  return (
    <Link to={`/vendors/${a.vendor.id}`} className="vendor-link">
      {a.vendor.name}
    </Link>
  );
}

export function Section({
  id,
  title,
  children,
  className = '',
  lede,
}: {
  id?: string;
  title: string;
  children: ReactNode;
  className?: string;
  lede?: ReactNode;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section className={`section ${className}`} id={id} aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      {lede && <p className="section-lede">{lede}</p>}
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

/** A button that needs a second click within four seconds, for destructive actions. */
export function ConfirmButton({
  children,
  confirmLabel,
  onConfirm,
  className = '',
}: {
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      className={`btn ${className} ${armed ? 'btn-armed' : ''}`}
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        onConfirm();
      }}
    >
      {armed ? confirmLabel : children}
    </button>
  );
}

export function Stat({ value, label, note }: { value: ReactNode; label: string; note?: ReactNode }) {
  return (
    <div className="stat">
      <dt>{label}</dt>
      <dd>
        <span className="stat-value">{value}</span>
        {note && <span className="stat-note">{note}</span>}
      </dd>
    </div>
  );
}
