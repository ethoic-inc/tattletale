"""Turns Tattletale's collector tables into per-agent, per-trap rates."""

from .load import load_sql, schema_sql
from .rates import TRAPS, behavior_by_agent, rates_by_agent, run_traps, wilson_interval

__all__ = [
    "TRAPS",
    "behavior_by_agent",
    "load_sql",
    "rates_by_agent",
    "run_traps",
    "schema_sql",
    "wilson_interval",
]
