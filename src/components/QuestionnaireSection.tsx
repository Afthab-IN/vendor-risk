import { useState, type FormEvent, type ReactNode } from 'react';
import type { Assessment } from '../domain/assess';
import { formatDate } from '../domain/dates';
import { answerQuestion, sendQuestionnaire, setDocumentDate, updateEvidence } from '../domain/ops';
import {
  checkEvidence,
  EVIDENCE_FACTOR,
  formatUsd,
  INSURANCE_MINIMUM,
  QUESTIONS,
  RATING_LABEL,
  type Domain,
  type EvidenceCheck,
  type EvidenceKind,
} from '../domain/questionnaire';
import type { AnswerValue, Evidence } from '../domain/types';
import { useStore } from '../state/store';
import { DateText, Section } from './ui';

const VALUES: { value: AnswerValue; label: string }[] = [
  { value: 'yes', label: 'Yes' },
  { value: 'partial', label: 'Partial' },
  { value: 'no', label: 'No' },
  { value: 'na', label: 'N/A' },
];

const EVIDENCE_NAME: Record<EvidenceKind, string> = {
  soc2: 'SOC 2 report',
  pentest: 'Pen test',
  insurance: 'Insurance certificate',
  certification: 'Certification',
  document: 'Document',
};

function EvidenceNote({ check }: { check: EvidenceCheck }) {
  return <span className={`ev-${check.state}`}>{check.reason}</span>;
}

