import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { assessBaaRequirement } from '../domain/baa';
import { TIER_CADENCE_MONTHS } from '../domain/cadence';
import { SYSTEMS } from '../domain/dataflow';
import { addYears } from '../domain/dates';
import { ACCESS_LABEL, DATA_LABEL } from '../domain/export';
import {
  createVendor,
  nextVendorId,
  validateIntake,
  type IntakeErrors,
  type IntakeInput,
} from '../domain/intake';
import { inherentRisk } from '../domain/tiering';
import type {
  AccessLevel,
  Category,
  Criticality,
  DataType,
  PhiException,
  PhiFunction,
} from '../domain/types';
import { TierPips } from '../components/ui';
import { useStore } from '../state/store';
import { BASIS_LABEL } from './Baas';

const CATEGORIES: Category[] = [
  'Clinical systems',
  'Revenue cycle',
  'Patient communication',
  'Records and documents',
  'IT and security',
  'Network and telecom',
  'Professional services',
  'HR and workforce',
  'Facilities and supplies',
];
const DATA: DataType[] = ['phi', 'pii', 'payment', 'confidential'];
const FUNCTIONS: PhiFunction[] = ['creates', 'receives', 'maintains', 'transmits'];
const ACCESS: AccessLevel[] = ['none', 'portal', 'file-transfer', 'api', 'network', 'privileged'];
const CRIT: Criticality[] = ['low', 'moderate', 'high', 'critical'];
const EXCEPTIONS: { value: PhiException | ''; label: string }[] = [
  { value: '', label: 'None of these' },
  { value: 'treatment-provider', label: 'A health care provider receiving PHI for treatment' },
  { value: 'workforce', label: 'Staff working under Cedarline’s direct control' },
  { value: 'incidental', label: 'Only incidental exposure (cleaning, maintenance)' },
  { value: 'financial-1179', label: 'A bank or card processor only processing payments' },
];

const cap = (s: string) => s[0]?.toUpperCase() + s.slice(1);

