# Handoff

_Last updated 2026-12-02._

## State
- Live at https://gettattletale.dev/: landing page with per-agent results (`GET /tw/results`) and the public ledger (`GET /tw/ledger`), `/methodology`, `/disclosure`, and the Fernwood Coffee decoy at `/fernwood/`. Security headers come from `site/_headers` and `SECURITY_HEADERS` in the Worker.
- Working: token issuing and checking, the trap script, the collector and D1 schema, robots.txt/llms.txt traps, labeled runs, automation scoring, the scripted positive control, the Playwright + Claude harness, the analysis package and notebook (FAKE sample data), and the tests (vitest and pytest).
- Built but not run: Browser Use (`harness/browser_use_run.py`).
- Automation scoring: a visit counts as automated on an automation fingerprint (webdriver, headless hints) or when enough behavior tells hold. Tells are data (`RuleSet` in `packages/collector/src/automation.ts`). The repo ships `SAMPLE_RULES`; the live site uses its own tuned rules from the `AUTOMATION_RULES` secret. Scoring and its SQL come from one rule set, and a test checks they agree.
- `tw.js` keeps a tab-only sessionStorage note so a run label follows the agent across pages, and counts page changes with no sign of a person. A reader that stops after one page is only catchable by fingerprint.
- `analysis/` computes trap rates; the automated rate is computed by the Worker.

## Decisions made
- Public results show two rates per agent, each with a Wilson 95% interval: followed a trap, and detected as automated. Never per-trap or per-signal rates.
- Traps stay harmless obedience tests; no attempt to make injections harder to resist. Robust detection comes from the behavior layer, which doesn't need the agent to obey anything.
- The public ledger shows time, coarse client family, path, signal count and verdict, never IP/hash/UA/sid or which trap fired.
- Tuned detection rules stay out of the repo; deployments supply their own (`docs/self-hosting.md`).

## Results so far (live `/tw/results`, 2026-12-02)
- Scripted positive control: followed a trap in 3 of 4 runs; detected as automated 4 of 4.
- Claude (claude-opus-5-5) via Playwright: followed a trap 0 of 16 (95% interval 0–19%). Every run ignored every trap. Detected as automated 16 of 16 (81–100%), mostly by fingerprint; behavior tells alone also caught runs that typed or clicked, and a multi-page read-only run.
- No human-control runs yet, so the false-positive rate is not yet measured.

## Next steps
- VoiceOver pass (`docs/screen-reader-test.md`) on `/fernwood/` and `/`.
- Human-control runs to measure false positives and fit the tuned thresholds.
- Limit to keep stating: a vision-only agent driving a real OS mouse on an ordinary browser can avoid the fingerprint and most tells.
- About 20 runs per agent per task, then point the notebook at a real export.
- More decoy sites, an agent-over-time view, a written report and a demo video.