export function QuestionnaireSection({ a }: { a: Assessment }) {
  const store = useStore();
  const v = a.vendor;
  const c = a.controls;
  const [error, setError] = useState<string | null>(null);
  const editable = v.status !== 'offboarded';
  const domains = [...new Set(QUESTIONS.map((q) => q.domain))];

  const answer = (qid: string, value: AnswerValue) => {
    const err = store.update(v.id, (x, ctx) => answerQuestion(x, qid, value, ctx.today), {
      action: 'questionnaire.answered',
      detail: `${qid} set to ${value}.`,
    });
    setError(err);
  };
  const docDate = (qid: string, on: string) => {
    const err = store.update(v.id, (x, ctx) => setDocumentDate(x, qid, on || null, ctx.today), {
      action: 'evidence.document',
      detail: on ? `${qid} document dated ${on}.` : `${qid} document removed.`,
    });
    setError(err);
  };

  const issues = (d: Domain) =>
    c.results.filter(
      (r) =>
        r.question.domain === d &&
        (!r.answer || r.answer.value === 'no' || (r.evidence && r.evidence.state !== 'current')),
    ).length;

  return (
    <Section id="questionnaire" title="Security questionnaire">
      {!a.questionnaireRequired && (
        <p className="note">Tier 4 vendors do not need a questionnaire. Answers here are optional.</p>
      )}
      <div className="equation" aria-live="polite">
        <span className="eq-term eq-result">
          <b data-testid="q-score">{c.rating === 'not-assessed' ? 'None' : c.score}</b>
          <span>Score, of 100</span>
        </span>
        <span className="eq-term">
          <b>{RATING_LABEL[c.rating]}</b>
          <span>Control rating</span>
        </span>
        <span className="eq-term">
          <b>
            {c.answered}/{c.total}
          </b>
          <span>Answered</span>
        </span>
        <span className="eq-term">
          <b>{c.evidenceDiscount > 0 ? `−${c.evidenceDiscount}` : '0'}</b>
          <span>Points lost to evidence</span>
        </span>
      </div>
      <p className="muted">
        Yes earns full weight, partial half, no nothing. A claimed control backed by stale or qualified
        evidence earns {EVIDENCE_FACTOR.qualified * 100}%, and with no evidence{' '}
        {EVIDENCE_FACTOR.missing * 100}%.
        {v.questionnaire.sentOn && (
          <>
            {' '}
            Sent <DateText date={v.questionnaire.sentOn} />
            {v.questionnaire.receivedOn && (
              <>
                , answers received <DateText date={v.questionnaire.receivedOn} />
              </>
            )}
            .
          </>
        )}
      </p>
      {c.mustHaveFailures.length > 0 && (
        <p className="alert-inline" role="note">
          Must-have control missing: {c.mustHaveFailures.map((q) => `${q.id} ${q.text}`).join(' ')} The rating
          is capped at Weak.
        </p>
      )}
      {editable && !v.questionnaire.sentOn && (
        <button
          type="button"
          className="btn no-print"
          onClick={() =>
            setError(
              store.update(v.id, (x, ctx) => sendQuestionnaire(x, ctx.today), {
                action: 'questionnaire.sent',
                detail: 'Questionnaire sent to the vendor.',
              }),
            )
          }
        >
          Mark questionnaire as sent
        </button>
      )}
      <div className="domain-bars" aria-label="Score by domain">
        {c.byDomain.map((d) => (
          <div key={d.domain}>
            <span>{d.domain}</span>
            <b>{d.score === null ? 'N/A' : d.score}</b>
          </div>
        ))}
      </div>
      {error && (
        <p className="alert-inline" role="alert">
          {error}
        </p>
      )}
      {domains.map((d) => {
        const n = issues(d);
        return (
          <DomainDetails key={d} initiallyOpen={n > 0}>
            <summary>
              <span>{d}</span>
              <span className="muted">{n === 0 ? 'No issues' : `${n} to look at`}</span>
            </summary>
            {c.results
              .filter((r) => r.question.domain === d)
              .map(({ question: q, answer: ans, evidence }) => (
                <div key={q.id} className="q-row" data-question={q.id}>
                  <span className="q-id">{q.id}</span>
                  <div>
                    <span className="q-text" id={`q-${q.id}`}>
                      {q.text}
                    </span>
                    <span className="q-meta">
                      <span>Weight {q.weight}</span>
                      {q.mustHave && <span className="q-must">Must-have</span>}
                      {q.evidence && <span>Needs: {EVIDENCE_NAME[q.evidence]}</span>}
                      {evidence && <EvidenceNote check={evidence} />}
                      {!ans && <span className="ev-missing">Not answered</span>}
                    </span>
                  </div>
                  <div className="seg" role="group" aria-labelledby={`q-${q.id}`}>
                    {VALUES.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={ans?.value === opt.value}
                        disabled={!editable}
                        onClick={() => answer(q.id, opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {q.evidence === 'document' && ans && (ans.value === 'yes' || ans.value === 'partial') && (
                    <label className="q-doc">
                      <span>Supporting document dated</span>
                      <input
                        type="date"
                        value={ans.documentOn ?? ''}
                        max={store.today}
                        disabled={!editable}
                        onChange={(e) => docDate(q.id, e.target.value)}
                      />
                    </label>
                  )}
                </div>
              ))}
          </DomainDetails>
        );
      })}
    </Section>
  );
}

/** Opens domains with issues on first render, then leaves open or closed to the reader. */
function DomainDetails({ initiallyOpen, children }: { initiallyOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <details className="q-domain" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      {children}
    </details>
  );
}

type EditKind = 'soc2' | 'pentest' | 'insurance' | 'certification';

export function EvidenceSection({ a }: { a: Assessment }) {
  const store = useStore();
  const v = a.vendor;
  const ev = v.evidence;
  const [editing, setEditing] = useState<EditKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editable = v.status !== 'offboarded';

  const items: { kind: EditKind; title: string; button: string; summary: string }[] = [
    {
      kind: 'soc2',
      title: 'SOC 2 report',
      button: 'Update SOC 2 report',
      summary: ev.soc2
        ? `${ev.soc2.type}, period ended ${formatDate(ev.soc2.periodEnd)}, ${ev.soc2.exceptions} exception${ev.soc2.exceptions === 1 ? '' : 's'}.`
        : 'None on file.',
    },
    {
      kind: 'pentest',
      title: 'Penetration test',
      button: 'Update pen test',
      summary: ev.pentest
        ? `Performed ${formatDate(ev.pentest.performedOn)}, ${ev.pentest.openHighFindings} high finding${ev.pentest.openHighFindings === 1 ? '' : 's'} open.`
        : 'None on file.',
    },
    {
      kind: 'insurance',
      title: 'Cyber insurance',
      button: 'Update insurance',
      summary: ev.insurance
        ? `${formatUsd(ev.insurance.coverageUsd)} cover, expires ${formatDate(ev.insurance.expiresOn)}. Tier ${a.inherent.tier} minimum ${formatUsd(INSURANCE_MINIMUM[a.inherent.tier])}.`
        : 'None on file.',
    },
    {
      kind: 'certification',
      title: 'Certification',
      button: 'Update certification',
      summary: ev.certification
        ? `${ev.certification.name}, valid to ${formatDate(ev.certification.expiresOn)}.`
        : 'None on file.',
    },
  ];

  const save = (patch: Partial<Evidence>, label: string) => {
    const err = store.update(v.id, (x, ctx) => updateEvidence(x, patch, ctx.today), {
      action: 'evidence.updated',
      detail: `${label} updated.`,
    });
    if (err) setError(err);
    else {
      setError(null);
      setEditing(null);
      store.toast(`${label} updated for ${v.name}.`);
    }
  };

  return (
    <Section id="evidence" title="Evidence on file">
      <div className="evidence-grid">
        {items.map((it) => {
          const check = checkEvidence(it.kind, ev, undefined, a.inherent.tier, store.today);
          return (
            <div key={it.kind} className="evidence-item" data-evidence={it.kind}>
              <h3>{it.title}</h3>
              <p>{it.summary}</p>
              <p>
                <EvidenceNote check={check} />
              </p>
              {editable && editing !== it.kind && (
                <button
                  type="button"
                  className="btn btn-sm btn-quiet no-print"
                  onClick={() => setEditing(it.kind)}
                >
                  {it.button}
                </button>
              )}
              {editing === it.kind && (
                <EvidenceForm
                  kind={it.kind}
                  evidence={ev}
                  today={store.today}
                  onCancel={() => setEditing(null)}
                  onSave={save}
                />
              )}
            </div>
          );
        })}
      </div>
      {error && (
        <p className="alert-inline" role="alert">
          {error}
        </p>
      )}
    </Section>
  );
}

function EvidenceForm({
  kind,
  evidence,
  today,
  onSave,
  onCancel,
}: {
  kind: EditKind;
  evidence: Evidence;
  today: string;
  onSave: (patch: Partial<Evidence>, label: string) => void;
  onCancel: () => void;
}) {
  const [a, setA] = useState(() => {
    if (kind === 'soc2') return evidence.soc2?.periodEnd ?? today;
    if (kind === 'pentest') return evidence.pentest?.performedOn ?? today;
    if (kind === 'insurance') return evidence.insurance?.expiresOn ?? today;
    return evidence.certification?.expiresOn ?? today;
  });
  const [b, setB] = useState(() => {
    if (kind === 'soc2') return String(evidence.soc2?.exceptions ?? 0);
    if (kind === 'pentest') return String(evidence.pentest?.openHighFindings ?? 0);
    if (kind === 'insurance') return String(evidence.insurance?.coverageUsd ?? 5_000_000);
    return evidence.certification?.name ?? 'ISO/IEC 27001';
  });
  const [type, setType] = useState<'Type I' | 'Type II'>(evidence.soc2?.type ?? 'Type II');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (kind === 'soc2') onSave({ soc2: { type, periodEnd: a, exceptions: Number(b) || 0 } }, 'SOC 2 report');
    else if (kind === 'pentest')
      onSave({ pentest: { performedOn: a, openHighFindings: Number(b) || 0 } }, 'Pen test');
    else if (kind === 'insurance')
      onSave({ insurance: { expiresOn: a, coverageUsd: Number(b) || 0 } }, 'Insurance');
    else onSave({ certification: { name: b.trim() || 'Certification', expiresOn: a } }, 'Certification');
  };

  const dateLabel = {
    soc2: 'Period end',
    pentest: 'Test date',
    insurance: 'Expires',
    certification: 'Valid to',
  }[kind];
  const bLabel = {
    soc2: 'Exceptions noted',
    pentest: 'High findings still open',
    insurance: 'Coverage (USD)',
    certification: 'Name',
  }[kind];

  return (
    <form className="panel" onSubmit={submit} aria-label={`Update ${kind}`}>
      <div className="form-grid">
        {kind === 'soc2' && (
          <label className="field">
            <span>Report type</span>
            <select value={type} onChange={(e) => setType(e.target.value as 'Type I' | 'Type II')}>
              <option>Type II</option>
              <option>Type I</option>
            </select>
          </label>
        )}
        <label className="field">
          <span>{dateLabel}</span>
          <input type="date" value={a} onChange={(e) => setA(e.target.value)} required />
        </label>
        <label className="field">
          <span>{bLabel}</span>
          <input
            type={kind === 'certification' ? 'text' : 'number'}
            min={0}
            value={b}
            onChange={(e) => setB(e.target.value)}
          />
        </label>
      </div>
      <div className="form-actions">
        <button type="submit" className="btn btn-teal btn-sm">
          Save
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
