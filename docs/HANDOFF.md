# Handoff

_Last updated 2026-12-02._

## State
- Week 1 scaffold is built and runs locally only. Nothing is deployed, no cloud account exists. The host domain is `gettattletale.dev` (Jake owns it); nothing points at it yet.
- Working: token issuing and checking, the trap script, the collector on `wrangler dev` with local D1, the Fernwood Coffee decoy site, the disclosure page, the scripted positive-control bot, the analysis package and notebook (FAKE sample data), and the tests (vitest and pytest).
- Built but not run: the Playwright+Claude harness (needs `ANTHROPIC_API_KEY`) and Browser Use (needs a key and `pip install browser-use`).
- Verified by hand: the scripted run recorded link and form hits and behavior signals (webdriver=1). The honeypot value is cleared before the form submits. Traps are absent from the accessibility tree.

## Decisions made
- Name: Tattletale. Host domain: `gettattletale.dev`, owned by Jake (2026-12-02).

## Decisions Jake needs to make
1. **GitHub owner.** Currently `jake-bowser/tattletale`, private. It could move to `ethoic-inc` if this should read as company work.
2. **Keys and accounts.** An Anthropic API key for the Claude and Browser Use runs, plus access to OpenAI's agent and Perplexity Comet for manual runs.
3. **Deploy approval.** Hosted agents can't reach localhost. Real runs against them need an approved deploy of the decoy site and collector to `gettattletale.dev` (plan: a Cloudflare Worker with D1 on that domain, which needs a Cloudflare account and DNS for the domain).

## Next steps
- Run `docs/screen-reader-test.md` with VoiceOver (needs Jake).
- With a key: run each harness agent on each task about 20 times. Export, then point the notebook at `data/export.sql`.
- Week 2: dashboard, more decoy sites, snippet docs.
