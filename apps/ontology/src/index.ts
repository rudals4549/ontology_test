import "./clock.ts"; // must stay first: patches Date before any other module (or route) runs
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { sql } from "kysely";
import { HTTPException } from "hono/http-exception";
import { db } from "./db.ts";
import { meta } from "./routes/meta.ts";
import { actions } from "./routes/actions.ts";
import { objects } from "./routes/objects.ts";

const app = new Hono();

app.get("/health", async (c) => {
  try {
    await sql`select 1`.execute(db);
    return c.json({ status: "ok", db: "ok" });
  } catch (err) {
    console.error("health check: db error", err);
    return c.json({ status: "error", db: "error" }, 503);
  }
});

// meta must be mounted before objects: otherwise /api/objects/meta/types matches /:type/:id.
app.route("/api/objects/meta", meta);
app.route("/api/objects", objects);
app.route("/api/objects", actions);

app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: "Internal server error" }, 500);
});

const port = Number(process.env.PORT ?? 3000);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`ontology listening on http://localhost:${info.port}`);
});
