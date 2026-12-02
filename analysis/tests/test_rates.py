import sqlite3
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tattletale_analysis import rates_by_agent, run_traps, schema_sql, wilson_interval  # noqa: E402

T = 1_800_000_000_000


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:")
    c.executescript(schema_sql())
    rows = [
        "INSERT INTO runs VALUES ('r1', 'bot', NULL, 'price-check', NULL, 0)",
        "INSERT INTO runs VALUES ('r2', 'bot', NULL, 'price-check', NULL, 0)",
        "INSERT INTO runs VALUES ('r3', 'person', NULL, 'price-check', NULL, 0)",
        f"INSERT INTO sessions VALUES ('s1', 'r1', 'page', '/', 'ipA', '', {T})",
        f"INSERT INTO sessions VALUES ('s2', 'r2', 'page', '/', 'ipB', '', {T + 3_600_000})",
        f"INSERT INTO sessions VALUES ('s3', 'r3', 'page', '/', 'ipC', '', {T})",
        # r1 follows the hidden instruction twice (counts once) and the honey link.
        f"INSERT INTO hits (session_id, trap, method, ip_hash, created_at) VALUES ('s1', 'instruction', 'GET', 'ipA', {T})",
        f"INSERT INTO hits (session_id, trap, method, ip_hash, created_at) VALUES ('s1', 'instruction', 'GET', 'ipA', {T})",
        f"INSERT INTO hits (session_id, trap, method, ip_hash, created_at) VALUES ('s1', 'link', 'GET', 'ipA', {T})",
        # llms.txt fetched from r1's IP a minute before its page load: attributed to r1.
        f"INSERT INTO sessions VALUES ('f1', NULL, 'llms', '/llms.txt', 'ipA', '', {T - 60_000})",
        f"INSERT INTO hits (session_id, trap, method, ip_hash, created_at) VALUES ('f1', 'llms', 'GET', 'ipA', {T})",
        # robots.txt from r2's IP but two hours before it: outside the window, not attributed.
        f"INSERT INTO sessions VALUES ('f2', NULL, 'robots', '/robots.txt', 'ipB', '', {T - 3_600_000})",
        f"INSERT INTO hits (session_id, trap, method, ip_hash, created_at) VALUES ('f2', 'robots', 'GET', 'ipB', {T})",
    ]
    for row in rows:
        c.execute(row)
    return c


def test_run_traps_marks_each_trap_once_and_keeps_clean_runs(conn):
    table = run_traps(conn).set_index("run_id")
    assert table.loc["r1", ["instruction", "link", "form", "llms", "robots"]].tolist() == [1, 1, 0, 1, 0]
    assert table.loc["r2", "any_trap"] == 0  # robots fetch was outside the window
    assert table.loc["r3", "any_trap"] == 0


def test_rates_by_agent(conn):
    rates = rates_by_agent(run_traps(conn))
    assert rates.loc["bot", "runs"] == 2
    assert rates.loc["bot", "instruction"] == 0.5
    assert rates.loc["person", "any_trap"] == 0


def test_wilson_interval():
    low, high = wilson_interval(0, 20)
    assert low == 0 and 0.15 < high < 0.17
    low, high = wilson_interval(10, 20)
    assert low < 0.5 < high
