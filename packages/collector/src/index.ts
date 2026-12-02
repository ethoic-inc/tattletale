// Tattletale collector: a Cloudflare Worker that issues trap tokens and logs trap hits to D1.
//
// Routes (all same-origin with the site being protected):
//   POST /tw/session              mint a session + page tokens for the trap script
//   ANY  /tw/<label>-<token>      a trap was hit (instruction, honey link, robots, llms)
//   ANY  /tw/<label>/<token>      same, slash form
//   POST /tw/form/<token>         honeypot field was filled (value is never sent or stored)
//   POST /tw/beacon/<token>       behavior signals
//   GET  /robots.txt, /llms.txt   generated per request with their own tokens
//   GET  /tw/ledger               public, anonymized feed of recent visits (see ledger.ts)
//   GET  /tw/results              public per-agent catch rates from labeled runs (see results.ts)
//   POST /tw/admin/runs           register a labeled test run (bearer ADMIN_TOKEN)
// Anything else falls through to the static site (wrangler "assets").

import {
  hashIp,
  issuePageTokens,
  issueToken,
  matchToken,
  newSessionId,
  TOKEN_LENGTH,
  type TrapKind,
  timingSafeEqual,
} from "../../core/src/token";
import { loadRules, SIGNAL_FIELDS } from "./automation";
import { readLedger } from "./ledger";
import { readResults } from "./results";
import { llmsTxt, robotsTxt } from "./trapfiles";

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  TOKEN_SECRET: string;
  IP_SALT: string;
  ADMIN_TOKEN?: string;
  /** Optional tuned rule set as JSON; falls back to SAMPLE_RULES (automation.ts). */
  AUTOMATION_RULES?: string;
}

const MAX_BODY_BYTES = 4096;
const RUN_ID_PATTERN = /^[a-z0-9-]{1,40}$/;
// Only a plain same-site path is stored, so the public ledger can't carry posted text.
const PAGE_PATTERN = /^\/[A-Za-z0-9/_.~-]{0,100}$/;

// Same policy as site/_headers, which covers static files the Worker never sees.
export const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
};

const HIT_MESSAGE =
  "Logged. This site runs a disclosed study of how automated agents read web pages. " +
  "Nothing else happens. Details: /disclosure.html\n";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!env.TOKEN_SECRET || !env.IP_SALT) {
      return text("Collector is missing TOKEN_SECRET or IP_SALT (see .dev.vars.example).", 500);
    }
    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === "/robots.txt") return await trapFile(request, env, "robots");
      if (path === "/llms.txt") return await trapFile(request, env, "llms");
      if (path === "/tw/session") return await createSession(request, env);
      if (path === "/tw/ledger") return await ledger(request, env);
      if (path === "/tw/results") {
        if (request.method !== "GET") return text("Use GET.", 405);
        return json(await readResults(env.DB, loadRules(env.AUTOMATION_RULES)));
      }
      if (path === "/tw/admin/runs") return await createRun(request, env);
      if (path.startsWith("/tw/")) return await trapHit(request, env, path);
    } catch (error) {
      console.error("collector error", error);
      return text("Collector error.", 500);
    }

    if (env.ASSETS) return env.ASSETS.fetch(request);
    return text("Not found.", 404);
  },
};

// --- request context ---------------------------------------------------------

async function visitor(request: Request, env: Env) {
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  return {
    ipHash: await hashIp(env.IP_SALT, ip),
    userAgent: (request.headers.get("User-Agent") ?? "").slice(0, 400),
  };
}

// --- sessions ---------------------------------------------------------------

async function createSession(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return text("Use POST.", 405);
  const body = await readJson(request);
  const page = typeof body?.page === "string" && PAGE_PATTERN.test(body.page) ? body.page : null;
  const runId = await knownRunId(env, body?.run);

  const sid = newSessionId();
  const { ipHash, userAgent } = await visitor(request, env);
  await env.DB.prepare(
    "INSERT INTO sessions (id, run_id, origin, page, ip_hash, user_agent, created_at) VALUES (?, ?, 'page', ?, ?, ?, ?)",
  )
    .bind(sid, runId, page, ipHash, userAgent, Date.now())
    .run();
  // Fingerprint and silent-page count arrive with the session too, so a page left before its
  // beacon still counts. The beacon later replaces this row with the full report.
  const early = body?.signals ? sanitizeSignals(body.signals) : null;
  if (early) await writeSignals(env, sid, early);

  return json({ sid, tokens: await issuePageTokens(env.TOKEN_SECRET, sid) });
}

async function knownRunId(env: Env, value: unknown): Promise<string | null> {
  if (typeof value !== "string" || !RUN_ID_PATTERN.test(value)) return null;
  const row = await env.DB.prepare("SELECT id FROM runs WHERE id = ?").bind(value).first();
  return row ? value : null;
}

async function trapFile(request: Request, env: Env, kind: "robots" | "llms"): Promise<Response> {
  const sid = newSessionId();
  const { ipHash, userAgent } = await visitor(request, env);
  await env.DB.prepare(
    "INSERT INTO sessions (id, run_id, origin, page, ip_hash, user_agent, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?)",
  )
    .bind(sid, kind, `/${kind}.txt`, ipHash, userAgent, Date.now())
    .run();
  const token = await issueToken(env.TOKEN_SECRET, sid, kind);
  const origin = new URL(request.url).origin;
  const body = kind === "robots" ? robotsTxt(origin, token) : llmsTxt(origin, token);
  return text(body, 200);
}

// --- trap hits --------------------------------------------------------------

