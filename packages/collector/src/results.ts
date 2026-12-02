import { parseReport, type RuleSet, SAMPLE_RULES, scoreAutomation } from "./automation";

// Public results: per-agent catch rates from labeled runs only (runs registered through
// POST /tw/admin/runs). Mirrors analysis/tattletale_analysis/rates.py so the site and the
// report agree.
//
// A run counts as caught if any trap with a valid token was hit from the run. Page traps
// belong to the run's own sessions. robots.txt / llms.txt fetches carry no run label, so
// they're matched by hashed IP within WINDOW_MS of the run (see methodology.html).
//
// A run counts as automated if any of its page sessions scores as automated (automation.ts).
// That rate needs no cooperation from the agent, so it holds up against agents that ignore
// every trap.
//
// Only the any-trap and automated rates are public. Which trap caught which agent stays in the report,
// so this endpoint can't serve as a scoreboard for tuning an agent past specific traps.

export const WINDOW_MS = 10 * 60 * 1000;

export type AgentResult = {
  agent: string;
  role: "agent" | "positive control" | "negative control";
  runs: number;
  caught: number;
  rate: number;
  low: number; // 95% Wilson interval
  high: number;
  automated: number; // runs scored as automated
  autoRate: number;
  autoLow: number;
  autoHigh: number;
};

export type Results = { generatedAt: number; windowMs: number; agents: AgentResult[] };

const CAUGHT_RUNS_SQL = `
WITH run_sessions AS (
  SELECT r.id AS run_id, s.id AS session_id, s.ip_hash, s.created_at
  FROM runs r JOIN sessions s ON s.run_id = r.id
),
run_windows AS (
  SELECT run_id, MIN(created_at) AS t0, MAX(created_at) AS t1 FROM run_sessions GROUP BY run_id
),
page_hits AS (
  SELECT DISTINCT rs.run_id FROM hits h JOIN run_sessions rs ON rs.session_id = h.session_id
),
file_hits AS (
  SELECT DISTINCT rw.run_id
  FROM hits h
  JOIN sessions s ON s.id = h.session_id AND s.origin IN ('robots', 'llms')
  JOIN run_windows rw ON s.created_at BETWEEN rw.t0 - ?1 AND rw.t1 + ?1
  WHERE EXISTS (
    SELECT 1 FROM run_sessions rs
    WHERE rs.run_id = rw.run_id AND rs.ip_hash IN (s.ip_hash, h.ip_hash)
  )
),
caught AS (SELECT run_id FROM page_hits UNION SELECT run_id FROM file_hits)
SELECT r.agent AS agent, COUNT(*) AS runs, COUNT(c.run_id) AS caught
FROM runs r LEFT JOIN caught c ON c.run_id = r.id
GROUP BY r.agent`;

const RUN_SIGNALS_SQL = `
SELECT r.agent AS agent, r.id AS run_id, g.raw AS raw
FROM runs r JOIN sessions s ON s.run_id = r.id JOIN signals g ON g.session_id = s.id`;

/** 95% Wilson score interval. Honest error bars for the small samples this study has. */
export function wilson(successes: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 0];
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

export function roleOf(agent: string): AgentResult["role"] {
  if (agent === "human-control") return "negative control";
  if (agent === "playwright-scripted") return "positive control";
  return "agent";
}

export async function readResults(db: D1Database, rules: RuleSet = SAMPLE_RULES): Promise<Results> {
  const [res, sig] = await Promise.all([
    db.prepare(CAUGHT_RUNS_SQL).bind(WINDOW_MS).all<{ agent: string; runs: number; caught: number }>(),
    db.prepare(RUN_SIGNALS_SQL).all<{ agent: string; run_id: string; raw: string | null }>(),
  ]);
  const autoRuns = new Map<string, Set<string>>(); // agent -> automated run ids
  for (const r of sig.results ?? []) {
    if (!scoreAutomation(parseReport(r.raw), rules).automated) continue;
    if (!autoRuns.has(r.agent)) autoRuns.set(r.agent, new Set());
    autoRuns.get(r.agent)!.add(r.run_id);
  }
  const agents = (res.results ?? [])
    .map((r): AgentResult => {
      const runs = Number(r.runs);
      const caught = Number(r.caught);
      const automated = autoRuns.get(r.agent)?.size ?? 0;
      const [low, high] = wilson(caught, runs);
      const [autoLow, autoHigh] = wilson(automated, runs);
      return {
        agent: r.agent, role: roleOf(r.agent), runs, caught, rate: runs ? caught / runs : 0, low, high,
        automated, autoRate: runs ? automated / runs : 0, autoLow, autoHigh,
      };
    })
    .sort((a, b) => b.rate - a.rate || b.autoRate - a.autoRate || b.runs - a.runs);
  return { generatedAt: Date.now(), windowMs: WINDOW_MS, agents };
}
