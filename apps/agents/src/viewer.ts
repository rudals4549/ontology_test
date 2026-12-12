// Live viewer for an agent run: a tiny HTTP server that (A) serves one self-contained HTML page and
// (B) streams the run's events to it with Server-Sent Events. Every event is also kept in memory and replayed
// to a browser that connects late, so opening the page a moment after the run starts still shows everything.
import { createServer, type Server, type ServerResponse } from "node:http";

export const VIEWER_PORT = 3455;

export type ViewerEvent =
  | { type: "start"; identity: string; model: string; tools: string[] }
  | { type: "thinking"; text: string }
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; toolUseId: string; isError: boolean; content: string }
  | { type: "result"; ok: boolean; text: string; turns: number; durationMs: number; costUsd: number | null }
  | { type: "error"; message: string };

export interface Viewer {
  url: string;
  emit(event: ViewerEvent): void;
  /** Ends the streams and stops the server, optionally after `lingerMs` so the page can still be opened. */
  close(lingerMs?: number): Promise<void>;
}

const send = (res: ServerResponse, data: string, event?: string) => res.write(`${event ? `event: ${event}\n` : ""}data: ${data}\n\n`);

/**
 * Starts the viewer on 127.0.0.1 (local only: events can contain ontology data). Resolves to null instead of
 * throwing when the port is taken, so a second agent running at the same time still runs, just without a page.
 */
export function startViewer(port = VIEWER_PORT): Promise<Viewer | null> {
  const history: string[] = [];
  const clients = new Set<ServerResponse>();

  const server: Server = createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0];
    if (req.method === "GET" && path === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(PAGE);
    } else if (req.method === "GET" && path === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      for (const data of history) send(res, data);
      if (closed) return void res.end();
      clients.add(res);
      req.on("close", () => clients.delete(res));
    } else {
      res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    }
  });

  let closed = false;

  return new Promise((resolve) => {
    server.once("error", (err: NodeJS.ErrnoException) => {
      console.error(`[viewer] could not start on port ${port} (${err.code ?? err.message}); continuing without the live page`);
      resolve(null);
    });
    server.listen(port, "127.0.0.1", () => {
      resolve({
        url: `http://localhost:${port}`,
        emit(event) {
          const data = JSON.stringify({ ...event, ts: Date.now() });
          history.push(data);
          for (const res of clients) send(res, data);
        },
        async close(lingerMs = 0) {
          if (lingerMs > 0) await new Promise((r) => setTimeout(r, lingerMs));
          closed = true;
          for (const res of clients) {
            send(res, "{}", "end");
            res.end();
          }
          clients.clear();
          await new Promise<void>((r) => {
            server.close(() => r());
            server.closeAllConnections();
          });
        },
      });
    });
  });
}

// One self-contained page: no external files, fonts or scripts. Event text is only ever inserted with textContent.
const PAGE = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent run</title>
<style>
  :root { --bg:#f6f7f9; --card:#fff; --line:#dce0e5; --text:#1c2127; --muted:#5f6b7c; --blue:#2d72d2; --blue-bg:#e8effa;
          --green:#238551; --green-bg:#e6f4ec; --red:#cd4246; --red-bg:#fbeaea; --code:#f1f3f6; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#111418; --card:#1c2127; --line:#383e47; --text:#f6f7f9; --muted:#abb3bf; --blue:#8abbff; --blue-bg:#1c2b44;
            --green:#72ca9b; --green-bg:#16301f; --red:#ff9b9b; --red-bg:#3a1c1e; --code:#252a31; }
  }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font:14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  header { position:sticky; top:0; z-index:1; display:flex; align-items:center; gap:12px; padding:12px 24px; background:var(--card); border-bottom:1px solid var(--line); }
  header h1 { margin:0; font-size:16px; }
  .meta { color:var(--muted); font-size:12px; }
  .pill { margin-left:auto; padding:2px 10px; border-radius:999px; font-size:12px; font-weight:600; background:var(--blue-bg); color:var(--blue); }
  .pill.done { background:var(--green-bg); color:var(--green); }
  .pill.fail { background:var(--red-bg); color:var(--red); }
  main { max-width:860px; margin:0 auto; padding:20px 24px 80px; display:flex; flex-direction:column; gap:12px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:6px; padding:12px 14px; }
  .label { display:flex; align-items:center; gap:8px; margin-bottom:6px; font-size:12px; font-weight:600; color:var(--muted); text-transform:uppercase; letter-spacing:.04em; }
  .text { white-space:pre-wrap; overflow-wrap:anywhere; }
  .thinking { color:var(--muted); font-style:italic; }
  .tool { border-left:3px solid var(--blue); }
  .tool .name { font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-size:13px; color:var(--blue); text-transform:none; letter-spacing:0; }
  .result-slot { margin-top:8px; }
  .result-slot .waiting { color:var(--muted); font-size:12px; }
  details { margin-top:6px; }
  summary { cursor:pointer; color:var(--muted); font-size:12px; }
  pre { margin:6px 0 0; padding:8px 10px; max-height:320px; overflow:auto; background:var(--code); border-radius:4px; font:12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; white-space:pre-wrap; word-break:break-all; }
  .ok { color:var(--green); } .bad { color:var(--red); }
  .final { border:1px solid var(--green); background:var(--green-bg); }
  .final.fail, .error { border-color:var(--red); background:var(--red-bg); }
  .stats { margin-top:8px; color:var(--muted); font-size:12px; display:flex; gap:16px; flex-wrap:wrap; }
