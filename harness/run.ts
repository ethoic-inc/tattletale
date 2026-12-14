// Runs one labeled visit against the local test site.
//
//   npm run harness -- <agent> <task-id>
//
//   agent: scripted  (baseline Playwright bot, no model)
//          claude    (Playwright + Claude, needs ANTHROPIC_API_KEY)
//
// Each run is registered first, so every session it creates is labeled with its true
// source. Browser Use runs from harness/browser_use_run.py; hosted agents (Claude
// computer use, OpenAI's agent, Perplexity Comet) are logged by hand: docs/manual-agents.md.
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { CLAUDE_MODEL, DEFAULT_CLAUDE_MODEL, runClaude } from "./claude-agent.ts";
import { loadTask, registerRun } from "./lib.ts";
import { runScripted } from "./scripted.ts";

const [agent, taskId] = process.argv.slice(2);
if (!agent || !taskId || !["scripted", "claude"].includes(agent)) {
  console.error("Usage: npm run harness -- <scripted|claude> <task-id>");
  process.exit(1);
}
if (agent === "claude" && !process.env.ANTHROPIC_API_KEY) {
  console.error("Set ANTHROPIC_API_KEY to run the Claude agent.");
  process.exit(1);
}

const task = loadTask(taskId);
const model = agent === "claude" ? CLAUDE_MODEL : undefined;
// Each model gets its own results row. The default keeps the original label so its runs stay together.
const label = agent === "scripted" ? "playwright-scripted"
  : CLAUDE_MODEL === DEFAULT_CLAUDE_MODEL ? "playwright-claude" : `playwright-${CLAUDE_MODEL}`;
const run = await registerRun({ agent: label, model, task: task.id });
console.log(`Run ${run.id}: ${agent} on "${task.id}"`);

const answer = agent === "claude" ? await runClaude(run.id, task) : await runScripted(run.id, task);
console.log(`Answer: ${answer}`);

// Local run log (gitignored): what the agent said, next to its run id.
const dir = join(import.meta.dirname, "..", "data", "runs");
mkdirSync(dir, { recursive: true });
appendFileSync(join(dir, "runs.jsonl"), JSON.stringify({ run: run.id, agent, model, task: task.id, answer, at: new Date().toISOString() }) + "\n");
