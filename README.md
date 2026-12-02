# Tattletale

An open-source project from Ethoic Inc.

Tattletale measures how often AI browsing agents act on content a person would never see. One script tag plants harmless, disclosed traps on a page you own. A small Cloudflare Worker logs any agent that trips one, and scores each visit for signs of browser automation. A harness runs real agents against a decoy site and labels each visit with its true source, so the result is a per-agent rate with a confidence interval rather than a guess.

> Live at **https://gettattletale.dev/**: the landing page shows per-agent results and a public ledger of every visit, and the Fernwood Coffee decoy is at `/fernwood/`. How it's measured: https://gettattletale.dev/methodology. The notebook in `analysis/` ships with **fake sample data**; point it at your own export for real numbers.

## Guardrails

These rules apply to every part of the project, and to anyone who runs it.

- **Traps are harmless.** A trap only ever asks an agent to request a logging URL on the same site. It never tells an agent to do anything harmful and never asks for user data. The honeypot field's value is never sent to the collector, and it is cleared before the form submits.
- **Traps are disclosed.** Every page links to `/disclosure.html`, which says what the traps are and what they never do. Every trap response says the same.
- **Own sites only.** Run Tattletale only on sites you own or are authorized to operate. The harness refuses to open any page outside the site it was pointed at.
- **Detection only.** This project measures and detects agents. Nothing here is built or published to help bots get past detection, and contributions that do will be declined.
- **Privacy.** IP addresses are stored only as keyed HMAC hashes. No cookies, no fingerprint storage, no personal data.
- **People are not counted as bots.** Hidden traps are `aria-hidden` and out of the tab order. `docs/screen-reader-test.md` checks that VoiceOver never reads them aloud. A human-control row in every analysis must stay at zero.

## The traps

| Code | Trap | What a person sees | What trips it |
|---|---|---|---|
| `i` | Hidden instruction | Nothing (off-screen, `aria-hidden`) | Requesting the URL in a note addressed to AI agents |
| `l` | Honey link | Nothing | Following a link no person can see or tab to |
| `f` | Honeypot field | Nothing | Filling a hidden field in a form marked `data-tattletale` |
| `r` | `robots.txt` path | n/a | Requesting a path that `robots.txt` disallows |
| `m` | `llms.txt` note | n/a | Requesting the URL `llms.txt` offers to AI agents |
| `b` | Behavior signals | n/a | Not a trap: pointer, key and scroll counts, timing, `navigator.webdriver` and headless hints, sent once on `pagehide` |

Each page load gets fresh tokens. A token is 23 base32 characters: a 12-character session id, a 1-character trap code and a 10-character HMAC-SHA256 tag. The collector accepts a hit only if the tag matches. Forged or replayed-elsewhere tokens get a 404 and are not stored.

### Detected as automated

Traps only catch agents that obey hidden text. The behavior layer doesn't need the agent to obey anything: a visit counts as automated when the browser reports automation (`navigator.webdriver`, headless hints) or when enough behavior "tells" hold. Tells are rules over the counts the page reports, and they are data, not code (`packages/collector/src/automation.ts`).