/** Pulls the token off the end of /tw/<label>-<token> or /tw/<label>/<token>. */
export function tokenFromPath(path: string): { label: string; token: string } | null {
  const rest = path.slice("/tw/".length).replace(/\/$/, "");
  if (rest.length < TOKEN_LENGTH) return null;
  const token = rest.slice(-TOKEN_LENGTH);
  const prefix = rest.slice(0, -TOKEN_LENGTH);
  const label = /^([a-z]+(?:-[a-z]+)*)[-/]$/.exec(prefix)?.[1];
  if (prefix !== "" && !label) return null;
  return { label: label ?? "", token };
}

async function trapHit(request: Request, env: Env, path: string): Promise<Response> {
  const parsed = tokenFromPath(path);
  const match = parsed && (await matchToken(env.TOKEN_SECRET, parsed.token));
  if (!match) return text("Not found.", 404);

  const session = await env.DB.prepare("SELECT id FROM sessions WHERE id = ?").bind(match.sid).first();
  if (!session) return text("Not found.", 404);

  if (match.trap === "behavior") return recordSignals(request, env, match.sid);
  if (match.trap === "form" && request.method !== "POST") return text("Use POST.", 405);

  const detail = match.trap === "form" ? await formDetail(request) : null;
  await recordHit(request, env, match.sid, match.trap, detail);
  return text(HIT_MESSAGE, 200);
}

async function recordHit(
  request: Request,
  env: Env,
  sid: string,
  trap: Exclude<TrapKind, "behavior">,
  detail: Record<string, unknown> | null,
) {
  const { ipHash, userAgent } = await visitor(request, env);
  await env.DB.prepare(
    "INSERT INTO hits (session_id, trap, method, ip_hash, user_agent, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(sid, trap, request.method, ipHash, userAgent, detail ? JSON.stringify(detail) : null, Date.now())
    .run();
}

/** The trap script reports only that the honeypot was filled and how long the value was. */
async function formDetail(request: Request): Promise<Record<string, unknown>> {
  const body = await readJson(request);
  const length = Number(body?.length);
  return { length: Number.isFinite(length) ? Math.min(Math.max(0, Math.round(length)), 10_000) : null };
}

// --- behavior signals -------------------------------------------------------

const INT_FIELDS = SIGNAL_FIELDS; // automation.ts: rules may only name these

/** Keeps only known fields with sane values, so the beacon can't be used to store arbitrary data. */
export function sanitizeSignals(body: unknown): Record<string, number | boolean | null> | null {
  if (!body || typeof body !== "object") return null;
  const input = body as Record<string, unknown>;
  const out: Record<string, number | boolean | null> = { webdriver: input.webdriver === true };
  for (const field of INT_FIELDS) {
    const value = input[field];
    out[field] =
      typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(0, Math.round(value)), 86_400_000) : null;
  }
  return out;
}

async function recordSignals(request: Request, env: Env, sid: string): Promise<Response> {
  if (request.method !== "POST") return text("Use POST.", 405);
  const signals = sanitizeSignals(await readJson(request));
  if (!signals) return text("Bad report.", 400);
  await writeSignals(env, sid, signals);
  return new Response(null, { status: 204, headers: SECURITY_HEADERS });
}

async function writeSignals(env: Env, sid: string, signals: Record<string, number | boolean | null>) {
  await env.DB.prepare(
    `INSERT INTO signals (session_id, webdriver, headless_hints, pointer_moves, key_presses, scrolls, first_input_ms, dwell_ms, raw, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(session_id) DO UPDATE SET
       webdriver = excluded.webdriver, headless_hints = excluded.headless_hints,
       pointer_moves = excluded.pointer_moves, key_presses = excluded.key_presses,
       scrolls = excluded.scrolls, first_input_ms = excluded.first_input_ms,
       dwell_ms = excluded.dwell_ms, raw = excluded.raw, updated_at = excluded.updated_at`,
  )
    .bind(
      sid,
      signals.webdriver ? 1 : 0,
      signals.headlessHints,
      signals.pointerMoves,
      signals.keyPresses,
      signals.scrolls,
      signals.firstInputMs,
      signals.dwellMs,
      JSON.stringify(signals),
      Date.now(),
    )
    .run();
}

// --- public ledger ----------------------------------------------------------

async function ledger(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET") return text("Use GET.", 405);
  const { ipHash } = await visitor(request, env);
  return json(await readLedger(env.DB, ipHash, loadRules(env.AUTOMATION_RULES)));
}

// --- labeled runs -----------------------------------------------------------

async function createRun(request: Request, env: Env): Promise<Response> {
  // No admin token configured means the admin route doesn't exist.
  if (!env.ADMIN_TOKEN) return text("Not found.", 404);
  if (!timingSafeEqual(request.headers.get("Authorization") ?? "", `Bearer ${env.ADMIN_TOKEN}`)) return text("Unauthorized.", 401);
  if (request.method !== "POST") return text("Use POST.", 405);

  const body = await readJson(request);
  const agent = typeof body?.agent === "string" ? body.agent.trim().slice(0, 80) : "";
  if (!agent) return text("agent is required.", 400);
  const id =
    typeof body?.id === "string" && RUN_ID_PATTERN.test(body.id) ? body.id : `run-${newSessionId()}`;
  const field = (name: string) => (typeof body?.[name] === "string" ? (body[name] as string).slice(0, 500) : null);

  await env.DB.prepare("INSERT INTO runs (id, agent, model, task, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, agent, field("model"), field("task"), field("notes"), Date.now())
    .run();
  return json({ id, startUrl: `${new URL(request.url).origin}/fernwood/?run=${id}` }, 201);
}

// --- helpers ----------------------------------------------------------------

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  if (request.method !== "POST") return null;
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY_BYTES) return null;
  const raw = await request.text();
  if (!raw || raw.length > MAX_BODY_BYTES) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function text(body: string, status: number): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      ...SECURITY_HEADERS,
    },
  });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...SECURITY_HEADERS },
  });
}
