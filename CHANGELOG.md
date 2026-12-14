# Changelog

## 0.1.0 (2026-12-14)

First public release.

- One-tag trap script (`tw.js`): hidden instruction, honey link, honeypot field, plus behavior signals sent on `pagehide`.
- Cloudflare Worker collector with D1: HMAC-tagged tokens, per-request `robots.txt` and `llms.txt` traps, labeled runs, public ledger and per-agent results with 95% Wilson intervals.
- Automation scoring from a validated rule set. The repo ships `SAMPLE_RULES`; deployments supply tuned rules in the `AUTOMATION_RULES` secret.
- Harness for labeled runs (scripted control, Playwright + Claude with one results row per model, Browser Use) and an analysis package with tests and FAKE sample data.
- Fernwood Coffee decoy site, disclosure page, methodology page, screen-reader false-positive test.
