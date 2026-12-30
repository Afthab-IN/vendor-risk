import { CalendarPlus, ClockCounterClockwise, Plus, Question } from '@phosphor-icons/react';
import { useEffect, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ACTORS, ROLES } from '../domain/seed';
import { longDate } from '../lib/format';
import { useStore } from '../state/store';
import { ConfirmButton } from './ui';

const NAV = [
  { to: '/', label: 'Front page', end: true },
  { to: '/vendors', label: 'Register', end: false },
  { to: '/baa', label: 'BAAs', end: false },
  { to: '/calendar', label: 'Reviews and renewals', end: false },
  { to: '/data-flow', label: 'Data flow', end: false },
  { to: '/board', label: 'Board report', end: false },
];

export function Shell({ children }: { children: ReactNode }) {
  const store = useStore();
  const location = useLocation();

  useEffect(() => {
    document.getElementById('main')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="app">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="masthead">
        <div className="dateline">
          <div className="wrap dateline-inner">
            <p className="dateline-date">
              <time dateTime={store.today}>{store.today ? longDate(store.today) : ''}</time>
              {store.dayOffset > 0 && (
                <span className="dateline-shift"> (demo date, {store.dayOffset} days ahead)</span>
              )}
            </p>
            <div className="dateline-tools">
              <div className="tool-group" role="group" aria-label="Demo date">
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => store.shiftDays(30)}>
                  <CalendarPlus size={15} aria-hidden="true" />
                  +30 days
                </button>
                {store.dayOffset > 0 && (
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => store.resetDays()}>
                    <ClockCounterClockwise size={15} aria-hidden="true" />
                    Back to today
                  </button>
                )}
              </div>
              <label className="actor">
                <span>Acting as</span>
                <select value={store.actor} onChange={(e) => store.setActor(e.target.value)}>
                  {ACTORS.map((a) => (
                    <option key={a} value={a}>
                      {a}, {ROLES[a]}
                    </option>
                  ))}
                </select>
              </label>
              <ConfirmButton
                className="btn-quiet btn-sm"
                confirmLabel="Click again to reset"
                onConfirm={() => void store.resetDemo()}
              >
                Reset demo data
              </ConfirmButton>
              {!store.introOpen && (
                <NavLink to="/" className="btn btn-quiet btn-sm" onClick={() => store.setIntroOpen(true)}>
                  <Question size={15} aria-hidden="true" />
                  What is this?
                </NavLink>
              )}
            </div>
          </div>
        </div>
        <div className="wrap nameplate">
          <NavLink to="/" className="nameplate-title" aria-label="Vendor + BAA Tracker, front page">
            Vendor <span className="nameplate-plus">+</span> BAA Tracker
          </NavLink>
          <p className="nameplate-sub">
            Third-party risk and business associate agreements for Cedarline Health, a fictional nine-clinic
            outpatient group.
          </p>
        </div>
        <div className="wrap">
          <nav className="sections" aria-label="Main">
            <ul>
              {NAV.map((n) => (
                <li key={n.to}>
                  <NavLink to={n.to} end={n.end} className="section-link">
                    {n.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            <NavLink to="/vendors/new" className="btn btn-teal btn-sm section-add">
              <Plus size={15} weight="bold" aria-hidden="true" />
              Add vendor
            </NavLink>
          </nav>
        </div>
      </header>
      {!store.persistent && (
        <p className="wrap banner" role="note">
          This browser blocks local storage, so changes last until you close the tab.
        </p>
      )}
      {store.error && store.status === 'ready' && (
        <p className="wrap banner banner-error" role="alert">
          {store.error}
        </p>
      )}
      <main id="main" tabIndex={-1} className="wrap main">
        {children}
      </main>
      <footer className="wrap colophon">
        <p>
          Every vendor, person and date here is fictional. The register lives in this browser (IndexedDB) and
          nothing is sent anywhere. Not legal advice.
        </p>
        <p>
          Built by <a href="https://afthab-in.github.io/">Syed Afthab</a>.
        </p>
      </footer>
      <div className="toasts" role="status" aria-live="polite">
        {store.toasts.map((t) => (
          <p key={t.id} className="toast">
            {t.message}
          </p>
        ))}
      </div>
    </div>
  );
}
