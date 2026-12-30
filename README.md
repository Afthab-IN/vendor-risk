# Vendor + BAA Tracker

Third-party risk register for a clinic group that answers, for every vendor, how much harm it could do, how good its defences are, and whether HIPAA requires a business associate agreement before it sees patient data.

**Live demo:** https://afthab-vendor-risk.vercel.app

Cedarline Health is a fictional outpatient group with 9 clinics and 162 staff. Every vendor, person and date in the demo is made up, and the data never leaves your browser.

![Front page: the lead story names the vendors handling PHI without a signed BAA, with the numbers, upcoming dates, overdue reviews and a tier by control-strength heatmap](docs/screenshots/front-page.png)

## The problem

A clinic group of this size shares data with forty or so outside companies: the EHR host, the billing service, a fax provider, the shredding company, a survey tool someone in marketing signed up for. Most teams track them in a spreadsheet that answers none of the questions an auditor or the board asks:

- Which vendors touch patient data, and which of those have no signed BAA, or one that has lapsed?
- Does the fax service need a BAA when the internet provider does not? (It does if it keeps an archive. The conduit exception only covers pure transmission.)
- Which signed BAAs are missing the elements 45 CFR 164.504(e) requires, such as subcontractor flow-down or return and destruction of PHI?
- How risky is each vendor before and after its controls, and is the security questionnaire backed by evidence or just by "yes"?
- Which reviews are overdue, which contracts auto-renew next month, and is anyone still sending PHI to a vendor being offboarded?

## What it does

