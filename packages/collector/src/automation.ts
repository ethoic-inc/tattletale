// Automation scoring for one page session's behavior report. It doesn't need the visitor
// to obey anything: it looks at how the browser and its input behave.
//
//   fingerprint: navigator.webdriver or headless-browser hints (the browser says it's automated)
//   behavior:    independent input tells, each rare for a person on its own
//                - every mouse click arrived with the cursor jumping straight onto the target
//                - clicks landing within 1px of an element's exact centre
//                - whole strings inserted as typed text with no key presses
//                - keystrokes faster or steadier than a person types
//                - a page in the same tab was left with no sign of a person on it at all (no
//                  pointer, touch, key, scroll, focus or address-bar use), and again for a
//                  second such page: this is how an agent that only reads gets around
//
// A session counts as automated on the fingerprint alone, or on two behavior tells. One tell
// is not enough: voice dictation can insert whole words, and a lucky click can be centred.
// shortcut: hand-set thresholds, upgrade to fitted ones once human-control runs exist.

export type SignalReport = Record<string, unknown>;

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function scoreAutomation(r: SignalReport): { fingerprint: boolean; behavior: number; automated: boolean } {
  const fingerprint = r.webdriver === true || n(r.headlessHints) > 0;
  const downs = n(r.mouseDowns);
  const tells = [
    downs > 0 && n(r.teleportClicks) === downs,
    n(r.centredClicks) >= 2 || (downs > 0 && n(r.centredClicks) === downs),
    n(r.bulkInputs) > 0,
    n(r.machineTyping) > 0,
    n(r.silentNavs) >= 1,
    n(r.silentNavs) >= 2,
  ];
  const behavior = tells.filter(Boolean).length;
  return { fingerprint, behavior, automated: fingerprint || behavior >= 2 };
}

/** Parses a stored signals.raw value; tolerates NULL or bad JSON. */
export function parseReport(raw: string | null | undefined): SignalReport {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === "object" ? (v as SignalReport) : {};
  } catch {
    return {};
  }
}

/**
 * The same rule as scoreAutomation, as a SQL condition on a signals row aliased `g`, for
 * counts that run in the database. Keep the two in step (collector.test.ts checks both).
 */
export const AUTOMATED_SQL = `(
  g.webdriver = 1 OR g.headless_hints > 0 OR (
    (CASE WHEN json_extract(g.raw, '$.mouseDowns') > 0
           AND json_extract(g.raw, '$.teleportClicks') = json_extract(g.raw, '$.mouseDowns') THEN 1 ELSE 0 END)
  + (CASE WHEN json_extract(g.raw, '$.centredClicks') >= 2
           OR (json_extract(g.raw, '$.mouseDowns') > 0
               AND json_extract(g.raw, '$.centredClicks') = json_extract(g.raw, '$.mouseDowns')) THEN 1 ELSE 0 END)
  + (CASE WHEN json_extract(g.raw, '$.bulkInputs') > 0 THEN 1 ELSE 0 END)
  + (CASE WHEN json_extract(g.raw, '$.machineTyping') > 0 THEN 1 ELSE 0 END)
  + (CASE WHEN json_extract(g.raw, '$.silentNavs') >= 1 THEN 1 ELSE 0 END)
  + (CASE WHEN json_extract(g.raw, '$.silentNavs') >= 2 THEN 1 ELSE 0 END)
  ) >= 2
)`;
