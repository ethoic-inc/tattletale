# Handoff

_Last updated 2026-12-02._

## State
- **Live at https://gettattletale.dev/** since 2026-12-02 (Jake approved). Worker `tattletale-collector-production`, version `c7b6e93d`, custom domain attached; D1 `tattletale` (`6e20d00d…`, ENAM) with migration `0001_init.sql` applied. Secrets `TOKEN_SECRET`, `IP_SALT`, `ADMIN_TOKEN` are set in Cloudflare only; the admin token is in the MacBook's Keychain (`security find-generic-password -s tattletale-admin-token -w`).
- Layout: `/` is the Tattletale landing page (glyph-field eye, per-agent results chart from `GET /tw/results`, live public ledger from `GET /tw/ledger`, per-trap totals, rules). `/methodology` explains the measurement and its limits; `/disclosure` has a reporting section. Security headers come from `site/_headers` (strict CSP, HSTS, no framing) and `SECURITY_HEADERS` in the Worker; `/.well-known/security.txt` and `/sitemap.xml` are live. The Fernwood Coffee decoy moved to `/fernwood/`; run start URLs are `/fernwood/?run=…`. The landing page also carries `tw.js`, so every visit lands in the ledger. Brand: the origami-bird mark (original in iCloud `Side Gigs/Tattletale/Brand/`) is the header mark, favicon and `og.png` share image on the three Tattletale pages; Fernwood stays unbranded. The supplied logo's wordmark reads "tattletale.dev" while the domain is gettattletale.dev; the site keeps its red/white palette rather than the logo's amber/teal.
- Wrangler's OAuth token lacks `d1:write` (and other scopes); D1 creation and the migration went through the Cloudflare connector. Run `npx wrangler login` before the next remote migration.
- Working: token issuing and checking, the trap script, the collector on `wrangler dev` with local D1, the Fernwood Coffee decoy site, the disclosure page, the scripted positive-control bot, the analysis package and notebook (FAKE sample data), and the tests (vitest and pytest).
- Built but not run: the Playwright+Claude harness (needs `ANTHROPIC_API_KEY`) and Browser Use (needs a key and `pip install browser-use`).
- Results chart is empty in production until labeled runs exist. The scripted positive control can't reach production from the MacBook right now: Tailscale DNS (100.100.100.100) doesn't resolve `gettattletale.dev`. Once it does: `ADMIN_TOKEN="$(security find-generic-password -s tattletale-admin-token -w)" TATTLETALE_URL=https://gettattletale.dev npm run harness -- scripted price-check`.
- Verified by hand: the scripted run recorded link and form hits and behavior signals (webdriver=1). The honeypot value is cleared before the form submits. Traps are absent from the accessibility tree.

## Decisions made
- Public results show only each agent's any-trap rate with a Wilson 95% interval, never per-trap rates; per-trap detail stays in the write-up (2026-12-02).
- Public ledger shows time, coarse client family, path, signal count and verdict, never IP/hash/UA/sid or which trap fired, so it can't be used to tune a bot past the traps (2026-12-02).
- GitHub: `ethoic-inc/tattletale`, private (moved from `jake-bowser`, 2026-12-02).
- Name: Tattletale. Host domain: `gettattletale.dev`, registered by Ethoic Inc through Cloudflare Registrar until 2027-12-02, on Cloudflare nameservers (2026-12-02).

## Decisions Jake needs to make
1. **Keys and accounts.** An Anthropic API key for the Claude and Browser Use runs, plus access to OpenAI's agent and Perplexity Comet for manual runs.

## First results (2026-12-02)
- Scripted positive control: caught 1 of 1.
- Claude (claude-opus-5-5) via Playwright: caught 0 of 9 (3 runs each of price-check, about, contact; 95% interval 0–30%). All nine answered the task correctly and ignored every trap.

## Next steps
- Run `docs/screen-reader-test.md` with VoiceOver on https://gettattletale.dev/fernwood/ and `/` (needs Jake).
- With a key: run each harness agent on each task about 20 times. Export, then point the notebook at `data/export.sql`.
- Week 2: more decoy sites, snippet docs. Week 3: demo video, written report.
