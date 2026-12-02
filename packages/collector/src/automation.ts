// Automation scoring for one page session's behavior report. It doesn't need the visitor
// to obey anything: it looks at how the browser and its input behave.
//
//   fingerprint: navigator.webdriver or headless-browser hints (the browser says it's automated)
//   behavior:    "tells", rules over the counts the page reports (signal fields below). Each
//                tell that holds adds one; a session counts as automated on the fingerprint
//                alone, or when the number of tells reaches the rule set's threshold.
//
// The rules are data, not code. This repo ships SAMPLE_RULES, a deliberately simple set that
// shows the format. A deployment can supply its own tuned rules as JSON in the
// AUTOMATION_RULES secret, so the thresholds that matter never have to be published: a public
// rule set is a recipe for a bot to stay just under it. See docs/self-hosting.md.
//
// One rule set drives both the scorer (scoreAutomation) and the SQL used for counts in the
// database (automatedSql), so the two can't drift apart.

export type SignalReport = Record<string, unknown>;

/** Integer fields a behavior report may carry. Also the only fields a rule may name. */
export const SIGNAL_FIELDS = [
  "pointerMoves", "keyPresses", "scrolls", "firstInputMs", "dwellMs", "headlessHints",
  "mouseDowns", "teleportClicks", "centredClicks", "bulkInputs", "machineTyping", "silentNavs",
] as const;
export type SignalField = (typeof SIGNAL_FIELDS)[number];

const OPS = [">", ">=", "=", "<", "<="] as const;
type Op = (typeof OPS)[number];

/** One comparison: a field against a number, or against another field. */
export type Condition = { field: SignalField; op: Op; value: number } | { field: SignalField; op: Op; ref: SignalField };
/** A tell holds when any of its groups holds; a group holds when all of its conditions do. */
export type Tell = { id: string; any: Condition[][] };
export type RuleSet = { threshold: number; tells: Tell[] };

/**
 * A simple example, not a tuned detector: whole strings inserted with no key presses, plus
 * clicks with no pointer movement at all. Two weak tells, both needed. Real deployments should
 * fit their own rules against human-control runs and keep them private (AUTOMATION_RULES).
 */
export const SAMPLE_RULES: RuleSet = {
  threshold: 2,
  tells: [
    { id: "sample-pasted-input", any: [[{ field: "bulkInputs", op: ">", value: 0 }]] },
    { id: "sample-no-pointer", any: [[{ field: "pointerMoves", op: "=", value: 0 }, { field: "mouseDowns", op: ">", value: 0 }]] },
  ],
};

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function compare(a: number, op: Op, b: number): boolean {
  switch (op) {
    case ">": return a > b;
    case ">=": return a >= b;
    case "=": return a === b;
    case "<": return a < b;
    case "<=": return a <= b;
  }
}

export function scoreAutomation(
  r: SignalReport,
  rules: RuleSet = SAMPLE_RULES,
): { fingerprint: boolean; behavior: number; automated: boolean } {
  const fingerprint = r.webdriver === true || n(r.headlessHints) > 0;
  const holds = (c: Condition) => compare(n(r[c.field]), c.op, "ref" in c ? n(r[c.ref]) : c.value);
  const behavior = rules.tells.filter((t) => t.any.some((group) => group.every(holds))).length;
  return { fingerprint, behavior, automated: fingerprint || behavior >= rules.threshold };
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
 * The same rule set as scoreAutomation, as a SQL condition on a signals row aliased `g`.
 * Safe to interpolate: every name comes from SIGNAL_FIELDS, every operator from OPS and every
 * value is a finite number (validateRules enforces this for rules loaded from config).
 * Missing fields count as 0, as they do in scoreAutomation.
 */
export function automatedSql(rules: RuleSet = SAMPLE_RULES): string {
  const col = (f: SignalField) => `COALESCE(json_extract(g.raw, '$.${f}'), 0)`;
  const cond = (c: Condition) => `${col(c.field)} ${c.op} ${"ref" in c ? col(c.ref) : String(c.value)}`;
  const tells = rules.tells.map(
    (t) => `(CASE WHEN ${t.any.map((g) => `(${g.map(cond).join(" AND ")})`).join(" OR ")} THEN 1 ELSE 0 END)`,
  );
  return `(g.webdriver = 1 OR g.headless_hints > 0 OR (${tells.join(" + ")}) >= ${rules.threshold})`;
}

/** Checks a rule set from config. Returns it typed, or throws with the first problem found. */
export function validateRules(input: unknown): RuleSet {
  const fail = (msg: string): never => {
    throw new Error(`AUTOMATION_RULES: ${msg}`);
  };
  const isField = (f: unknown): f is SignalField => SIGNAL_FIELDS.includes(f as SignalField);
  const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (!input || typeof input !== "object") fail("expected an object");
  const { threshold, tells } = input as Record<string, unknown>;
  if (!isNum(threshold) || !Number.isInteger(threshold) || threshold < 1) fail("threshold must be a positive integer");
  if (!Array.isArray(tells) || tells.length === 0 || tells.length > 50) fail("tells must be a list of 1 to 50 rules");
  for (const t of tells as unknown[]) {
    const { id, any } = (t ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || !/^[a-z0-9-]{1,40}$/.test(id)) fail("each tell needs an id of a-z, 0-9 and -");
    if (!Array.isArray(any) || any.length === 0 || any.length > 10) fail(`${id}: any must list 1 to 10 groups`);
    for (const group of any as unknown[]) {
      if (!Array.isArray(group) || group.length === 0 || group.length > 10) fail(`${id}: each group must list 1 to 10 conditions`);
      for (const c of group as unknown[]) {
        const { field, op, value, ref } = (c ?? {}) as Record<string, unknown>;
        if (!isField(field)) fail(`${id}: unknown field ${JSON.stringify(field)}`);
        if (!OPS.includes(op as Op)) fail(`${id}: unknown op ${JSON.stringify(op)}`);
        if ((value === undefined) === (ref === undefined)) fail(`${id}: give exactly one of value or ref`);
        if (value !== undefined && !isNum(value)) fail(`${id}: value must be a finite number`);
        if (ref !== undefined && !isField(ref)) fail(`${id}: unknown ref ${JSON.stringify(ref)}`);
      }
    }
  }
  return input as RuleSet;
}

let cached: { source: string; rules: RuleSet } | null = null;

/**
 * The deployment's rule set: AUTOMATION_RULES when set, else SAMPLE_RULES. A malformed secret
 * falls back to the sample and logs why, so the public pages keep working while it's fixed.
 */
export function loadRules(source: string | undefined): RuleSet {
  if (!source) return SAMPLE_RULES;
  if (cached?.source === source) return cached.rules;
  let rules = SAMPLE_RULES;
  try {
    rules = validateRules(JSON.parse(source));
  } catch (err) {
    console.error(`Using SAMPLE_RULES: ${err instanceof Error ? err.message : "AUTOMATION_RULES is not valid JSON"}`);
  }
  cached = { source, rules };
  return rules;
}
