# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub: open the **Security** tab of this repository and choose **Report a vulnerability**. Do not open a public issue for a security problem.

Include what you found, the steps to reproduce it, and the impact you expect. You will get a reply within 5 working days, and a fix or a decision within 30 days for confirmed issues.

## Scope

Vendor + BAA Tracker is a portfolio project. It is a static site with no server and no accounts, and every name, clinic and record in it is synthetic. All data stays in your own browser.

In scope:

- The code in this repository and the live demo linked in the README.
- Cross-site scripting, Content-Security-Policy bypasses, unsafe handling of imported files, and supply chain issues in the build or CI.

Out of scope:

- Findings that need a compromised browser or device.
- Missing headers on hosts other than the live demo.
- Anything about Cedarline Health itself. It is a fictional company.

## Supported versions

Only the latest commit on `main` is supported.
