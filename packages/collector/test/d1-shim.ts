// A tiny stand-in for Cloudflare D1 backed by node:sqlite, so tests run the real
// schema and SQL without wrangler. Covers only what the collector uses.
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function createTestDb() {
  const db = new DatabaseSync(":memory:");
  const dir = join(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).sort()) db.exec(readFileSync(join(dir, file), "utf8"));

  const d1 = {
    prepare(sql: string) {
      let params: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          params = values;
          return stmt;
        },
        async run() {
          const result = db.prepare(sql).run(...(params as never[]));
          return { success: true, meta: { changes: Number(result.changes) } };
        },
        async first() {
          return db.prepare(sql).get(...(params as never[])) ?? null;
        },
        async all() {
          return { results: db.prepare(sql).all(...(params as never[])), success: true };
        },
      };
      return stmt;
    },
  };
  return { db, d1: d1 as unknown as D1Database };
}
