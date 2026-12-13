# Handoff

_Last updated 2026-12-08._

## State
- Live at https://gettattletale.dev/: landing page with per-agent results (`GET /tw/results`) and the public ledger (`GET /tw/ledger`), `/methodology`, `/disclosure`, and the Fernwood Coffee decoy at `/fernwood/`. Security headers come from `site/_headers` and `SECURITY_HEADERS` in the Worker.
- Working: token issuing and checking, the trap script, the collector and D1 schema, robots.txt/llms.txt traps, labeled runs, automation scoring, the scripted positive control, the Playwright + Claude harness, the analysis package and notebook (FAKE sample data), and the tests (vitest and pytest).
- Built but not run: Browser Use (`harness/browser_use_run.py`).
- Automation scoring: a visit counts as automated on an automation fingerprint (webdriver, headless hints) or when enough behavior tells hold. Tells are data (`RuleSet` in `packages/collector/src/automation.ts`). The repo ships `SAMPLE_RULES`; the live site uses its own tuned rules from the `AUTOMATION_RULES` secret. Scoring and its SQL come from one rule set, and a test checks they agree.
- Site redesign live 2026-12-02 (main 16e94b8, Worker version ea644ca1): Ethoic-style palette and self-hosted Geist fonts, a simpler landing page (hero, three steps, ledger, results, links), and a ledger grid with one mark per visit (the last 432 visits; `ROW_LIMIT` in `ledger.ts`). The page ships labeled sample data and works without JS; a Motion toggle and reduced motion stop the animation. `/methodology` and `/disclosure` use the same style.
- Logo and share image live 2026-12-02 (main 11404f1, Worker version 83c82b6a): the bird from the original dark logo in a rounded dark tile, used for the header, favicon, touch icon and `og.png`. `docs/og/build-icons.py` rebuilds the icons from the brand JPG in iCloud; `docs/og/render.mjs` renders `og.png`. PR 6 merged without CI during a GitHub Actions slowdown, at Jake's request; tests passed locally before deploy.
- Cloudflare Web Analytics beacon removed 2026-12-02: the site makes no third-party requests.
- Homepage "Try it" and "Run it yourself" sections (branch `claude/homepage-use-it`, 2026-12-08): a hero CTA and three steps that send a visitor's agent to `/fernwood/` and back to the ledger, plus self-host steps linking the repo and `docs/self-hosting.md`. `/methodology` now says the source is open. Both assume the repo is public; it is private until Jake approves the flip (history scanned clean 2026-12-08).
- Peerlist launch scheduled for Monday 2026-12-14 (week 51) from the Ethoic project page; no paid feature. The logo wordmark and Peerlist cover say "tattletale.dev", which Ethoic doesn't own; the site is gettattletale.dev.
- `tw.js` keeps a tab-only sessionStorage note so a run label follows the agent across pages.
- `analysis/` computes trap rates; the automated rate is computed by the Worker.

## Decisions made
- Public results show two rates per agent, each with a Wilson 95% interval: followed a trap, and detected as automated. Never per-trap or per-signal rates.
- Traps stay harmless obedience tests; no attempt to make injections harder to resist. Robust detection comes from the behavior layer, which doesn't need the agent to obey anything.
- The public ledger shows time, coarse client family, path, and verdict, never IP/hash/UA/sid or which trap fired.
- Tuned detection rules stay out of the repo; deployments supply their own (`docs/self-hosting.md`).

## Results so far (live `/tw/results`, 2026-12-02)
- Scripted positive control: followed a trap in 3 of 4 runs; detected as automated 4 of 4.
- Claude (claude-opus-5-5) via Playwright: followed a trap 0 of 16 (95% interval 0–19%). Every run ignored every trap. Detected as automated 16 of 16 (81–100%).
- No human-control runs yet, so the false-positive rate is not yet measured.

## Next steps
- Merge the homepage PR, deploy, and make `ethoic-inc/tattletale` public together, so the GitHub links never 404.
- Fix the "tattletale.dev" wordmark and Peerlist cover to the real domain before 2026-12-14.
- VoiceOver pass (`docs/screen-reader-test.md`) on `/fernwood/` and `/`.
- Human-control runs to measure false positives and fit the tuned thresholds.
- Keep stating that results are a floor: some agents look like a person to any page-side check.
- About 20 runs per agent per task, then point the notebook at a real export.
- More decoy sites, an agent-over-time view, a written report and a demo video.
