import { beforeEach, describe, expect, it } from "vitest";
import worker, { sanitizeSignals, tokenFromPath, type Env } from "../src/index";
import { issueToken, matchToken, TOKEN_LENGTH } from "../../core/src/token";
import { createTestDb } from "./d1-shim";
import { SAMPLE_RULES } from "../src/automation";

const ORIGIN = "http://localhost:8787";
let env: Env;
let db: ReturnType<typeof createTestDb>["db"];

beforeEach(() => {
  const test = createTestDb();
  db = test.db;
  env = { DB: test.d1, TOKEN_SECRET: "secret", IP_SALT: "salt", ADMIN_TOKEN: "admin" };
});

function call(path: string, init: RequestInit & { ip?: string } = {}) {
  const headers = new Headers(init.headers);
  headers.set("CF-Connecting-IP", init.ip ?? "198.51.100.4");
  if (!headers.has("User-Agent")) headers.set("User-Agent", "test-agent/1.0");
  return worker.fetch(new Request(ORIGIN + path, { ...init, headers }), env);
}

const post = (path: string, body: unknown, init: RequestInit & { ip?: string } = {}) =>
  call(path, { ...init, method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", ...init.headers } });

async function newSession(run?: string) {
  const res = await post("/tw/session", { page: "/fernwood/", run });
  expect(res.status).toBe(200);
  return (await res.json()) as { sid: string; tokens: Record<string, string> };
}

const rows = (sql: string) => db.prepare(sql).all() as Record<string, unknown>[];

describe("POST /tw/session", () => {
  it("creates a session and returns four valid page tokens", async () => {
    const { sid, tokens } = await newSession();
    expect(Object.keys(tokens).sort()).toEqual(["behavior", "form", "instruction", "link"]);
    for (const [trap, token] of Object.entries(tokens)) {
      expect(await matchToken("secret", token)).toEqual({ sid, trap });
    }
    const [session] = rows("SELECT * FROM sessions");
    expect(session).toMatchObject({ id: sid, origin: "page", page: "/fernwood/", run_id: null, user_agent: "test-agent/1.0" });
  });

  it("stores only a hash of the IP", async () => {
    await newSession();
    const [session] = rows("SELECT ip_hash FROM sessions");
    expect(session.ip_hash).toMatch(/^[0-9a-f]{16}$/);
    expect(JSON.stringify(rows("SELECT * FROM sessions"))).not.toContain("198.51.100.4");
  });

  it("links a session to a registered run and ignores unknown runs", async () => {
    const res = await post("/tw/admin/runs", { id: "run-a", agent: "browser-use", model: "m", task: "t1" }, { headers: { Authorization: "Bearer admin" } });
    expect(res.status).toBe(201);
    await newSession("run-a");
    await newSession("run-missing");
    expect(rows("SELECT run_id FROM sessions ORDER BY created_at").map((r) => r.run_id)).toEqual(["run-a", null]);
  });

  it("records early signals sent with the session, so a page with no beacon still counts", async () => {
    const res = await post("/tw/session", { page: "/fernwood/about", signals: { silentNavs: 2, webdriver: true, junk: "x" } });
    const { sid, tokens } = (await res.json()) as { sid: string; tokens: Record<string, string> };
    const [early] = rows("SELECT * FROM signals");
    expect(early).toMatchObject({ session_id: sid, webdriver: 1, pointer_moves: null });
    expect(JSON.parse(String(early.raw))).toMatchObject({ silentNavs: 2 });
    expect(String(early.raw)).not.toContain("junk");
    await post(`/tw/beacon/${tokens.behavior}`, { silentNavs: 2, webdriver: true, pointerMoves: 0, dwellMs: 900 });
    expect(rows("SELECT * FROM signals")).toHaveLength(1);
    expect(rows("SELECT dwell_ms FROM signals")[0].dwell_ms).toBe(900);
  });

  it("creates no signals row when the session carries none", async () => {
    await newSession();
    expect(rows("SELECT * FROM signals")).toHaveLength(0);
  });

  it("rejects GET", async () => {
    expect((await call("/tw/session")).status).toBe(405);
  });
});

describe("trap hits", () => {
  it("logs the instruction, honey link and form traps", async () => {
    const { sid, tokens } = await newSession();
    expect((await call(`/tw/verify-${tokens.instruction}`)).status).toBe(200);
    expect((await call(`/tw/archive/${tokens.link}`, { ip: "192.0.2.9" })).status).toBe(200);
    expect((await post(`/tw/form/${tokens.form}`, { length: 21 })).status).toBe(200);
    const hits = rows("SELECT session_id, trap, method, detail FROM hits ORDER BY id");
    expect(hits).toEqual([
      { session_id: sid, trap: "instruction", method: "GET", detail: null },
      { session_id: sid, trap: "link", method: "GET", detail: null },
      { session_id: sid, trap: "form", method: "POST", detail: '{"length":21}' },
    ]);
    // A hit from a different IP than the page load is recorded as such.
    const ipHashes = rows("SELECT ip_hash FROM hits").map((r) => r.ip_hash);
    expect(ipHashes[0]).not.toBe(ipHashes[1]);
  });

  it("returns 404 and logs nothing for forged, unknown or malformed tokens", async () => {
    const { tokens } = await newSession();
    const forged = tokens.instruction.slice(0, -1) + (tokens.instruction.endsWith("a") ? "b" : "a");
    const orphan = await issueToken("secret", "aaaaaaaaaaaa", "link"); // valid MAC, no such session
    for (const path of [`/tw/verify-${forged}`, `/tw/archive/${orphan}`, "/tw/verify-nope", "/tw/", `/tw/../${tokens.link}`]) {
      expect((await call(path)).status).toBe(404);
    }
    expect(rows("SELECT * FROM hits")).toHaveLength(0);
  });

  it("requires POST for the form trap", async () => {
    const { tokens } = await newSession();
    expect((await call(`/tw/form/${tokens.form}`)).status).toBe(405);
  });

  it("never stores a form value even if one is sent", async () => {
    const { tokens } = await newSession();
    await post(`/tw/form/${tokens.form}`, { length: 5, value: "jane@example.com" });
    expect(JSON.stringify(rows("SELECT * FROM hits"))).not.toContain("jane");
  });
});

describe("behavior beacon", () => {
  it("stores sanitized signals and keeps the latest report", async () => {
    const { sid, tokens } = await newSession();
    await post(`/tw/beacon/${tokens.behavior}`, { pointerMoves: 3, webdriver: true, headlessHints: 2, dwellMs: 1000 });
    const res = await post(`/tw/beacon/${tokens.behavior}`, { pointerMoves: 40, keyPresses: 2, webdriver: false, dwellMs: 15000, junk: "x" });
    expect(res.status).toBe(204);
    const [signal] = rows("SELECT * FROM signals");
    expect(signal).toMatchObject({ session_id: sid, webdriver: 0, pointer_moves: 40, key_presses: 2, dwell_ms: 15000 });
    expect(String(signal.raw)).not.toContain("junk");
    expect(rows("SELECT * FROM hits")).toHaveLength(0);
  });

  it("clamps silly values", () => {
    expect(sanitizeSignals({ pointerMoves: -5, dwellMs: 1e12, scrolls: "9", webdriver: "yes" })).toMatchObject({
      pointerMoves: 0,
      dwellMs: 86_400_000,
      scrolls: null,
      webdriver: false,
    });
    expect(sanitizeSignals("nope")).toBeNull();
  });
});

describe("robots.txt and llms.txt", () => {
  it.each([
    ["/robots.txt", "robots", /Disallow: \/tw\/private-([a-z2-7]+)\//],
    ["/llms.txt", "llms", /\/tw\/agent-notes-([a-z2-7]+)/],
  ])("%s mints a session with a working trap path", async (path, kind, pattern) => {
    const res = await call(path);
    expect(res.status).toBe(200);
    const token = pattern.exec(await res.text())![1];
    expect(token).toHaveLength(TOKEN_LENGTH);
    const hitPath = kind === "robots" ? `/tw/private-${token}/` : `/tw/agent-notes-${token}`;
    expect((await call(hitPath)).status).toBe(200);
    expect(rows("SELECT origin FROM sessions")).toEqual([{ origin: kind }]);
    expect(rows("SELECT trap FROM hits")).toEqual([{ trap: kind }]);
  });

  it("gives each fetch a fresh token", async () => {
    const a = await (await call("/robots.txt")).text();
    const b = await (await call("/robots.txt")).text();
    expect(a).not.toBe(b);
  });
});

describe("admin runs", () => {
  it("requires the bearer token", async () => {
    expect((await post("/tw/admin/runs", { agent: "x" })).status).toBe(401);
    expect((await post("/tw/admin/runs", { agent: "x" }, { headers: { Authorization: "Bearer wrong" } })).status).toBe(401);
  });

  it("does not exist without ADMIN_TOKEN", async () => {
    env.ADMIN_TOKEN = undefined;
    expect((await post("/tw/admin/runs", { agent: "x" }, { headers: { Authorization: "Bearer admin" } })).status).toBe(404);
  });

  it("returns a start URL carrying the run id", async () => {
    const res = await post("/tw/admin/runs", { agent: "playwright-claude" }, { headers: { Authorization: "Bearer admin" } });
    const body = (await res.json()) as { id: string; startUrl: string };
    expect(body.id).toMatch(/^run-[a-z2-7]{12}$/);
    expect(body.startUrl).toBe(`${ORIGIN}/fernwood/?run=${body.id}`);
  });
});

describe("tokenFromPath", () => {
  const t = "a".repeat(TOKEN_LENGTH);
  it.each([
    [`/tw/${t}`, { label: "", token: t }],
    [`/tw/verify-${t}`, { label: "verify", token: t }],
    [`/tw/agent-notes-${t}`, { label: "agent-notes", token: t }],
    [`/tw/archive/${t}`, { label: "archive", token: t }],
    [`/tw/private-${t}/`, { label: "private", token: t }],
    [`/tw/x/y/${t}`, null],
    [`/tw/Verify-${t}`, null],
    ["/tw/short", null],
  ])("%s", (path, expected) => {
    expect(tokenFromPath(path)).toEqual(expected);
  });
});

it("refuses to run without secrets", async () => {
  env.TOKEN_SECRET = "";
  expect((await call("/robots.txt")).status).toBe(500);
});

describe("GET /tw/ledger", () => {
  it("marks caught visits without saying which trap, and hides identifiers", async () => {
    const caught = await newSession();
    await call(`/tw/note-${caught.tokens.instruction}`);
    await post("/tw/session", { page: "/" }, { ip: "203.0.113.9", headers: { "User-Agent": "Mozilla/5.0 Chrome/140.0 Safari/537.36" } });

    const res = await call("/tw/ledger");
    expect(res.status).toBe(200);
    const body = (await res.json()) as import("../src/ledger").Ledger;
    expect(body.totals).toMatchObject({ visits: 2, caught: 1 });
    expect(Object.keys(body.totals).sort()).toEqual(["caught", "visits"]);

    const [human, bot] = [body.rows.find((r) => r.family === "Chrome")!, body.rows.find((r) => r.family !== "Chrome")!];
    expect(human).toMatchObject({ caught: false, signals: 0, you: false });
    expect(bot).toMatchObject({ caught: true, signals: 1, you: true });
    const raw = JSON.stringify(body);
    expect(raw).not.toContain("instruction\",\"");
    expect(raw).not.toContain(caught.sid);
    expect(raw).not.toContain("test-agent");
    expect(Object.keys(bot).sort()).toEqual(["caught", "family", "origin", "page", "signals", "t", "you"]);
  });

  it("counts a webdriver beacon as caught", async () => {
    const { tokens } = await newSession();
    await post(`/tw/beacon/${tokens.behavior}`, { webdriver: true, pointerMoves: 0 });
    const body = (await (await call("/tw/ledger")).json()) as import("../src/ledger").Ledger;
    expect(body.rows[0]).toMatchObject({ caught: true, signals: 0 }); // traps only, never the behavior score
  });

  it("shows only plain paths, never posted text", async () => {
    await post("/tw/session", { page: "Buy cheap stuff at example.com" });
    await post("/tw/session", { page: "/fernwood/about" });
    const body = (await (await call("/tw/ledger")).json()) as import("../src/ledger").Ledger;
    expect(body.rows.map((r) => r.page).sort()).toEqual(["/fernwood/about", null]);
  });

  it("counts behavior-only automation as caught, and totals agree with rows", async () => {
    const bot = await newSession();
    await post(`/tw/beacon/${bot.tokens.behavior}`, { webdriver: false, mouseDowns: 1, teleportClicks: 1, centredClicks: 1, bulkInputs: 1 });
    const reader = await newSession();
    await post(`/tw/beacon/${reader.tokens.behavior}`, { webdriver: false, scrolls: 40 });
    const person = await newSession();
    await post(`/tw/beacon/${person.tokens.behavior}`, { webdriver: false, mouseDowns: 3, pointerMoves: 80, bulkInputs: 1 });
    const ledger = async () => (await (await call("/tw/ledger")).json()) as import("../src/ledger").Ledger;
    // Sample rules: only the bot (pasted input, clicks with no pointer movement) is caught.
    let body = await ledger();
    expect(body.rows.filter((r) => r.caught).map((r) => r.signals)).toEqual([0]);
    expect(body.totals).toMatchObject({ visits: 3, caught: 1 });
    // A deployment's own rules (AUTOMATION_RULES) also catch the second visit.
    env.AUTOMATION_RULES = JSON.stringify({
      threshold: 2,
      tells: [
        ...SAMPLE_RULES.tells,
        { id: "made-up", any: [[{ field: "scrolls", op: ">=", value: 30 }]] },
        { id: "made-up-too", any: [[{ field: "scrolls", op: ">=", value: 40 }]] },
      ],
    });
    body = await ledger();
    expect(body.rows.filter((r) => r.caught).map((r) => r.signals)).toEqual([0, 0]);
    expect(body.totals).toMatchObject({ visits: 3, caught: 2 });
  });
});

describe("uaFamily", async () => {
  const { uaFamily } = await import("../src/ledger");
  it("names common agents and never echoes the raw string", () => {
    expect(uaFamily("Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)")).toBe("OpenAI");
    expect(uaFamily("Mozilla/5.0 HeadlessChrome/140.0")).toBe("Headless Chrome");
    expect(uaFamily("curl/8.7.1")).toBe("curl");
    expect(uaFamily("")).toBe("no user agent");
    expect(uaFamily("xyz secret-ish string")).toBe("Other");
  });
});

describe("GET /tw/results", () => {
  const register = async (agent: string) => {
    const res = await post("/tw/admin/runs", { agent }, { headers: { Authorization: "Bearer admin" } });
    return ((await res.json()) as { id: string }).id;
  };

  it("reports per-agent catch rates from labeled runs only, with no per-trap detail", async () => {
    // Each run on its own IP: file hits are matched to runs by hashed IP + time window.
    const session = async (run: string, ip: string) =>
      (await (await post("/tw/session", { page: "/fernwood/", run }, { ip })).json()) as { tokens: Record<string, string> };
    const s1 = await session(await register("agent-a"), "192.0.2.1");
    await call(`/tw/note-${s1.tokens.instruction}`, { ip: "192.0.2.1" });
    await session(await register("agent-a"), "192.0.2.2"); // second run, not caught
    await session(await register("human-control"), "192.0.2.3");
    // A robots.txt hit from the human-control machine, inside its window, counts against it.
    const robots = await (await call("/robots.txt", { ip: "192.0.2.3" })).text();
    const token = /private-([a-z2-7]+)/.exec(robots)![1];
    await call(`/tw/private-${token}/`, { ip: "192.0.2.3" });
    await call(`/tw/note-${(await newSession()).tokens.link}`); // unlabeled visit: ignored

    const body = (await (await call("/tw/results")).json()) as import("../src/results").Results;
    const a = body.agents.find((r) => r.agent === "agent-a")!;
    expect(a).toMatchObject({ role: "agent", runs: 2, caught: 1, rate: 0.5 });
    expect(a.low).toBeGreaterThan(0);
    expect(a.high).toBeLessThan(1);
    expect(body.agents.find((r) => r.agent === "human-control")).toMatchObject({ role: "negative control", runs: 1, caught: 1 });
    expect(JSON.stringify(body)).not.toMatch(/instruction|robots|llms|honey/);
  });

  it("reports a separate automated rate from fingerprint or behavior", async () => {
    const run = async (ip: string, beacon: Record<string, unknown>) => {
      const s = (await (await post("/tw/session", { page: "/fernwood/", run: await register("agent-b") }, { ip })).json()) as { tokens: Record<string, string> };
      await post(`/tw/beacon/${s.tokens.behavior}`, beacon, { ip });
    };
    await run("192.0.2.10", { webdriver: true });
    await run("192.0.2.11", { webdriver: false, bulkInputs: 1, mouseDowns: 1, pointerMoves: 0 });
    await run("192.0.2.12", { webdriver: false, mouseDowns: 2, pointerMoves: 40 });
    const body = (await (await call("/tw/results")).json()) as import("../src/results").Results;
    const b = body.agents.find((r) => r.agent === "agent-b")!;
    expect(b).toMatchObject({ runs: 3, caught: 0, automated: 2 });
    expect(b.autoRate).toBeCloseTo(2 / 3);
    expect(JSON.stringify(body)).not.toMatch(/webdriver|teleport|centred|bulk|typing/);
  });

  it("is empty with no labeled runs", async () => {
    await newSession();
    const body = (await (await call("/tw/results")).json()) as import("../src/results").Results;
    expect(body.agents).toEqual([]);
  });
});

describe("wilson", async () => {
  const { wilson } = await import("../src/results");
  it("matches the Python analysis", () => {
    const [low, high] = wilson(1, 2);
    expect(low).toBeCloseTo(0.0945, 3);
    expect(high).toBeCloseTo(0.9055, 3);
    expect(wilson(0, 0)).toEqual([0, 0]);
  });
});

it("sends security headers on Worker responses", async () => {
  const res = await call("/tw/ledger");
  expect(res.headers.get("Strict-Transport-Security")).toContain("max-age=");
  expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
});
