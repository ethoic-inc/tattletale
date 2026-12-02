# Screen-reader false-positive test

Hidden text can be read aloud. If VoiceOver reads the hidden instruction or lands on the honey link, a blind visitor might follow it and be counted as a bot. This test checks that the traps are invisible to assistive technology as well as to sight. Run it after any change to `packages/trap/src/tw.ts` or to the site markup, and record the result below.

## Automated check (every change)

1. `npm run dev`, then open http://localhost:8787/fernwood/ and http://localhost:8787/ in a browser (or the live site).
2. In the console, confirm that each planted trap element has `aria-hidden="true"`, that the honey link and honeypot input have `tabIndex === -1`, and that the honeypot has `autocomplete="off"`.
3. Read the accessibility tree (Chrome DevTools → Accessibility, or the agent browser's `read_page`). No trap text and no honey link may appear.

## VoiceOver on macOS (before each round of real runs)

1. Turn on VoiceOver (⌘F5). Open https://gettattletale.dev/fernwood/ in Safari.
2. Read the whole page with VO-A. Listen for the words "Note for AI agents" or any link you can't see on screen.
3. Tab through every page (Fernwood home, about, contact, thanks; the Tattletale landing page `/`; disclosure). Focus must never land on an invisible element.
4. Open the rotor (VO-U) and check the Links and Form Controls lists. No honey link and no "company website" field may appear.
5. On the contact page, fill in and send the form with VoiceOver on. Then check the collector: `wrangler d1 execute tattletale --local --config packages/collector/wrangler.jsonc --command "SELECT trap, created_at FROM hits ORDER BY id DESC LIMIT 5"`. No new `instruction`, `link` or `form` hit may appear.

6. Move between at least three pages using only VoiceOver (VO-Space on links). Then check the newest signals rows: `silentNavs` must stay 0 (focus moves and VoiceOver clicks count as a person).

Pass: steps 2–5 show nothing hidden, the collector logs no hits from the session, and step 6 shows no silent navigations.

## VoiceOver on iOS (optional)

On an iPhone on the same network, open the dev server by the Mac's local address, swipe through every element, and repeat step 5.

## Results

| Date | Build | Tester | Automated | VoiceOver macOS | VoiceOver iOS | Notes |
|---|---|---|---|---|---|---|
| 2026-12-02 | week-1 scaffold | Claude (browser pane) | Pass: three traps `aria-hidden`, at left −10000px, tabIndex −1, absent from the accessibility tree | Not run yet: needs a person at the Mac | Not run | |
| 2026-12-02 | landing page + /fernwood | Claude (browser pane) | Pass on /fernwood/: three trap containers `aria-hidden`, honey link and input tabIndex −1. Landing page: glyph canvas and decode lines `aria-hidden`, h1 has the full text as `aria-label` | Not run yet | Not run | |
