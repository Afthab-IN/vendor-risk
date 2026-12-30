import { Check, X } from '@phosphor-icons/react';
import { useState, type FormEvent } from 'react';
import type { Assessment } from '../domain/assess';
import {
  CLAUSES,
  POLICY_NOTICE_DAYS,
  recordSignedBaa,
  REGULATORY_NOTICE_DAYS,
  requestBaa,
  type NoticeWindowState,
} from '../domain/baa';
import { TIER_CADENCE_MONTHS } from '../domain/cadence';
import { formatDate } from '../domain/dates';
import { MAX_REDUCTION } from '../domain/residual';
import {
  completeOffboardStep,
  finishOffboarding,
  OFFBOARD_STEPS,
  offboardProgress,
  retainUntil,
  startOffboarding,
  stepsFor,
} from '../domain/offboarding';
import { recordReview } from '../domain/ops';
import { ROLES } from '../domain/seed';
import { TIER_FLOOR } from '../domain/tiering';
import type { ClauseId, PhiFunction, ReviewOutcome } from '../domain/types';
import { relDays } from '../lib/format';
import { useStore } from '../state/store';
import { DateText, ReviewText, Section } from './ui';

const FUNCTIONS: PhiFunction[] = ['creates', 'receives', 'maintains', 'transmits'];

const NOTICE_TEXT: Record<NoticeWindowState, string> = {
  missing: 'No breach notice window is written into the agreement.',
  'non-compliant': `Longer than the ${REGULATORY_NOTICE_DAYS}-day outer limit in 164.410(b). Re-paper this agreement.`,
  'below-standard': `Within the ${REGULATORY_NOTICE_DAYS}-day legal limit but longer than Cedarline’s ${POLICY_NOTICE_DAYS}-day standard.`,
  'meets-standard': `Meets Cedarline’s ${POLICY_NOTICE_DAYS}-day standard.`,
};

