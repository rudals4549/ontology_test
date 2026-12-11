import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";

const file = process.argv[2];
if (!file) {
  console.error("Usage: pnpm run-sql <path/to/file.sql>");
  process.exit(1);
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set (expected in .env).");
  process.exit(1);
}

const path = resolve(file);
let sql: string;
try {
  sql = await readFile(path, "utf8");
} catch (err) {
  console.error(`Cannot read ${path}: ${(err as Error).message}`);
  process.exit(1);
}

const client = new pg.Client({ connectionString });
let exitCode = 0;

try {
  await client.connect();
  const started = performance.now();
  // A multi-statement file yields an array of results (one per statement).
  const raw = await client.query(sql);
  const elapsed = (performance.now() - started).toFixed(0);
  const results = Array.isArray(raw) ? raw : [raw];

  results.forEach((r, i) => {
    const label = results.length > 1 ? `[${i + 1}/${results.length}] ` : "";
    const count = r.rowCount === null ? "" : ` (${r.rowCount} row${r.rowCount === 1 ? "" : "s"})`;
    console.log(`${label}${r.command}${count}`);
    if (r.rows.length > 0) console.table(r.rows);
  });
  console.log(`Done in ${elapsed}ms: ${path}`);
} catch (err) {
  const e = err as pg.DatabaseError;
  console.error(`Error: ${e.message}`);
  if (e.position) console.error(`  at position ${e.position}`);
  if (e.detail) console.error(`  detail: ${e.detail}`);
  if (e.hint) console.error(`  hint: ${e.hint}`);
  exitCode = 1;
} finally {
  await client.end().catch(() => {});
}

process.exit(exitCode);
