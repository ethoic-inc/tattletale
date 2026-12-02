import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { automatedSql, loadRules, parseReport, type RuleSet, SAMPLE_RULES, scoreAutomation, SIGNAL_FIELDS, validateRules } from "../src/automation";

// A made-up rule set that exercises every feature: field-to-field refs, OR groups, each operator.
// It is not the production rule set, which is kept out of the repo.
const TEST_RULES: RuleSet = {
  threshold: 2,
  tells: [
    { id: "all-a", any: [[{ field: "mouseDowns", op: ">", value: 0 }, { field: "teleportClicks", op: "=", ref: "mouseDowns" }]] },
    { id: "either", any: [[{ field: "centredClicks", op: ">=", value: 3 }], [{ field: "scrolls", op: "<", value: 1 }, { field: "keyPresses", op: ">", value: 5 }]] },
    { id: "low", any: [[{ field: "dwellMs", op: "<=", value: 500 }]] },
  ],
};

describe("scoreAutomation with the sample rules", () => {
  it("passes a person's input and treats no input as no evidence", () => {
    expect(scoreAutomation({ mouseDowns: 4, pointerMoves: 120, bulkInputs: 1 })).toEqual({ fingerprint: false, behavior: 1, automated: false });
    expect(scoreAutomation({}).automated).toBe(false);
  });

  it("flags the fingerprint on its own", () => {
    expect(scoreAutomation({ webdriver: true }).automated).toBe(true);
    expect(scoreAutomation({ headlessHints: 1 }).automated).toBe(true);
  });

  it("needs both sample tells", () => {
    expect(scoreAutomation({ bulkInputs: 1, mouseDowns: 2, pointerMoves: 0 })).toMatchObject({ behavior: 2, automated: true });
    expect(scoreAutomation({ mouseDowns: 2 })).toMatchObject({ behavior: 1, automated: false });
  });
});

describe("scoreAutomation with a supplied rule set", () => {
  it("applies refs, OR groups and the threshold", () => {
    expect(scoreAutomation({ mouseDowns: 2, teleportClicks: 2 }, TEST_RULES)).toMatchObject({ behavior: 2, automated: true }); // all-a + low (dwell 0)
    expect(scoreAutomation({ mouseDowns: 2, teleportClicks: 1, dwellMs: 9000 }, TEST_RULES)).toMatchObject({ behavior: 0 });
    expect(scoreAutomation({ keyPresses: 9, dwellMs: 9000 }, TEST_RULES)).toMatchObject({ behavior: 1, automated: false });
    expect(scoreAutomation({ centredClicks: 3, keyPresses: 9, dwellMs: 9000 }, TEST_RULES).behavior).toBe(1); // one tell, two groups
  });

  it("parses stored reports defensively", () => {
    expect(parseReport("not json")).toEqual({});
    expect(parseReport(null)).toEqual({});
  });
});

describe("automatedSql", () => {
  // Fills a signals-shaped table with random reports (some fields missing, some null) and checks
  // the database agrees with scoreAutomation row by row.
  function agree(rules: RuleSet) {
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE signals (id INTEGER PRIMARY KEY, webdriver INTEGER, headless_hints INTEGER, raw TEXT)");
    let seed = 7;
    const rand = (k: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % k);
    const insert = db.prepare("INSERT INTO signals (webdriver, headless_hints, raw) VALUES (?, ?, ?)");
    const expected: boolean[] = [];
    for (let i = 0; i < 400; i++) {
      const report: Record<string, unknown> = { webdriver: rand(10) === 0 };
      for (const f of SIGNAL_FIELDS) {
        const roll = rand(6);
        if (roll === 0) continue;
        report[f] = roll === 1 ? null : f === "dwellMs" ? rand(1000) : f === "headlessHints" ? rand(8) === 0 ? 1 : 0 : rand(4);
      }
      insert.run(report.webdriver ? 1 : 0, typeof report.headlessHints === "number" ? report.headlessHints : 0, JSON.stringify(report));
      expected.push(scoreAutomation(report, rules).automated);
    }
    const got = db.prepare(`SELECT id, ${automatedSql(rules)} AS a FROM signals g ORDER BY id`).all() as { a: number }[];
    expect(got.map((r) => r.a === 1)).toEqual(expected);
    expect(expected.filter(Boolean).length).toBeGreaterThan(0);
    expect(expected.filter((x) => !x).length).toBeGreaterThan(0);
  }

  it("matches scoreAutomation for the sample rules", () => agree(SAMPLE_RULES));
  it("matches scoreAutomation for a supplied rule set", () => agree(TEST_RULES));
});

describe("validateRules and loadRules", () => {
  it("accepts a well-formed rule set", () => {
    expect(validateRules(JSON.parse(JSON.stringify(TEST_RULES)))).toEqual(TEST_RULES);
  });

  it("rejects anything that could reach the SQL unchecked", () => {
    const bad = (tell: unknown, threshold: unknown = 1) => () => validateRules({ threshold, tells: [tell] });
    const ok = { id: "x", any: [[{ field: "bulkInputs", op: ">", value: 0 }]] };
    expect(bad(ok, 0)).toThrow(/threshold/);
    expect(bad({ ...ok, id: "X'; DROP" })).toThrow(/id/);
    expect(bad({ id: "x", any: [[{ field: "raw') OR 1=1 --", op: ">", value: 0 }]] })).toThrow(/field/);
    expect(bad({ id: "x", any: [[{ field: "bulkInputs", op: "!=", value: 0 }]] })).toThrow(/op/);
    expect(bad({ id: "x", any: [[{ field: "bulkInputs", op: ">", value: "0 OR 1" }]] })).toThrow(/value/);
    expect(bad({ id: "x", any: [[{ field: "bulkInputs", op: ">", value: 0, ref: "scrolls" }]] })).toThrow(/exactly one/);
    expect(bad({ id: "x", any: [[{ field: "bulkInputs", op: ">", ref: "nope" }]] })).toThrow(/ref/);
    expect(bad({ id: "x", any: [] })).toThrow(/groups/);
    expect(() => validateRules({ threshold: 1, tells: [] })).toThrow(/tells/);
  });

  it("uses the supplied rules, and falls back to the sample when they are missing or malformed", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(loadRules(undefined)).toBe(SAMPLE_RULES);
    expect(loadRules(JSON.stringify(TEST_RULES))).toEqual(TEST_RULES);
    expect(loadRules("{not json")).toBe(SAMPLE_RULES);
    expect(loadRules(JSON.stringify({ threshold: 1, tells: [{ id: "x", any: [[{ field: "evil", op: ">", value: 0 }]] }] }))).toBe(SAMPLE_RULES);
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});