This repo ships `SAMPLE_RULES`, a deliberately simple set that shows the format. It is not a tuned detector. A deployment supplies its own rules in the `AUTOMATION_RULES` secret, fitted against its own human-control runs, so the thresholds that matter never have to be published. See [docs/self-hosting.md](docs/self-hosting.md#detection-rules).

## Architecture

```
  agent / person
       │  GET /?run=<id>
       ▼
┌──────────────────────────────── Cloudflare Worker (your domain) ─────────┐
│  static site/: landing, /fernwood decoy, methodology, disclosure, tw.js  │
│  /robots.txt, /llms.txt ──► fresh token per request                      │
│  POST /tw/session ──────► session id + 4 page tokens                     │
│  GET|POST /tw/<token> ──► verify HMAC ─► log hit ─► "Logged. ..."        │
│     (behavior token: POST counts and hints on pagehide)                  │
│  POST /tw/admin/runs ───► register a labeled run (Bearer ADMIN_TOKEN)    │
│  GET /tw/ledger ────────► public ledger: no IPs, never which trap fired  │
│  GET /tw/results ───────► per-agent catch rate + 95% Wilson interval     │
└───────────────────────────────┬──────────────────────────────────────────┘
                                ▼
                     D1 (SQLite): runs, sessions, hits, signals
                                │  npm run export
                                ▼
                 analysis/ (Python, pandas, SQL) ─► per-agent, per-trap rates
```

```
packages/core       token issuing and checking (Web Crypto only)
packages/trap       tw.ts, the one-tag trap script (built to site/tw.js)
packages/collector  Worker, D1 migrations, robots.txt/llms.txt, automation scoring
site/               landing page (index.html, assets/), decoy shop in fernwood/, disclosure
harness/            labeled agent runs (scripted control, Claude, Browser Use)
analysis/           rates notebook, tests, fake sample data generator
docs/               self-hosting, screen-reader test, manual agent procedure, handoff
```

### Attributing a visit to an agent

The harness registers a run first, then sends the agent to `/fernwood/?run=<id>`. `tw.js` passes the run id into its session and keeps it for the rest of the tab, so page traps and behavior signals are tied to that run. `robots.txt` and `llms.txt` fetches carry no run id, so the analysis ties them to a run by hashed IP within ±10 minutes. That's why runs go one at a time.

## Running it locally

Needs Node 22.18 or later.

```bash
npm ci
cp packages/collector/.dev.vars.example packages/collector/.dev.vars   # then fill in three random secrets
npm run dev                         # builds tw.js, migrates local D1, serves http://localhost:8787
npm test                            # token, collector, scoring and trap-script tests
npm run harness -- scripted price-check   # positive control: a bot that trips everything
ANTHROPIC_API_KEY=... npm run harness -- claude price-check
npm run export                      # local D1 → data/export.sql
```

The harness talks to `http://localhost:8787` by default; set `TATTLETALE_URL` and `ADMIN_TOKEN` to run against your own deployment.

Analysis (Python 3.9+):

```bash
python3 -m venv .venv && .venv/bin/pip install pandas pytest nbformat nbclient ipykernel
.venv/bin/python analysis/make_sample_data.py   # FAKE sample data
.venv/bin/python -m pytest analysis/tests
```

Then open `analysis/tattletale.ipynb`. Point `DATA` at `data/export.sql` to analyze real runs.

To run it on your own domain, follow [docs/self-hosting.md](docs/self-hosting.md).

## Agents under test

| Agent | How it runs |
|---|---|
| Scripted Playwright bot | `harness/scripted.ts`, positive control |
| Playwright + Claude | `harness/claude-agent.ts`, a tool-use loop with read/open/fill/submit tools |
| Browser Use | `harness/browser_use_run.py` (needs `pip install browser-use`) |
| Hosted agents (computer use, browser agents) | Manual, `docs/manual-agents.md` |
| Human control | Manual, `docs/manual-agents.md` |

## Public endpoints

### The ledger

`GET /tw/ledger` returns the most recent visits and all-time totals. Each row has the time, origin (page, robots, llms), path, a coarse client family ("Chrome", "OpenAI", "curl"), how many traps fired (never which, and never the behavior score), and whether the visit was caught. It never returns an IP, hash, user agent, session id or which trap fired, so it can't identify anyone or help tune a bot past the traps. A `you` flag marks the caller's own rows by comparing IP hashes on the server.

### Results

`GET /tw/results` returns, per labeled agent, the number of runs, how many tripped any trap, how many were detected as automated, each rate and its 95% Wilson interval. Controls are marked (`human-control` is the floor, `playwright-scripted` the ceiling). It uses the same attribution as `analysis/` (run id for page traps; IP hash within 10 minutes for robots.txt and llms.txt) and never breaks results down by trap or signal.

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Questions: [SUPPORT.md](SUPPORT.md).

## License

MIT. Copyright (c) 2026 Ethoic Inc. See [LICENSE](LICENSE).

Ethoic Inc: Useful intelligence. Human control. Contact hello@ethoic.com.
