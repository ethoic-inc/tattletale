## What changed

## Checklist
- [ ] `npm run typecheck`, `npm test` and `npm run build` pass (and `pytest analysis/tests` if `analysis/` changed)
- [ ] Traps still only ask for a same-site logging URL, and are listed on the disclosure page
- [ ] Nothing here helps an agent avoid detection, and no tuned rules are committed
- [ ] No new personal data, cookies or fingerprint storage; public endpoints still never say which trap or signal fired
- [ ] If `tw.ts` or site markup changed: the automated screen-reader check in `docs/screen-reader-test.md` still passes
