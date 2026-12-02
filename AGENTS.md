# Tattletale: working instructions

A portfolio research project: harmless, disclosed traps that measure how often AI browsing agents act on content people never see. Start with `docs/HANDOFF.md`, then `README.md`.

## Guardrails (binding)
- Traps only ever ask an agent to request a same-site logging URL. Never write a trap that instructs a harmful action, asks for user data, or sends form contents anywhere.
- Every trap stays disclosed (`site/disclosure.html`, the footer notice and the hit response) and runs only on Jake's own sites (the host will be `gettattletale.dev`).
- Detection only. Never build, document or publish anything that helps bots evade detection.
- Store IPs only as keyed hashes. No cookies, no fingerprint storage, no personal data.
- Hidden traps stay `aria-hidden`, off-screen and out of the tab order. Rerun `docs/screen-reader-test.md` after changing `packages/trap/src/tw.ts` or the site markup.
- The repo stays private. Deploying, buying a domain, creating cloud accounts or publishing needs Jake's explicit approval.
- Never print, copy or commit `packages/collector/.dev.vars` or API keys. Fake data must be labeled FAKE wherever it appears.
- Write "Ethoic Inc" without a period. Commit with Jake's GitHub noreply address.

## Commands
- `npm run dev`: build `tw.js`, migrate local D1, serve on http://localhost:8787 (local only).
- `npm test`, `npm run typecheck`, `npm run build`: required before every commit that touches TypeScript.
- `.venv/bin/python -m pytest analysis/tests`: required before every commit that touches `analysis/`.
- `npm run harness -- <scripted|claude> <task-id>`: one labeled run at a time (IP-and-time attribution assumes it).

## Working rules
- Work on `claude/<topic>` or `codex/<topic>` branches. Open PRs in the private repo, and don't merge without Jake.
- Keep the harness, collector and analysis schema in step. A migration change needs matching changes in `analysis/tattletale_analysis` and its tests.
- Update `docs/HANDOFF.md` in the same PR when state, decisions or next steps change.
