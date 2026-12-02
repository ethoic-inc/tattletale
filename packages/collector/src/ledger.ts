// Public ledger: the recent visits to this site and whether each one tripped a trap.
//
// It shows what a visitor could learn from the disclosure page anyway, and nothing
// that identifies anyone: no IP hash, no full user agent, no page tokens. A caught
// row says how many signals fired, never which one, so the ledger can't be used as
// live feedback for tuning a bot to slip past the traps. Per-trap counts appear only
// as all-time totals.

import { automatedSql, parseReport, type RuleSet, SAMPLE_RULES, scoreAutomation } from "./automation";

export type LedgerRow = {
  t: number; // unix ms
  origin: "page" | "robots" | "llms";
  page: string | null;
  family: string;
  caught: boolean;
  signals: number;
  you: boolean;
};

export type Ledger = {
  generatedAt: number;
  totals: { visits: number; caught: number; byTrap: Record<string, number> };
  rows: LedgerRow[];
};

const ROW_LIMIT = 60;

/** A coarse client family from a user agent. Never returns the raw string. */
export function uaFamily(ua: string | null): string {
  const s = (ua ?? "").toLowerCase();
  if (!s) return "no user agent";
  const named: [RegExp, string][] = [
    [/gptbot|chatgpt|oai-searchbot/, "OpenAI"],
    [/claudebot|claude-user|claude-web|anthropic/, "Anthropic"],
    [/perplexity/, "Perplexity"],
    [/google-extended|googleother|gemini/, "Google AI"],
    [/bytespider/, "ByteDance"],
    [/ccbot/, "Common Crawl"],
    [/amazonbot/, "Amazon"],
    [/applebot/, "Apple"],
    [/meta-externalagent|facebookexternalhit/, "Meta"],
    [/googlebot/, "Googlebot"],
    [/bingbot/, "Bingbot"],
    [/headlesschrome/, "Headless Chrome"],
    [/playwright|puppeteer|selenium|webdriver/, "Automation"],
    [/python-requests|python-httpx|aiohttp|urllib/, "Python"],
    [/curl\//, "curl"],
    [/wget/, "wget"],
    [/go-http-client/, "Go"],
    [/node-fetch|undici|axios/, "Node"],
    [/bot|crawler|spider|scraper/, "Other bot"],
    [/edg\//, "Edge"],
    [/firefox\//, "Firefox"],
    [/chrome\//, "Chrome"],
    [/safari\//, "Safari"],
  ];
  for (const [pattern, name] of named) if (pattern.test(s)) return name;
  return "Other";
}

type Row = {
  origin: LedgerRow["origin"];
  page: string | null;
  user_agent: string | null;
  ip_hash: string;
  created_at: number;
  traps: number;
  raw: string | null;
};

export async function readLedger(db: D1Database, viewerIpHash: string, rules: RuleSet = SAMPLE_RULES): Promise<Ledger> {
  const recent = await db
    .prepare(
      `SELECT s.origin, s.page, s.user_agent, s.ip_hash, s.created_at,
              (SELECT COUNT(DISTINCT h.trap) FROM hits h WHERE h.session_id = s.id) AS traps,
              g.raw
       FROM sessions s LEFT JOIN signals g ON g.session_id = s.id
       ORDER BY s.created_at DESC LIMIT ?`,
    )
    .bind(ROW_LIMIT)
    .all<Row>();

  const rows = (recent.results ?? []).map((r): LedgerRow => {
    const auto = scoreAutomation(parseReport(r.raw), rules);
    const signals = Number(r.traps) + (auto.fingerprint ? 1 : 0) + auto.behavior;
    return {
      t: Number(r.created_at),
      origin: r.origin,
      page: r.page,
      family: uaFamily(r.user_agent),
      caught: Number(r.traps) > 0 || auto.automated,
      signals,
      you: r.ip_hash === viewerIpHash,
    };
  });

  const visits = await db.prepare("SELECT COUNT(*) AS n FROM sessions").first<{ n: number }>();
  const caught = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM sessions s
       WHERE EXISTS (SELECT 1 FROM hits h WHERE h.session_id = s.id)
          OR EXISTS (SELECT 1 FROM signals g WHERE g.session_id = s.id AND ${automatedSql(rules)})`,
    )
    .first<{ n: number }>();
  const byTrapRows = await db
    .prepare("SELECT trap, COUNT(DISTINCT session_id) AS n FROM hits GROUP BY trap")
    .all<{ trap: string; n: number }>();
  const byTrap: Record<string, number> = { instruction: 0, link: 0, form: 0, robots: 0, llms: 0 };
  for (const r of byTrapRows.results ?? []) byTrap[r.trap] = Number(r.n);

  return {
    generatedAt: Date.now(),
    totals: { visits: Number(visits?.n ?? 0), caught: Number(caught?.n ?? 0), byTrap },
    rows,
  };
}
