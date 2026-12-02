"""Loads collector data into an in-memory SQLite database.

Real data: `npm run export` writes the local D1 database to data/export.sql.
Sample data: data/sample/sample.sql (fake, made by make_sample_data.py).
Both are plain SQL, so the same queries run on either.
"""

from __future__ import annotations

import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = ROOT / "packages" / "collector" / "migrations"


def schema_sql() -> str:
    """The collector's schema, straight from its migrations."""
    return "\n".join(p.read_text() for p in sorted(MIGRATIONS.glob("*.sql")))


def load_sql(path: str | Path) -> sqlite3.Connection:
    """Runs a SQL dump into a fresh in-memory database."""
    conn = sqlite3.connect(":memory:")
    conn.executescript(Path(path).read_text())
    return conn