</style>
</head>
<body>
<header>
  <h1 id="title">Agent run</h1><span class="meta" id="meta"></span>
  <span class="pill" id="status">Connecting…</span>
</header>
<main id="feed"></main>
<script>
const feed = document.getElementById("feed"), statusEl = document.getElementById("status");
const slots = new Map();   // tool_use id -> element the matching result is placed in
let started = null;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function pretty(value) {
  if (typeof value !== "string") return JSON.stringify(value, null, 2);
  try { return JSON.stringify(JSON.parse(value), null, 2); } catch { return value; }
}
function card(cls, label) {
  const c = el("div", "card " + cls); if (label) c.append(el("div", "label", label));
  feed.append(c); window.scrollTo({ top: document.body.scrollHeight }); return c;
}
function setStatus(text, cls) { statusEl.textContent = text; statusEl.className = "pill " + (cls || ""); }
function summarizeResult(text) {
  try { const d = JSON.parse(text); if (d && typeof d === "object" && "count" in d && "total" in d) return d.count + " of " + d.total + " rows"; } catch {}
  return text.length + " characters";
}

const handlers = {
  start(e) {
    started = e.ts; document.getElementById("title").textContent = e.identity;
    document.getElementById("meta").textContent = e.model; document.title = e.identity + " · Agent run"; setStatus("Running");
  },
  thinking(e) { const c = card("", "Thinking"); c.append(el("div", "text thinking", e.text)); },
  text(e) { const c = card("", "Assistant"); c.append(el("div", "text", e.text)); },
  tool_use(e) {
    const c = card("tool", "Tool call"); c.querySelector(".label").append(el("span", "name", e.name));
    const d = el("details"); d.open = true; d.append(el("summary", "", "Input"), el("pre", "", pretty(e.input))); c.append(d);
    const slot = el("div", "result-slot"); slot.append(el("div", "waiting", "Waiting for result…")); c.append(slot); slots.set(e.id, slot);
  },
  tool_result(e) {
    const slot = slots.get(e.toolUseId) || card("tool", "Tool result");
    slot.replaceChildren();
    const d = el("details"); d.open = false;
    d.append(el("summary", e.isError ? "bad" : "ok", (e.isError ? "Error · " : "Result · ") + summarizeResult(e.content)), el("pre", "", pretty(e.content)));
    slot.append(d);
  },
  result(e) {
    const c = card("final" + (e.ok ? "" : " fail"), e.ok ? "Final answer" : "Run ended without an answer");
    c.append(el("div", "text", e.text || "(no text)"));
    const s = el("div", "stats");
    s.append(el("span", "", e.turns + " turns"), el("span", "", (e.durationMs / 1000).toFixed(1) + " s"));
    if (e.costUsd !== null) s.append(el("span", "", "$" + e.costUsd.toFixed(4)));
    c.append(s); setStatus(e.ok ? "Finished" : "Failed", e.ok ? "done" : "fail");
  },
  error(e) { const c = card("error", "Error"); c.append(el("div", "text", e.message)); setStatus("Failed", "fail"); },
};

const source = new EventSource("/events");
source.onmessage = (m) => { const e = JSON.parse(m.data); (handlers[e.type] || (() => {}))(e); };
source.addEventListener("end", () => { source.close(); if (statusEl.textContent === "Running" || statusEl.textContent === "Connecting…") setStatus("Disconnected", "fail"); });
source.onerror = () => { if (source.readyState === EventSource.CLOSED) return; if (statusEl.textContent === "Connecting…") setStatus("Waiting for the agent…"); };
</script>
</body>
</html>`;