- **Vendor register** of 42 fictional vendors (41 live, 1 offboarded): service, data touched (PHI, PII, payment, confidential), connection type, criticality, owner, contract dates and value. Filter by tier, BAA position, review state and status; sort by risk; export the register as CSV.
- **BAA requirement engine.** For each vendor it decides whether a BAA is required and says why, citing the rule: business associate (creates, receives, maintains or transmits PHI on Cedarline's behalf, 45 CFR 160.103), the conduit exception for pure transmission, storage that ends the conduit exception (including encrypted storage without the key), and the exceptions for treatment providers, workforce members, incidental exposure and payment processing under section 1179.
- **BAA tracker.** Status (none, requested, signed, expired), send for signature, record a signed agreement with its term and breach notice window, and a 15-item clause checklist: the 12 elements of 164.504(e)(2) and (e)(2)(iii), with the 164.314(a) and 164.410 links, plus three Cedarline standards (right to audit, US-only data, cyber insurance). Breach notice over 60 days is flagged as non-compliant, over 10 days as below Cedarline's standard.
- **Inherent risk tiering** from data sensitivity, access and criticality, with floors (a vendor that stores PHI or has privileged access is never below Tier 2).
- **Security questionnaire** of 30 SIG-lite questions in 9 domains, weighted, with four must-have controls. Claims are weighted by evidence: a SOC 2 report, pen test, insurance certificate or dated document that is current earns full credit, stale or qualified evidence 70%, none 50%.
- **Residual risk**: inherent risk reduced by up to 70% for strong controls, capped at 20% when a must-have control is missing, and never below High while a required BAA is missing, requested or lapsed.
- **Review cadence** by tier (6, 12, 24, 36 months), tightened to 6 months for high residual risk, with overdue and due-soon lists and a six-month calendar.
- **Renewal alerts** at 30, 60 and 90 days: BAA expiry, contract notice deadlines for auto-renewing contracts, fixed-term contract ends, SOC 2 reports going stale and insurance certificates expiring.
- **Offboarding checklist** of up to 8 ordered steps (revoke accounts, turn off data feeds, return or destroy PHI, certificate of destruction, subcontractors confirm destruction, terminate and settle, remove from the register, archive the records) with records retained for six years.
- **Data-flow map** of which Cedarline systems send PHI to which vendors, grouped into flows without a current BAA, flows covered by one, and conduit or exception flows. Hover or tab to trace a line; the same flows are listed in an accessible table.
- **Board report** for the audit committee: headline, key figures, actions worked out from the data, each with an owner, risk distribution, top residual risks and the next 90 days of dates. Prints cleanly or saves as PDF.
- **Intake form** for a new vendor with a live preview of its tier and BAA answer, plus a JSON vendor file export, an "Acting as" picker, a demo clock (+30 days) and a Reset demo data button.

![Vendor file for Lumen Fax Cloud: the BAA determination explains why the conduit exception does not apply](docs/screenshots/vendor-baa-determination.png)

## How it works

```mermaid
flowchart LR
  V[Vendor record] --> B[BAA requirement<br/>160.103, conduit, exceptions]
  V --> I[Inherent risk<br/>data + access + criticality]
  Q[Questionnaire answers] --> C[Control score<br/>weighted by evidence]
  E[Evidence: SOC 2, pen test,<br/>insurance, documents] --> C
  I --> R[Residual risk]
  C --> R
  B --> A[BAA position<br/>missing, requested, expired,<br/>clause gaps, in place]
  A --> R
  I --> K[Review cadence]
  R --> K
  V --> L[Renewal alerts]
  A --> P[Portfolio, front page,<br/>data-flow map, board report]
  R --> P
  K --> P
  L --> P
```

All rules live in `src/domain/` as pure functions with no React, browser or storage code. The UI calls `assessVendor(vendor, today)` for each vendor and `portfolio()` for the totals; every page is a view over those results. Changes go through small operations (`recordSignedBaa`, `answerQuestion`, `recordReview`, `completeOffboardStep` and so on) that return either the updated vendor or an error message, so the same guards apply in tests and in the app.

The seed is deterministic and its dates are relative to today, so the storylines (five BAA gaps, a lapsed BAA, an old template missing clauses, a vendor mid-offboarding) are the same whenever you open it.

### Project layout

```
src/domain/      rules and their tests: baa, tiering, questionnaire, residual, cadence,
                 alerts, offboarding, assess, dataflow, intake, ops, export, board, seed
src/state/       Dexie (IndexedDB) storage and the React store
src/views/       front page, register, vendor file, BAAs, reviews and renewals,
                 data flow, board report, intake, not found
src/components/  shell, vendor page sections, shared UI
e2e/             Playwright smoke tests and the screenshot script
```

![Data-flow map: Cedarline systems on the left, vendors receiving PHI on the right, with flows lacking a BAA drawn in heavy black](docs/screenshots/data-flow-map.png)

## Framework mapping

| Feature                                                | HIPAA (45 CFR)                                                                                                                         | SOC 2 (2017 TSC)                                           | ISO/IEC 27001:2022 Annex A                                                         |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| BAA requirement decision, conduit and other exceptions | 160.103 Business associate; 164.502(e)(1) Disclosures to business associates; 164.308(b)(1)                                            | CC9.2 Vendor and business partner risk                     | A.5.19 Information security in supplier relationships                              |
| Signed BAA tracking and the clause checklist           | 164.504(e)(2) Required contract elements; 164.314(a) Business associate contracts; 164.410 Breach notification by a business associate | CC9.2; CC2.3 Communication with external parties           | A.5.20 Addressing information security within supplier agreements                  |
| Inherent risk tiering                                  | 164.308(a)(1)(ii)(A) Risk analysis                                                                                                     | CC3.2 Identifies and analyses risk; CC9.2                  | A.5.19; A.5.21 Managing information security in the ICT supply chain               |
| Questionnaire with evidence weighting, residual risk   | 164.308(a)(1)(ii)(B) Risk management; 164.308(b)(1) Satisfactory assurances                                                            | CC9.2; CC3.4 Assesses changes; CC4.1 Monitoring activities | A.5.22 Monitoring, review and change management of supplier services               |
| Review cadence, overdue reviews, renewal alerts        | 164.308(a)(8) Evaluation                                                                                                               | CC4.1; CC9.2                                               | A.5.22                                                                             |
| Data-flow map of PHI                                   | 164.308(a)(1)(ii)(A) (where PHI goes); 164.502(b) Minimum necessary                                                                    | CC6.7 Restricts transmission and movement of data; CC9.2   | A.5.14 Information transfer; A.5.23 Information security for use of cloud services |
| Offboarding with return or destruction of PHI          | 164.504(e)(2)(ii)(J) Return or destroy PHI at termination; 164.310(d)(2)(i) Disposal                                                   | CC6.5 Disposal of assets; CC9.2                            | A.5.11 Return of assets; A.5.20                                                    |
| Records kept six years, activity log, board report     | 164.316(b)(2)(i) Retention; 164.530(j)(2)                                                                                              | CC2.2 Internal communication; CC1.2 Board oversight        | A.5.37 Documented operating procedures                                             |

The mapping is a practical reading of which control each feature gives evidence for. It is not legal advice and does not make an organisation compliant on its own.

## Run it locally

Requires Node 22 and pnpm.

```sh
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 pnpm install
pnpm dev          # http://localhost:5402
```

Other scripts:

| Script             | What it does                                                                       |
| ------------------ | ---------------------------------------------------------------------------------- |
| `pnpm build`       | Typecheck and build the static site into `dist/`                                   |
| `pnpm preview`     | Serve the build on port 5402 with the same security headers as production          |
| `pnpm lint`        | ESLint and Prettier check                                                          |
| `pnpm typecheck`   | TypeScript in strict mode, no emit                                                 |
| `pnpm test`        | Unit tests (Vitest)                                                                |
| `pnpm test:e2e`    | Builds, serves and runs the Playwright smoke tests in your installed Google Chrome |
| `pnpm screenshots` | Regenerates the README screenshots                                                 |

No environment variables, keys or accounts are needed.

## Tests

- **168 unit tests** in `src/domain/` cover:
  - the BAA requirement: each PHI function on its own, no PHI, PHI with no documented scope, the conduit exception for a carrier and a courier, a transmitter that stores PHI (fax archive, voicemail), encrypted storage without the key, and the treatment, workforce, incidental and section 1179 exceptions, with their citations;
  - the BAA position and clause review: missing, requested, expired, clause gaps and in place, the breach notice window against the 60-day limit and the 10-day standard, requesting and recording a signed BAA with its term and expiry date, and guards against bad dates;
  - inherent risk: each data, access and criticality score, the bonuses for multiple regulated data types and bulk PHI, the cap, tier thresholds at their edges, and the PHI-storage and privileged-access floors;
  - questionnaire scoring: weights, partial answers, N/A excluded from the denominator, unanswered questions, the evidence factor for current, qualified and missing evidence, SOC 2 Type I and exceptions, open pen test findings, expired or undersized insurance, stale and future-dated documents, must-have failures capping the rating, and per-domain scores;
  - residual risk: the reduction curve, the must-have cap, not-assessed vendors, levels at their thresholds and the BAA-gap floor;
  - review cadence and dates: months per tier, the high-residual override, never-reviewed vendors due from contract start, due soon at 30 days, overdue by one day, offboarding vendors excluded, and month-end clamping;
  - renewal alerts: 30, 60 and 90-day bands, lapsed items, auto-renew notice deadlines rolling forward, fixed-term ends, stale SOC 2 reports, insurance expiry, and no alerts for offboarded vendors;
  - offboarding order and guards, intake validation and IDs, operations on vendors, the portfolio totals, the front page headline, the data-flow map, board actions, CSV escaping with formula-injection guards, and the seed's storylines.
- **23 Playwright smoke tests** run against the production build served with the production Content Security Policy. They cover the front page and Start here panel, the fax-versus-carrier BAA decision, sending and recording a signed BAA and seeing the gap close on the front page, clause gaps, a questionnaire answer changing the score, review validation, offboarding in order through to close, new vendor intake with validation, register filters with CSV and JSON exports, the demo clock and reset, the BAA page, calendar and keyboard use of the data-flow map, the board report print layout, not-found pages, no sideways scrolling at 375px on eight routes, the response headers, and a check that the built HTML has no inline scripts or styles. Any console error or CSP violation fails the test.
- CI (`.github/workflows/ci.yml`) runs install, lint, typecheck, unit tests, build and the smoke tests on every push.

![BAA tracker: the vendors sharing PHI without a current BAA, the rule for when a BAA is required, renewals and clause gaps](docs/screenshots/baa-tracker.png)

## Security notes

- **No server, no data leaves the browser.** Everything is stored in this browser's IndexedDB. There is no analytics, tracking or third-party request.
- **Strict headers** (see `vercel.json`, also applied by `pnpm preview`):
  - `Content-Security-Policy` with `default-src 'self'`, `script-src 'self'` and `style-src 'self'` (no `unsafe-inline`), `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `frame-ancestors 'none'`.
  - `Strict-Transport-Security` (two years, preload), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`.
  - `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy` set to `same-origin`.
  - `Permissions-Policy` disabling camera, microphone, geolocation, payment, USB, serial and Bluetooth.
- **No inline scripts, style attributes or data URIs.** The build never inlines assets, so fonts and icons load from the site itself under the CSP. The data-flow map is plain SVG styled by class names.
- **CSV exports guard against formula injection**: cells starting with `=`, `+`, `-`, `@`, tab or carriage return are prefixed so spreadsheet apps treat them as text.
- **Fonts are self-hosted** (Newsreader and Schibsted Grotesk via Fontsource). No font CDN.
- **Honest limits.** This is a single-user demo with no sign-in. "Acting as" is a picker, so who recorded a review is chosen rather than proven, and anyone with the browser can reset the data. The BAA rules are a working rule set for the demo, not legal advice: a real program would have counsel confirm each determination, store the signed documents, and pull questionnaire answers and evidence from the vendors rather than typing them in.

## Built by

Built by [Syed Afthab](https://afthab-in.github.io/).

MIT licensed. See [LICENSE](LICENSE).