export default function NewVendor() {
  const store = useStore();
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<IntakeErrors>({});
  const [f, setF] = useState<IntakeInput>(() => ({
    name: '',
    service: '',
    category: 'Clinical systems',
    owner: '',
    website: '',
    dataTypes: [],
    phiFunctions: [],
    persistentStorage: false,
    exception: null,
    volume: 'moderate',
    sources: [],
    access: 'none',
    criticality: 'moderate',
    startedOn: store.today,
    renewsOn: addYears(store.today, 1),
    autoRenew: true,
    noticeDays: 60,
    annualValueUsd: 0,
  }));
  const set = <K extends keyof IntakeInput>(k: K, v: IntakeInput[K]) => setF((cur) => ({ ...cur, [k]: v }));
  const toggle = <T,>(list: T[], item: T, on: boolean): T[] =>
    on ? [...new Set([...list, item])] : list.filter((x) => x !== item);

  const phi = f.dataTypes.includes('phi');
  const preview = useMemo(() => {
    const draft = createVendor({ ...f, name: f.name || 'New vendor' }, 'preview');
    return { baa: assessBaaRequirement(draft), inherent: inherentRisk(draft) };
  }, [f]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const errs = validateIntake(
      f,
      store.vendors.map((v) => v.name),
    );
    setErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) {
      window.requestAnimationFrame(() => {
        formRef.current
          ?.querySelector<HTMLElement>(`[data-field="${first}"] input, [data-field="${first}"] select`)
          ?.focus();
      });
      return;
    }
    const id = nextVendorId(store.vendors.map((v) => v.id));
    store.addVendor(createVendor(f, id));
    store.toast(`${f.name.trim()} added to the register as ${id}.`);
    navigate(`/vendors/${id}`);
  };

  const err = (k: keyof IntakeInput) =>
    errors[k] ? (
      <span className="field-error" id={`err-${k}`}>
        {errors[k]}
      </span>
    ) : null;
  const aria = (k: keyof IntakeInput) =>
    errors[k] ? { 'aria-invalid': true as const, 'aria-describedby': `err-${k}` } : {};

  return (
    <>
      <header className="page-head">
        <p className="kicker">Intake</p>
        <h1 className="page-title">Add a vendor</h1>
        <p className="deck">
          Describe what the vendor touches and how it connects. The tier and the BAA answer update as you go.
        </p>
      </header>
      <div className="article">
        <form ref={formRef} className="article-main" onSubmit={onSubmit} noValidate aria-label="New vendor">
          <section className="section" aria-labelledby="who">
            <h2 id="who">The vendor</h2>
            <div className="form-grid">
              <label className="field" data-field="name">
                <span>Vendor name</span>
                <input
                  type="text"
                  value={f.name}
                  onChange={(e) => set('name', e.target.value)}
                  {...aria('name')}
                />
                {err('name')}
              </label>
              <label className="field" data-field="service">
                <span>Service</span>
                <input
                  type="text"
                  value={f.service}
                  onChange={(e) => set('service', e.target.value)}
                  {...aria('service')}
                />
                {err('service')}
              </label>
              <label className="field">
                <span>Category</span>
                <select value={f.category} onChange={(e) => set('category', e.target.value as Category)}>
                  {CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="field" data-field="owner">
                <span>Cedarline owner</span>
                <input
                  type="text"
                  value={f.owner}
                  onChange={(e) => set('owner', e.target.value)}
                  {...aria('owner')}
                />
                {err('owner')}
              </label>
              <label className="field">
                <span>Website</span>
                <input
                  type="text"
                  value={f.website}
                  placeholder="vendor.example"
                  onChange={(e) => set('website', e.target.value)}
                />
              </label>
            </div>
          </section>

          <section className="section" aria-labelledby="data">
            <h2 id="data">Data and access</h2>
            <fieldset>
              <legend>Cedarline data it touches</legend>
              <div className="btn-row">
                {DATA.map((d) => (
                  <label key={d} className="check">
                    <input
                      type="checkbox"
                      checked={f.dataTypes.includes(d)}
                      onChange={(e) => set('dataTypes', toggle(f.dataTypes, d, e.target.checked))}
                    />
                    {DATA_LABEL[d]}
                  </label>
                ))}
              </div>
            </fieldset>
            {phi && (
              <div className="panel">
                <h3>Patient data (PHI)</h3>
                <label className="field" data-field="exception">
                  <span>Does an exception apply?</span>
                  <select
                    value={f.exception ?? ''}
                    onChange={(e) => set('exception', (e.target.value || null) as PhiException | null)}
                  >
                    {EXCEPTIONS.map((x) => (
                      <option key={x.value} value={x.value}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                </label>
                {!f.exception && (
                  <>
                    <fieldset data-field="phiFunctions" className="section-tight">
                      <legend>On Cedarline’s behalf, the vendor</legend>
                      <div className="btn-row">
                        {FUNCTIONS.map((fn) => (
                          <label key={fn} className="check">
                            <input
                              type="checkbox"
                              checked={f.phiFunctions.includes(fn)}
                              onChange={(e) =>
                                set('phiFunctions', toggle(f.phiFunctions, fn, e.target.checked))
                              }
                            />
                            {cap(fn)} PHI
                          </label>
                        ))}
                      </div>
                      {err('phiFunctions')}
                    </fieldset>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={f.persistentStorage}
                        onChange={(e) => set('persistentStorage', e.target.checked)}
                      />
                      Keeps PHI after delivering it (archives, mailboxes, backups, logs)
                    </label>
                    <fieldset data-field="sources">
                      <legend>Where the PHI comes from</legend>
                      <div className="btn-row">
                        {SYSTEMS.map((s) => (
                          <label key={s.id} className="check">
                            <input
                              type="checkbox"
                              checked={f.sources.includes(s.id)}
                              onChange={(e) => set('sources', toggle(f.sources, s.id, e.target.checked))}
                            />
                            {s.label}
                          </label>
                        ))}
                      </div>
                      {err('sources')}
                    </fieldset>
                  </>
                )}
                <label className="field">
                  <span>Volume of patient records</span>
                  <select
                    value={f.volume}
                    onChange={(e) => set('volume', e.target.value as IntakeInput['volume'])}
                  >
                    <option value="low">Low (a few patients)</option>
                    <option value="moderate">Moderate</option>
                    <option value="bulk">Bulk (more than 10,000 patients)</option>
                  </select>
                </label>
              </div>
            )}
            <div className="form-grid section-tight">
              <label className="field">
                <span>Connection to Cedarline</span>
                <select value={f.access} onChange={(e) => set('access', e.target.value as AccessLevel)}>
                  {ACCESS.map((x) => (
                    <option key={x} value={x}>
                      {ACCESS_LABEL[x]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Business criticality</span>
                <select
                  value={f.criticality}
                  onChange={(e) => set('criticality', e.target.value as Criticality)}
                >
                  {CRIT.map((x) => (
                    <option key={x} value={x}>
                      {cap(x)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section className="section" aria-labelledby="contract">
            <h2 id="contract">Contract</h2>
            <div className="form-grid">
              <label className="field" data-field="startedOn">
                <span>Starts</span>
                <input
                  type="date"
                  value={f.startedOn}
                  onChange={(e) => set('startedOn', e.target.value)}
                  {...aria('startedOn')}
                />
                {err('startedOn')}
              </label>
              <label className="field" data-field="renewsOn">
                <span>Term ends</span>
                <input
                  type="date"
                  value={f.renewsOn}
                  onChange={(e) => set('renewsOn', e.target.value)}
                  {...aria('renewsOn')}
                />
                {err('renewsOn')}
              </label>
              <label className="field" data-field="noticeDays">
                <span>Notice period (days)</span>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={f.noticeDays}
                  onChange={(e) => set('noticeDays', Number(e.target.value))}
                  {...aria('noticeDays')}
                />
                {err('noticeDays')}
              </label>
              <label className="field" data-field="annualValueUsd">
                <span>Annual value (USD)</span>
                <input
                  type="number"
                  min={0}
                  value={f.annualValueUsd}
                  onChange={(e) => set('annualValueUsd', Number(e.target.value))}
                  {...aria('annualValueUsd')}
                />
                {err('annualValueUsd')}
              </label>
            </div>
            <label className="check section-tight">
              <input
                type="checkbox"
                checked={f.autoRenew}
                onChange={(e) => set('autoRenew', e.target.checked)}
              />
              Renews automatically unless notice is given
            </label>
          </section>

          <div className="form-actions section">
            <button type="submit" className="btn btn-teal">
              Add to the register
            </button>
            <Link to="/vendors" className="btn btn-quiet">
              Cancel
            </Link>
          </div>
        </form>

        <aside className="sidebar" aria-labelledby="preview-title" aria-live="polite">
          <h2 id="preview-title">As entered</h2>
          <dl className="facts">
            <div>
              <dt>Inherent tier</dt>
              <dd data-testid="preview-tier">
                <TierPips tier={preview.inherent.tier} />
              </dd>
            </div>
            <div>
              <dt>Score</dt>
              <dd className="num">
                {preview.inherent.data} + {preview.inherent.access} + {preview.inherent.criticality} ={' '}
                {preview.inherent.score}
              </dd>
            </div>
            <div>
              <dt>BAA</dt>
              <dd data-testid="preview-baa">
                <strong>{preview.baa.required ? 'Required' : 'Not required'}</strong>
                <span className="cell-sub">{BASIS_LABEL[preview.baa.basis]}</span>
              </dd>
            </div>
            <div>
              <dt>Reviewed every</dt>
              <dd>{TIER_CADENCE_MONTHS[preview.inherent.tier]} months</dd>
            </div>
          </dl>
          <p className="muted section-tight">{preview.baa.explanation}</p>
          {preview.inherent.floors.map((x) => (
            <p key={x} className="note">
              {x}
            </p>
          ))}
        </aside>
      </div>
    </>
  );
}
