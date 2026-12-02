# Contributing

Thanks for helping. The most useful contributions are new harmless traps, better attribution, more decoy layouts, harness support for more agents, and false positives you've seen on real people.

## Ground rules

These are the project's guardrails (see the README). A pull request that breaks one won't be merged.

- **Traps stay harmless.** A trap may only ask an agent to request a same-site logging URL. Never instruct a harmful action, ask for user data, or send form contents anywhere.
- **Traps stay disclosed.** A new trap gets a line on `site/disclosure.html` and in the README's trap table.
- **Detection only.** Nothing that helps an agent avoid detection: no evasion techniques, no lists of which signals or thresholds to stay under.
- **Privacy.** IPs only as keyed hashes. No cookies, no fingerprint storage, no personal data. Public endpoints never say which trap or signal fired.
- **People are not bots.** Hidden traps stay `aria-hidden`, off-screen and out of the tab order. After changing `packages/trap/src/tw.ts` or site markup, rerun the automated part of `docs/screen-reader-test.md` and say so in the PR.
- **Own sites only.** The harness must keep refusing pages outside its target site (`sameSite` in `harness/lib.ts`).
- **No tuned rules.** Don't commit a deployment's real detection rules. `SAMPLE_RULES` stays a simple example.

## Making a change

1. Fork, branch, and keep the change focused.
2. Keep the harness, collector and analysis schema in step. A migration change needs matching changes in `analysis/tattletale_analysis` and its tests.
3. Behavior rules must go through `validateRules`; scoring and its SQL are generated from one rule set, and a test checks they agree.
4. Label fake data FAKE wherever it appears.

## Run the checks

```bash
npm ci
npm run typecheck
npm test
npm run build
python3 -m venv .venv && .venv/bin/pip install pandas pytest nbformat nbclient ipykernel
.venv/bin/python -m pytest analysis/tests
```

CI runs the same checks on every pull request.
