# Handoff

_Last updated 2026-12-02._

## State
- Week 1 scaffold is built and runs locally only. Nothing is deployed, no domain is bought, no cloud account exists.
- Working: token issuing and checking, the trap script, the collector on `wrangler dev` with local D1, the Fernwood Coffee decoy site, the disclosure page, the scripted positive-control bot, the analysis package and notebook (FAKE sample data), and the tests (vitest and pytest).
- Built but not run: the Playwright+Claude harness (needs `ANTHROPIC_API_KEY`) and Browser Use (needs a key and `pip install browser-use`).
- Verified by hand: the scripted run recorded link and form hits and behavior signals (webdriver=1). The honeypot value is cleared before the form submits. Traps are absent from the accessibility tree.

## Decisions Jake needs to make
1. **Name and domain.** Tripwire is taken (Tripwire, Inc.). Candidates with `.com`/`.dev` unregistered per RDAP on 2026-12-02: PromptSnare (recommended: distinctive, says what it does), CanaryPage, DecoyPrompt, SnareTell, AgentTrapper.
2. **GitHub owner.** Currently `jake-bowser/tripwire`, private. It could move to `ethoic-inc` if this should read as company work.
3. **Keys and accounts.** An Anthropic API key for the Claude and Browser Use runs, plus access to OpenAI's agent and Perplexity Comet for manual runs.
4. **Hosting.** Hosted agents can't reach localhost. Real runs against them need an approved deploy of the decoy site (for example a Cloudflare Worker on the chosen domain).

## Next steps
- Run `docs/screen-reader-test.md` with VoiceOver (needs Jake).
- With a key: run each harness agent on each task about 20 times. Export, then point the notebook at `data/export.sql`.
- Week 2: dashboard, more decoy sites, snippet docs.
