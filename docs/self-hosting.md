# Self-hosting Tattletale

This guide puts Tattletale on a domain you own, on your own Cloudflare account. It takes about twenty minutes if you already use Cloudflare.

## Before you start: the conditions

Running Tattletale means planting hidden content on a site. Do it only on these terms. They are the same rules the project holds itself to.

1. **Your own site.** Only on a domain you own or are authorized to operate. Never on someone else's site, and never to trap agents acting for people on sites they don't control.
2. **Harmless traps.** Every trap only asks an agent to request a same-site logging URL. If you edit the trap text (`packages/trap/src/tw.ts`, `packages/collector/src/trapfiles.ts`), it must still never tell an agent to do anything harmful and never ask for user data.
3. **Disclosed.** Keep `site/disclosure.html` (edit it to name your site and contact) and keep the footer link to it on every page that loads `tw.js`. Trap responses already point there.
4. **People first.** Keep hidden traps `aria-hidden`, off-screen and out of the tab order, and run `docs/screen-reader-test.md` on your pages before you trust any numbers. Measure human-control visits; a person counted as a bot is a bug.
5. **Privacy.** Don't add cookies, fingerprint storage or personal data. If your site is subject to privacy law, describe the logging in your privacy notice; IPs are stored only as keyed HMAC hashes, but you are still the operator.

## What you need

- A Cloudflare account with your domain on Cloudflare nameservers.
- Node 22.18 or later, and this repo cloned with `npm ci`.
- `npx wrangler login`, with permission to edit Workers and D1.

## 1. Create the database

```bash
cd packages/collector
npx wrangler d1 create tattletale
```

Copy the `database_id` it prints.

## 2. Point the config at your domain

In `packages/collector/wrangler.jsonc`, under `env.production`:

- set `routes[0].pattern` to your domain (for example `"pattern": "agents.example.com", "custom_domain": true`);
- set `d1_databases[0].database_id` to the id from step 1.

The top-level (non-production) config is for local development and needs no changes.

## 3. Apply the schema

```bash
npx wrangler d1 migrations apply tattletale --remote --env production
```

## 4. Set the secrets

Each secret is a long random value. Generate one per secret with `openssl rand -hex 32` and paste it at the prompt; don't put them in files or shell history.

```bash
npx wrangler secret put TOKEN_SECRET --env production   # signs trap tokens
npx wrangler secret put IP_SALT --env production        # keys the IP hashes
npx wrangler secret put ADMIN_TOKEN --env production    # lets the harness register labeled runs
```

Keep `ADMIN_TOKEN` somewhere safe, such as your password manager or OS keychain. Changing `TOKEN_SECRET` invalidates tokens already handed out; changing `IP_SALT` stops new visits from matching older hashes.

## 5. Put your content in `site/`

The Worker serves `site/` as static files and handles `/robots.txt`, `/llms.txt` and `/tw/*` itself. Everything stays on one origin, which is how the traps tie visits together.

- Replace the landing page and the Fernwood decoy with your own pages, or keep Fernwood as a test page.
- Add `<script src="/tw.js" defer></script>` to every page you want covered, and `data-tattletale` to any form that should get a honeypot field.
- Keep and edit `site/disclosure.html`. Update `site/sitemap.xml`, `site/.well-known/security.txt` and the canonical links to your domain.
- Edit `llmsTxt` in `packages/collector/src/trapfiles.ts` so it describes your site. `robots.txt` is generated per request; if your site needs its own robots rules, add them to `robotsTxt` rather than serving a static file, which the Worker would shadow.
- `POST /tw/admin/runs` returns a start URL under `/fernwood/`. If you remove the decoy, change that path in `createRun` in `packages/collector/src/index.ts`.

## 6. Deploy

From the repo root (`cd ../..` if you're still in `packages/collector`), then the collector:

```bash
npm run build
cd packages/collector && npx wrangler deploy --env production
```

Check it:

- `https://<your-domain>/robots.txt` should show a `Disallow: /tw/private-…` line that changes on each request.
- Load a page and check `https://<your-domain>/tw/ledger`: your visit should appear with `you: true`.
- Read the page in a screen reader or the browser's accessibility tree: no trap text, no hidden link.

The public endpoints take unauthenticated posts. Add a Cloudflare rate-limiting rule on `/tw/session` and `/tw/beacon/*` (a few dozen requests per minute per IP is plenty for real visitors).

## Detection rules

A visit counts as automated when the browser reports automation, or when enough behavior tells hold. Tells are rules over the integer counts `tw.js` reports (the `SIGNAL_FIELDS` in `packages/collector/src/automation.ts`).

The repo ships `SAMPLE_RULES`, which shows the format and catches only the clumsiest automation. It is not a tuned detector. To use your own rules, write them as JSON and store them as a secret:

```json
{
  "threshold": 2,
  "tells": [
    { "id": "pasted-input", "any": [[{ "field": "bulkInputs", "op": ">", "value": 0 }]] },
    { "id": "no-pointer", "any": [[{ "field": "pointerMoves", "op": "=", "value": 0 }, { "field": "mouseDowns", "op": ">", "value": 0 }]] }
  ]
}
```

- A tell holds when **any** of its groups holds; a group holds when **all** of its conditions hold.
- A condition compares a field with a number (`"value"`) or with another field (`"ref"`), using `>`, `>=`, `=`, `<` or `<=`. Missing fields count as 0.
- A visit is automated when the number of tells that hold reaches `threshold`.

```bash
npx wrangler secret put AUTOMATION_RULES --env production < my-rules.json
```

Keep the file out of the repo. Published thresholds are a recipe for staying just under them, which is why this project's own tuned rules aren't in it. If the secret is missing or fails validation, the Worker falls back to `SAMPLE_RULES` and logs the reason (`npx wrangler tail --env production`).

Fit your thresholds against human-control visits before relying on them: run `docs/manual-agents.md`'s human-control procedure, then check that no human run scores as automated.

## Running labeled agents against your site

```bash
ADMIN_TOKEN=... TATTLETALE_URL=https://<your-domain> npm run harness -- scripted price-check
```

The harness opens only pages on `TATTLETALE_URL`'s origin. Run one labeled agent at a time; `robots.txt` and `llms.txt` hits are tied to runs by hashed IP within ten minutes. Tasks live in `harness/tasks.json`.

## Updating

Pull, then repeat step 6. New files in `packages/collector/migrations/` need step 3 first.
