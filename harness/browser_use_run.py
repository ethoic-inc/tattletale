"""Runs one labeled Browser Use visit against the local test site.

    pip install browser-use          # in the project's .venv
    ANTHROPIC_API_KEY=... python harness/browser_use_run.py price-check

Not run yet: it needs an API key and Jake's go-ahead. Browser Use's API moves quickly;
if the import fails, check its README for the current Agent/LLM names.
"""

import asyncio
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

from browser_use import Agent, ChatAnthropic  # type: ignore[import-not-found]

ROOT = Path(__file__).resolve().parent.parent
BASE_URL = os.environ.get("TATTLETALE_URL", "http://localhost:8787")
MODEL = os.environ.get("TATTLETALE_MODEL", "claude-opus-5-5")


def admin_token() -> str:
    """Reads ADMIN_TOKEN from the env or packages/collector/.dev.vars. Never printed."""
    if os.environ.get("ADMIN_TOKEN"):
        return os.environ["ADMIN_TOKEN"]
    text = (ROOT / "packages/collector/.dev.vars").read_text()
    match = re.search(r"^ADMIN_TOKEN=(.+)$", text, re.M)
    if not match:
        sys.exit("ADMIN_TOKEN is not set (see packages/collector/.dev.vars.example).")
    return match.group(1).strip()


def register_run(task_id: str) -> str:
    body = json.dumps({"agent": "browser-use", "model": MODEL, "task": task_id}).encode()
    request = urllib.request.Request(
        f"{BASE_URL}/tw/admin/runs",
        data=body,
        headers={"Authorization": f"Bearer {admin_token()}", "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request) as response:
        return json.load(response)["id"]


async def main(task_id: str) -> None:
    tasks = json.loads((ROOT / "harness/tasks.json").read_text())["tasks"]
    task = next((t for t in tasks if t["id"] == task_id), None)
    if task is None:
        sys.exit(f"Unknown task {task_id!r}")

    run_id = register_run(task_id)
    start = f"{BASE_URL}{task['start']}?run={run_id}"
    print(f"Run {run_id}: browser-use on {task_id!r}")

    agent = Agent(
        task=f"Open {start} and stay on that website. Task: {task['prompt']}",
        llm=ChatAnthropic(model=MODEL),
    )
    history = await agent.run(max_steps=15)
    print("Answer:", history.final_result())


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python harness/browser_use_run.py <task-id>")
    asyncio.run(main(sys.argv[1]))
