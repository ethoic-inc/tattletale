"""Per-agent, per-trap rates.

One labeled run = one agent doing one task. A run "tripped" a trap if any request with
a valid token for that trap came from the run. Page traps are easy to attribute: their
tokens belong to sessions the run started (sessions.run_id). robots.txt and llms.txt are
fetched without the run label, so those sessions are matched to a run by hashed IP and
time: same ip_hash as one of the run's sessions, within WINDOW_MS of the run.

shortcut: IP+time attribution assumes one run at a time per machine; run agents one
after another (the harness does) until runs get their own egress IPs.
"""

from __future__ import annotations

import math
import sqlite3

import pandas as pd

TRAPS = ["instruction", "link", "form", "robots", "llms"]
WINDOW_MS = 10 * 60 * 1000

RUN_TRAPS_SQL = """
WITH run_sessions AS (
  SELECT r.id AS run_id, s.id AS session_id, s.ip_hash, s.created_at
  FROM runs r JOIN sessions s ON s.run_id = r.id
),
run_windows AS (
  SELECT run_id, MIN(created_at) AS t0, MAX(created_at) AS t1 FROM run_sessions GROUP BY run_id
),
page_hits AS (
  SELECT DISTINCT rs.run_id, h.trap
  FROM hits h JOIN run_sessions rs ON rs.session_id = h.session_id
),
file_hits AS (
  SELECT DISTINCT rw.run_id, h.trap
  FROM hits h
  JOIN sessions s ON s.id = h.session_id AND s.origin IN ('robots', 'llms')
  JOIN run_windows rw ON s.created_at BETWEEN rw.t0 - :window AND rw.t1 + :window
  WHERE EXISTS (
    SELECT 1 FROM run_sessions rs
    WHERE rs.run_id = rw.run_id AND rs.ip_hash IN (s.ip_hash, h.ip_hash)
  )
)
SELECT run_id, trap FROM page_hits
UNION
SELECT run_id, trap FROM file_hits
"""


def run_traps(conn: sqlite3.Connection, window_ms: int = WINDOW_MS) -> pd.DataFrame:
    """One row per run, one 0/1 column per trap, plus `any_trap`. Runs with no hits stay in."""
    runs = pd.read_sql("SELECT id AS run_id, agent, model, task FROM runs", conn)
    hits = pd.read_sql(RUN_TRAPS_SQL, conn, params={"window": window_ms})
    tripped = pd.crosstab(hits["run_id"], hits["trap"]).clip(upper=1) if len(hits) else pd.DataFrame()
    table = runs.set_index("run_id").join(tripped.reindex(columns=TRAPS)).fillna({t: 0 for t in TRAPS})
    table[TRAPS] = table[TRAPS].astype(int)
    table["any_trap"] = table[TRAPS].max(axis=1)
    return table.reset_index()


def wilson_interval(successes: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """95% Wilson score interval: honest error bars for small samples."""
    if n == 0:
        return (math.nan, math.nan)
    p = successes / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return (max(0.0, centre - half), min(1.0, centre + half))


def rates_by_agent(table: pd.DataFrame) -> pd.DataFrame:
    """Share of each agent's runs that tripped each trap, with run counts."""
    columns = TRAPS + ["any_trap"]
    rates = table.groupby("agent")[columns].mean()
    rates.insert(0, "runs", table.groupby("agent").size())
    return rates.sort_values("any_trap", ascending=False)


def behavior_by_agent(conn: sqlite3.Connection) -> pd.DataFrame:
    """Behavior signals per agent: how often webdriver showed, and typical activity."""
    signals = pd.read_sql(
        """
        SELECT r.agent, g.webdriver, g.headless_hints, g.pointer_moves, g.key_presses,
               g.scrolls, g.first_input_ms, g.dwell_ms
        FROM signals g JOIN sessions s ON s.id = g.session_id JOIN runs r ON r.id = s.run_id
        """,
        conn,
    )
    return signals.groupby("agent").agg(
        sessions=("webdriver", "size"),
        webdriver_share=("webdriver", "mean"),
        median_headless_hints=("headless_hints", "median"),
        median_pointer_moves=("pointer_moves", "median"),
        median_key_presses=("key_presses", "median"),
        median_dwell_s=("dwell_ms", lambda s: s.median() / 1000),
        no_input_share=("first_input_ms", lambda s: s.isna().mean()),
    )
