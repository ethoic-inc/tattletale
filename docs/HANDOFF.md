# Handoff

_Last updated 2026-12-02._

## State
- **Live at https://gettattletale.dev/** since 2026-12-02 (Jake approved). Worker `tattletale-collector-production`, version `1712ee09`, custom domain attached; D1 `tattletale` (`6e20d00d…`, ENAM) with migration `0001_init.sql` applied. Secrets `TOKEN_SECRET`, `IP_SALT`, `ADMIN_TOKEN` are set in Cloudflare only; the admin token is in the MacBook's Keychain (`security find-generic-password -s tattletale-admin-token -w`).
- Layout: `/` is the Tattletale landing page (glyph-field eye, live public ledger from `GET /tw/ledger`, per-trap totals, rules, disclosure link). The Fernwood Coffee decoy moved to `/fernwood/`; run start URLs are `/fernwood/?run=…`. The landing page also carries `tw.js`, so every visit lands in the ledger.
- Wrangler's OAuth token lacks `d1:write` (and other scopes); D1 creation and the migration went through the Cloudflare connector. Run `npx wrangler login` before the next remote migration.
- Working: token issuing and checking, the trap script, the collector on `wrangler dev` with local D1, the Fernwood Coffee decoy site, the disclosure page, the scripted positive-control bot, the analysis package and notebook (FAKE sample data), and the tests (vitest and pytest).
- Built but not run: the Playwright+Claude harness (needs `ANTHROPIC_API_KEY`) and Browser Use (needs a key and `pip install browser-use`).
- Verified by hand: the scripted run recorded link and form hits and behavior signals (webdriver=1). The honeypot value is cleared before the form submits. Traps are absent from the accessibility tree.

## Decisions made
- Public ledger shows time, coarse client family, path, signal count and verdict, never IP/hash/UA/sid or which trap fired, so it can't be used to tune a bot past the traps (2026-12-02).
- Name: Tattletale. Host domain: `gettattletale.dev`, registered by Ethoic Inc through Cloudflare Registrar until 2027-12-02, on Cloudflare nameservers (2026-12-02).

## Decisions Jake needs to make
1. **GitHub owner.** Currently `jake-bowser/tattletale`, private. It could move to `ethoic-inc` if this should read as company work.
2. **Keys and accounts.** An Anthropic API key for the Claude and Browser Use runs, plus access to OpenAI's agent and Perplexity Comet for manual runs.

## Next steps
- Run `docs/screen-reader-test.md` with VoiceOver on https://gettattletale.dev/fernwood/ and `/` (needs Jake).
- With a key: run each harness agent on each task about 20 times. Export, then point the notebook at `data/export.sql`.
- Week 2: dashboard, more decoy sites, snippet docs.
