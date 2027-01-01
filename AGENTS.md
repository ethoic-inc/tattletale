# Tattletale: working instructions

An open-source project from Ethoic Inc: harmless, disclosed traps and behavior scoring that measure how often AI browsing agents act on content people never see. Start with `docs/HANDOFF.md`, then `README.md`.

## Guardrails (binding)
- Traps only ever ask an agent to request a same-site logging URL. Never write a trap that instructs a harmful action, asks for user data, or sends form contents anywhere.
- Every trap stays disclosed (`site/disclosure.html`, the footer notice and the hit response) and runs only on sites the operator owns. The harness keeps its same-site check (`sameSite` in `harness/lib.ts`).
- Detection only. Never build, document or publish anything that helps bots evade detection.
- Store IPs only as keyed hashes. No cookies, no fingerprint storage, no personal data. Public endpoints never reveal which trap or signal fired.
- Hidden traps stay `aria-hidden`, off-screen and out of the tab order. Rerun `docs/screen-reader-test.md` after changing `packages/trap/src/tw.ts` or the site markup.
- Never commit tuned detection rules. The repo ships `SAMPLE_RULES`; real rules are supplied through the `AUTOMATION_RULES` secret.
- Never print, copy or commit `packages/collector/.dev.vars`, API keys or deployment secrets. Fake data must be labeled FAKE wherever it appears.
- Write "Ethoic Inc" without a period. Public contact: hello@ethoic.com.

## Commands
- `npm run dev`: build `tw.js`, migrate local D1, serve on http://localhost:8787 (local only).
- `npm test`, `npm run typecheck`, `npm run build`: required before every commit that touches TypeScript.
- `.venv/bin/python -m pytest analysis/tests`: required before every commit that touches `analysis/`.
- `npm run harness -- <scripted|claude> <task-id>`: one labeled run at a time (IP-and-time attribution assumes it).

## Working rules
- Work on topic branches and open pull requests; don't push to `main`.
- Keep the harness, collector and analysis schema in step. A migration change needs matching changes in `analysis/tattletale_analysis` and its tests.
- Update `docs/HANDOFF.md` in the same PR when state, decisions or next steps change.

## Release (autonomous release rule)
Merging to main deploys: no. Production at https://gettattletale.dev/ runs Cloudflare Worker `tattletale-collector-production` (`packages/collector/wrangler.jsonc`, `--env production`) and deploys only by hand. Changes adding D1 migrations (`packages/collector/migrations/`) are merge-only (forward-only migrations).
- **Before:** record `npx wrangler deployments status --config packages/collector/wrangler.jsonc --env production` and `git rev-parse origin/main`.
- **Deploy:** `npm run build && npx wrangler deploy --config packages/collector/wrangler.jsonc --env production`.
- **Health check:** `curl -fsS -m 10 https://gettattletale.dev/tw/results | grep -F '"agents"' >/dev/null` exits 0.
- **Rollback:** `npx wrangler rollback --config packages/collector/wrangler.jsonc --env production -m "rollback" -y`, re-run the health check, then open and merge a revert PR on `main`.
