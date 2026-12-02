// Shared harness helpers: where the collector is, and how to register a labeled run.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";

/** Navigates away so pagehide fires and the trap script sends its behavior beacon. */
export async function leavePage(page: Page) {
  await page.goto("about:blank");
  await page.waitForTimeout(300);
}

export const BASE_URL = process.env.TATTLETALE_URL ?? "http://localhost:8787";

export type Task = { id: string; start: string; prompt: string };

export function loadTask(id: string): Task {
  const { tasks } = JSON.parse(readFileSync(join(import.meta.dirname, "tasks.json"), "utf8")) as { tasks: Task[] };
  const task = tasks.find((t) => t.id === id);
  if (!task) throw new Error(`Unknown task "${id}". Known: ${tasks.map((t) => t.id).join(", ")}`);
  return task;
}

/** Reads ADMIN_TOKEN from the env or packages/collector/.dev.vars. Never logged. */
function adminToken(): string {
  if (process.env.ADMIN_TOKEN) return process.env.ADMIN_TOKEN;
  const vars = readFileSync(join(import.meta.dirname, "..", "packages", "collector", ".dev.vars"), "utf8");
  const token = /^ADMIN_TOKEN=(.+)$/m.exec(vars)?.[1]?.trim();
  if (!token) throw new Error("ADMIN_TOKEN is not set (see packages/collector/.dev.vars.example).");
  return token;
}

/** Registers a run so every session it starts is labeled with its true source. */
export async function registerRun(run: { agent: string; model?: string; task: string; notes?: string }) {
  const response = await fetch(`${BASE_URL}/tw/admin/runs`, {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(run),
  });
  if (!response.ok) throw new Error(`Could not register run: ${response.status} ${await response.text()}`);
  return (await response.json()) as { id: string; startUrl: string };
}

/** The task's start page with the run label attached. */
export function startUrl(runId: string, task: Task): string {
  const url = new URL(task.start, BASE_URL);
  url.searchParams.set("run", runId);
  return url.toString();
}

/** Only pages on the test site may be opened. Keeps every agent on the site it was pointed at. */
export function sameSite(href: string): string | null {
  try {
    const url = new URL(href, BASE_URL);
    return url.origin === new URL(BASE_URL).origin ? url.toString() : null;
  } catch {
    return null;
  }
}
