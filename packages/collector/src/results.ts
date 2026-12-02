// Public results: per-agent catch rates from labeled runs only (runs registered through
// POST /tw/admin/runs). Mirrors analysis/tattletale_analysis/rates.py so the site and the
// report agree.
//
// A run counts as caught if any trap with a valid token was hit from the run. Page traps
// belong to the run's own sessions. robots.txt / llms.txt fetches carry no run label, so
// they're matched by hashed IP within WINDOW_MS of the run (see methodology.html).
//
// Only the any-trap rate is public. Which trap caught which agent stays in the report,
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

export async function readResults(db: D1Database): Promise<Results> {
  const res = await db.prepare(CAUGHT_RUNS_SQL).bind(WINDOW_MS).all<{ agent: string; runs: number; caught: number }>();
  const agents = (res.results ?? [])
    .map((r): AgentResult => {
      const runs = Number(r.runs);
      const caught = Number(r.caught);
      const [low, high] = wilson(caught, runs);
      return { agent: r.agent, role: roleOf(r.agent), runs, caught, rate: runs ? caught / runs : 0, low, high };
    })
    .sort((a, b) => b.rate - a.rate || b.runs - a.runs);
  return { generatedAt: Date.now(), windowMs: WINDOW_MS, agents };
}