export function BaaRequirementSection({ a }: { a: Assessment }) {
  const req = a.baa.requirement;
  const phi = a.vendor.phi;
  const touchesPhi = a.vendor.dataTypes.includes('phi');
  return (
    <Section id="baa-required" title="Does Cedarline need a BAA?">
      <p className="kicker" data-testid="baa-verdict">
        {req.required ? 'Yes, a BAA is required' : 'No BAA required'}
      </p>
      <div className="prose">
        <p className="dropcap">{req.explanation}</p>
      </div>
      {touchesPhi && phi && !phi.exception && (
        <ul className="fn-list" aria-label="What the vendor does with PHI">
          {FUNCTIONS.map((f) => {
            const on = phi.functions.includes(f);
            return (
              <li key={f} className={`fn ${on ? 'fn-on' : 'fn-off'}`}>
                <span className="fn-box" aria-hidden="true" />
                <span>
                  {f[0]?.toUpperCase()}
                  {f.slice(1)}
                  <span className="sr-only">{on ? ': yes' : ': no'}</span>
                </span>
              </li>
            );
          })}
          <li className={`fn ${phi.persistentStorage ? 'fn-on' : 'fn-off'}`}>
            <span className="fn-box" aria-hidden="true" />
            <span>
              Keeps PHI beyond transmission
              <span className="sr-only">{phi.persistentStorage ? ': yes' : ': no'}</span>
            </span>
          </li>
        </ul>
      )}
      {req.notes.map((n) => (
        <p key={n} className="note">
          {n}
        </p>
      ))}
      <ul className="citations" aria-label="Citations">
        {req.citations.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </Section>
  );
}

const TERMS = [
  { value: 'evergreen', label: 'Evergreen (lasts as long as the contract)' },
  { value: '1', label: '1 year' },
  { value: '2', label: '2 years' },
  { value: '3', label: '3 years' },
  { value: '5', label: '5 years' },
];

export function AgreementSection({ a }: { a: Assessment }) {
  const store = useStore();
  const v = a.vendor;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedOn, setSignedOn] = useState(store.today);
  const [term, setTerm] = useState('3');
  const [notice, setNotice] = useState('10');
  const [clauses, setClauses] = useState<Partial<Record<ClauseId, boolean>>>(() =>
    Object.fromEntries(CLAUSES.map((c) => [c.id, true])),
  );
  const offboarded = v.status === 'offboarded';
  if (!a.baa.requirement.required && v.baa.status === 'none') {
    return (
      <Section id="agreement" title="The agreement">
        <p className="empty">
          No business associate agreement is on file, and none is needed for this vendor.
        </p>
      </Section>
    );
  }

  const statusLine = (() => {
    const b = v.baa;
    if (a.baa.status === 'signed')
      return `Signed ${formatDate(b.signedOn)}, ${b.expiresOn ? `runs to ${formatDate(b.expiresOn)} (${relDays(a.baa.daysToExpiry)})` : 'evergreen'}.`;
    if (a.baa.status === 'expired')
      return `Signed ${formatDate(b.signedOn)}, expired ${formatDate(b.expiresOn)}.`;
    if (a.baa.status === 'requested')
      return `Sent for signature ${formatDate(b.requestedOn)}. Not countersigned yet.`;
    return 'Nothing on file.';
  })();

  const onRequest = () => {
    const err = store.update(
      v.id,
      (x, ctx) => {
        const r = requestBaa(x.baa, ctx.today);
        return r.ok ? { ok: true, value: { ...x, baa: r.value } } : r;
      },
      { action: 'baa.requested', detail: 'BAA sent to the vendor for signature.' },
    );
    if (err) setError(err);
    else store.toast(`BAA sent to ${v.name} for signature.`);
  };

  const onSign = (e: FormEvent) => {
    e.preventDefault();
    const termYears = term === 'evergreen' ? null : Number(term);
    const days = notice.trim() === '' ? null : Number(notice);
    const err = store.update(
      v.id,
      (x, ctx) => {
        const r = recordSignedBaa(x.baa, { signedOn, termYears, breachNoticeDays: days, clauses }, ctx.today);
        return r.ok ? { ok: true, value: { ...x, baa: r.value } } : r;
      },
      {
        action: 'baa.signed',
        detail: `Signed BAA recorded (${termYears ? `${termYears}-year term` : 'evergreen'}, ${days ?? 'no'} day breach notice).`,
      },
    );
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    setOpen(false);
    store.toast(`Signed BAA recorded for ${v.name}.`);
  };

  const showClauses = a.baa.status === 'signed' || a.baa.status === 'expired';

  return (
    <Section id="agreement" title="The agreement">
      <p className="prose" data-testid="baa-status">
        {statusLine}
      </p>
      {!offboarded && (
        <div className="btn-row no-print">
          {(a.baa.status === 'none' || a.baa.status === 'expired') && a.baa.requirement.required && (
            <button type="button" className="btn" onClick={onRequest}>
              Send BAA for signature
            </button>
          )}
          <button
            type="button"
            className="btn btn-teal"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {a.baa.status === 'signed' ? 'Record a new signed version' : 'Record signed BAA'}
          </button>
        </div>
      )}
      {error && (
        <p className="alert-inline" role="alert">
          {error}
        </p>
      )}
      {open && (
        <form className="panel" onSubmit={onSign} aria-label="Record signed BAA">
          <h3>Record the countersigned agreement</h3>
          <div className="form-grid">
            <label className="field">
              <span>Signed on</span>
              <input
                type="date"
                value={signedOn}
                max={store.today}
                onChange={(e) => setSignedOn(e.target.value)}
                required
              />
            </label>
            <label className="field">
              <span>Term</span>
              <select value={term} onChange={(e) => setTerm(e.target.value)}>
                {TERMS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Breach notice window (days)</span>
              <input
                type="number"
                min={1}
                max={365}
                value={notice}
                onChange={(e) => setNotice(e.target.value)}
              />
              <span className="field-hint">
                Cedarline asks for {POLICY_NOTICE_DAYS} or fewer; the law allows up to 60.
              </span>
            </label>
          </div>
          <fieldset>
            <legend>Clauses present in the signed document</legend>
            <div className="clause-editor">
              {CLAUSES.map((c) => (
                <label key={c.id} className="check">
                  <input
                    type="checkbox"
                    checked={Boolean(clauses[c.id])}
                    onChange={(e) => setClauses((cur) => ({ ...cur, [c.id]: e.target.checked }))}
                  />
                  <span>
                    {c.label} <span className="muted">({c.cite})</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="form-actions">
            <button type="submit" className="btn btn-teal">
              Save signed BAA
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {showClauses && (
        <>
          <h3 className="subhead">Clause checklist, 45 CFR 164.504(e)(2)</h3>
          <p className={a.baa.clauses.notice === 'meets-standard' ? 'note' : 'alert-inline'}>
            Breach notice window: {v.baa.breachNoticeDays ? `${v.baa.breachNoticeDays} days. ` : ''}
            {NOTICE_TEXT[a.baa.clauses.notice]}
          </p>
          <ul className="clauses" aria-label="Clause checklist">
            {CLAUSES.map((c) => {
              const present = Boolean(v.baa.clauses[c.id]);
              return (
                <li key={c.id} className={`clause ${present ? '' : 'clause-missing'}`}>
                  <span className="clause-mark" aria-hidden="true">
                    {present ? <Check size={15} weight="bold" /> : <X size={15} weight="bold" />}
                  </span>
                  <span className="clause-text">
                    {c.label}
                    <span className="sr-only">{present ? ': present' : ': missing'}</span>
                  </span>
                  <span className="clause-cite">
                    {c.cite}
                    {!c.regulatory && ', recommended'}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Section>
  );
}

export function RiskSection({ a }: { a: Assessment }) {
  const i = a.inherent;
  const r = a.residual;
  return (
    <Section id="risk" title="Inherent and residual risk">
      <h3 className="subhead">Inherent risk, before controls</h3>
      <div
        className="equation"
        aria-label={`Data ${i.data} plus access ${i.access} plus criticality ${i.criticality} equals ${i.score}`}
      >
        <span className="eq-term">
          <b>{i.data}</b>
          <span>Data, of 50</span>
        </span>
        <span className="eq-op">+</span>
        <span className="eq-term">
          <b>{i.access}</b>
          <span>Access, of 30</span>
        </span>
        <span className="eq-op">+</span>
        <span className="eq-term">
          <b>{i.criticality}</b>
          <span>Criticality, of 20</span>
        </span>
        <span className="eq-op">=</span>
        <span className="eq-term eq-result">
          <b>{i.score}</b>
          <span>Tier {i.tier}</span>
        </span>
      </div>
      <p className="muted">
        Tier 1 from {TIER_FLOOR[1]}, Tier 2 from {TIER_FLOOR[2]}, Tier 3 from {TIER_FLOOR[3]}, Tier 4 below.
      </p>
      {i.floors.map((f) => (
        <p key={f} className="note">
          {f}
        </p>
      ))}
      <h3 className="subhead">Residual risk, after controls</h3>
      <div
        className="equation"
        aria-label={`Inherent ${i.score} times one minus ${r.reduction} equals ${r.score}`}
      >
        <span className="eq-term">
          <b>{i.score}</b>
          <span>Inherent</span>
        </span>
        <span className="eq-op">×</span>
        <span className="eq-term">
          <b>{(1 - r.reduction).toFixed(2)}</b>
          <span>1 minus control reduction</span>
        </span>
        <span className="eq-op">=</span>
        <span className="eq-term eq-result">
          <b>{r.score}</b>
          <span>Residual</span>
        </span>
      </div>
      <p className="muted">
        Controls remove up to {Math.round(MAX_REDUCTION * 100)}% of the inherent risk, in proportion to the
        questionnaire score. A missing must-have control caps that at 20%.
      </p>
      {r.floors.map((f) => (
        <p key={f} className="alert-inline">
          {f}
        </p>
      ))}
    </Section>
  );
}

const OUTCOMES: { value: ReviewOutcome; label: string }[] = [
  { value: 'approved', label: 'Approved' },
  { value: 'approved-with-conditions', label: 'Approved with conditions' },
  { value: 'rejected', label: 'Rejected' },
];

export function ReviewsSection({ a }: { a: Assessment }) {
  const store = useStore();
  const v = a.vendor;
  const [date, setDate] = useState(store.today);
  const [outcome, setOutcome] = useState<ReviewOutcome>('approved');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const err = store.update(
      v.id,
      (x, ctx) => recordReview(x, { date, reviewer: ctx.actor, outcome, note }, ctx.today),
      {
        action: 'review.recorded',
        detail: `${OUTCOMES.find((o) => o.value === outcome)?.label ?? outcome}.${note.trim() ? ` ${note.trim()}` : ''}`,
      },
    );
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    setNote('');
    store.toast(`Review of ${v.name} recorded.`);
  };

  const r = a.review;
  return (
    <Section id="reviews" title="Reviews">
      <p className="prose">
        Tier {a.inherent.tier} vendors are reassessed every {TIER_CADENCE_MONTHS[a.inherent.tier]} months.{' '}
        {r.reason ?? ''}{' '}
        {r.state === 'not-applicable' ? (
          'Reviews stop once offboarding starts.'
        ) : r.lastReviewedOn ? (
          <>
            Last reviewed <DateText date={r.lastReviewedOn} />, next due <DateText date={r.nextDueOn} />.
          </>
        ) : (
          <>Never reviewed, so a review has been due since the contract started.</>
        )}
      </p>
      {r.state !== 'not-applicable' && (
        <p data-testid="review-state">
          <ReviewText review={r} />
        </p>
      )}
      {v.status !== 'offboarded' && v.status !== 'offboarding' && (
        <form className="panel no-print" onSubmit={onSubmit} aria-label="Record a review">
          <h3>Record a review as {store.actor}</h3>
          <div className="form-grid">
            <label className="field">
              <span>Review date</span>
              <input
                type="date"
                value={date}
                max={store.today}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </label>
            <label className="field">
              <span>Outcome</span>
              <select value={outcome} onChange={(e) => setOutcome(e.target.value as ReviewOutcome)}>
                {OUTCOMES.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span>Findings and conditions</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {error && (
            <p className="alert-inline" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button type="submit" className="btn btn-teal">
              Record review
            </button>
          </div>
        </form>
      )}
      {v.reviews.length > 0 ? (
        <ul className="history" aria-label="Past reviews">
          {v.reviews.map((rv, i) => (
            <li key={`${rv.date}-${i}`}>
              <DateText date={rv.date} />
              <span>
                <span className="act">{OUTCOMES.find((o) => o.value === rv.outcome)?.label}</span> by{' '}
                {rv.reviewer}
                {rv.note && <>. {rv.note}</>}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">No reviews recorded yet.</p>
      )}
    </Section>
  );
}

export function OffboardingSection({ a }: { a: Assessment }) {
  const store = useStore();
  const v = a.vendor;
  const required = a.baa.requirement.required;
  const [reason, setReason] = useState('');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (v.status === 'active' || v.status === 'onboarding') {
    return (
      <Section id="offboarding" title="Offboarding">
        <p className="muted">
          Ending the relationship runs a {stepsFor(required).length}-step checklist
          {required ? ', including return or destruction of PHI under the BAA' : ''}.
        </p>
        {!starting ? (
          <button type="button" className="btn no-print" onClick={() => setStarting(true)}>
            Start offboarding
          </button>
        ) : (
          <form
            className="panel"
            aria-label="Start offboarding"
            onSubmit={(e) => {
              e.preventDefault();
              const err = store.update(v.id, (x, ctx) => startOffboarding(x, ctx.today, reason), {
                action: 'offboarding.started',
                detail: reason.trim(),
              });
              if (err) setError(err);
              else {
                setError(null);
                store.toast(`Offboarding started for ${v.name}.`);
              }
            }}
          >
            <label className="field">
              <span>Why is the relationship ending?</span>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            {error && (
              <p className="alert-inline" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              <button type="submit" className="btn btn-teal">
                Begin offboarding
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setStarting(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </Section>
    );
  }

  const ob = v.offboarding;
  const progress = offboardProgress(v, required);
  const ready = new Set(progress.ready.map((s) => s.id));
  const keepUntil = retainUntil(v);

  return (
    <Section
      id="offboarding"
      title="Offboarding"
      lede={
        <>
          Started <DateText date={ob?.startedOn} />. {ob?.reason}
        </>
      }
    >
      <p data-testid="offboard-progress">
        <strong>
          {progress.done} of {progress.total} steps done.
        </strong>{' '}
        {v.status === 'offboarded' && keepUntil && (
          <>
            Closed <DateText date={ob?.completedOn} />. Records kept until <DateText date={keepUntil} />.
          </>
        )}
      </p>
      <ol className="steps">
        {stepsFor(required).map((s, i) => {
          const done = ob?.steps[s.id];
          const waiting = s.after.filter((id) => !ob?.steps[id]);
          return (
            <li key={s.id} className={`step ${done ? 'step-done' : ''}`} data-step={s.id}>
              <span className="step-n" aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <span className="step-title">{s.label}</span>
                {done && <span className="sr-only"> (done)</span>}
                <p className="step-detail">
                  {done ? (
                    <>
                      Done <DateText date={done.doneOn} /> by {done.by}.
                    </>
                  ) : waiting.length ? (
                    `Waits for: ${waiting.map((id) => OFFBOARD_STEPS.find((x) => x.id === id)?.label).join('; ')}.`
                  ) : (
                    s.detail
                  )}
                </p>
              </div>
              {!done && v.status === 'offboarding' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!ready.has(s.id)}
                  aria-label={`Mark "${s.label}" done`}
                  onClick={() => {
                    const err = store.update(
                      v.id,
                      (x, ctx) => completeOffboardStep(x, s.id, ctx.today, ctx.actor, required),
                      { action: 'offboarding.step', detail: s.label },
                    );
                    if (err) setError(err);
                    else setError(null);
                  }}
                >
                  Mark done
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {error && (
        <p className="alert-inline" role="alert">
          {error}
        </p>
      )}
      {v.status === 'offboarding' && (
        <div className="form-actions no-print">
          <button
            type="button"
            className="btn btn-teal"
            disabled={!progress.canFinish}
            onClick={() => {
              const err = store.update(v.id, (x, ctx) => finishOffboarding(x, ctx.today, required), {
                action: 'offboarding.completed',
                detail: 'All offboarding steps done.',
              });
              if (err) setError(err);
              else store.toast(`${v.name} is offboarded. Records are kept for six years.`);
            }}
          >
            Close the relationship
          </button>
          {!progress.canFinish && (
            <span className="muted">{progress.total - progress.done} steps left before it can close.</span>
          )}
        </div>
      )}
    </Section>
  );
}

const ACTION_LABEL: Record<string, string> = {
  'vendor.added': 'Added to the register',
  'baa.requested': 'BAA requested',
  'baa.signed': 'BAA signed',
  'evidence.document': 'Document date',
  'evidence.updated': 'Evidence updated',
  'offboarding.completed': 'Offboarding closed',
  'offboarding.started': 'Offboarding started',
  'offboarding.step': 'Offboarding step',
  'questionnaire.answered': 'Answer changed',
  'questionnaire.sent': 'Questionnaire sent',
  'review.recorded': 'Review recorded',
};

export function HistorySection({ a }: { a: Assessment }) {
  const { activity } = useStore();
  const events = activity.filter((e) => e.vendorId === a.vendor.id).reverse();
  return (
    <Section id="history" title="Activity">
      {events.length === 0 ? (
        <p className="empty">Nothing recorded yet.</p>
      ) : (
        <ul className="history" aria-label="Activity log">
          {events.map((e) => (
            <li key={e.seq}>
              <DateText date={e.at.slice(0, 10)} />
              <span>
                <span className="act">{ACTION_LABEL[e.action] ?? e.action}</span> by {e.actor}
                {ROLES[e.actor] ? `, ${ROLES[e.actor]}` : ''}. {e.detail}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
