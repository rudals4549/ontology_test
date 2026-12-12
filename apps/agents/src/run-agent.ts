// Shared entry point for agent scripts:   await runAgent({ identity, prompt, tools, options })
//
// It wraps the Agent SDK's query() and takes care of everything every agent needs:
//   1. a local live page (http://localhost:3455) that streams the run: tool calls, tool results, assistant text, final result
//   2. Langfuse tracing of the run, named after `identity` (OpenTelemetry setup lives in ./tracing.ts and is started on import)
//   3. a system prompt that starts with the ontology schema (in <ontology-schema> tags) followed by COURSE_NOW (the override "today"), built before query() runs
//   4. a locked-down toolbox: only the `tools` the agent passes in, served from an in-process MCP server built here, are usable;
//      everything else is denied without asking
//   5. an `x-caller-identity: <identity>` header on requests to the ontology server (and only those)
// When the agent is done the live page is closed and the process is left free to exit.

// "./tracing.ts" must come first: it starts OpenTelemetry before anything is traced.
import { createSdkMcpServer, query, shutdownTracing, maskSecrets } from "./tracing.ts";
import type { Options, SdkMcpToolDefinition } from "@anthropic-ai/claude-agent-sdk";
import { buildSchemaBlock } from "./helpers/buildSchemaBlock.ts";
import { runTraced } from "./traced-agent.ts";
import { startViewer, type ViewerEvent } from "./viewer.ts";

const MCP_SERVER_NAME = "ontology";
const DEFAULT_MODEL = "claude-haiku-5-5";

// Settings the agent file may NOT choose: they are what keeps the toolbox locked down. Omitting them from the
// accepted options type turns an attempt to loosen them into a compile error.
type LockedOptions = "tools" | "allowedTools" | "disallowedTools" | "permissionMode" | "canUseTool" | "mcpServers" | "strictMcpConfig" | "settingSources" | "systemPrompt";

export interface RunAgentParams {
  /** Who is running: names the Langfuse trace and is sent as `x-caller-identity` to the ontology server, e.g. "batch-investigator". */
  identity: string;
  /** The task or question for the agent. */
  prompt: string;
  /** The tools this agent may use, e.g. [queryObjects, getObject] (defined with `tool` from ./tracing.ts so calls are traced). Nothing else is available to it. */
  tools: SdkMcpToolDefinition<any>[];
  /** Agent SDK options (model, maxTurns, ...). `systemPrompt` is the agent's own instructions; the date and schema blocks go in front of it. */
  options?: Omit<Options, LockedOptions> & { systemPrompt?: string };
}

export interface RunAgentResult {
  result: string;
  traceId: string;
}

// ---- x-caller-identity -----------------------------------------------------------------------------------------

let callerIdentity: string | null = null;
let interceptorInstalled = false;

function ontologyUrl(): string {
  const url = process.env.ONTOLOGY_URL;
  if (!url) throw new Error("ONTOLOGY_URL is not set (the base URL of the ontology server, e.g. http://localhost:3000)");
  return url;
}

/** Same origin and the URL's path starts with the base path (so http://host:3000 does not match http://host:30001). */
function isOntologyRequest(rawUrl: string, base: URL): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  const basePath = base.pathname.replace(/\/+$/, "");
  return url.origin === base.origin && (url.pathname === basePath || url.pathname.startsWith(`${basePath}/`));
}

/**
 * Wraps the global fetch so requests to ONTOLOGY_URL carry `x-caller-identity`. Anthropic and Langfuse calls, and
 * every other URL, pass through untouched. Installed once per process; later calls only update the identity.
 */
export function installCallerIdentityInterceptor(identity: string): void {
  callerIdentity = identity;
  if (interceptorInstalled) return;
  interceptorInstalled = true;

  const base = new URL(ontologyUrl());
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!callerIdentity || !isOntologyRequest(url, base)) return originalFetch(input, init);

    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
    headers.set("x-caller-identity", callerIdentity);
    return originalFetch(input, { ...init, headers });
  };
}

// ---- prompt blocks ---------------------------------------------------------------------------------------------

/** The schema text inside <ontology-schema> tags. A closing tag inside the text itself is defused so metadata cannot end the section early. */
function schemaSection(schema: string): string {
  return `<ontology-schema>\n${schema.replaceAll("</ontology-schema", "<\\/ontology-schema")}\n</ontology-schema>`;
}

function courseNowBlock(): string {
  const courseNow = process.env.COURSE_NOW;
  if (!courseNow) throw new Error("COURSE_NOW is not set; agents need it as their reference date for time-relative questions");
  return [
    "# COURSE_NOW (override date)",
    `COURSE_NOW = ${courseNow}`,
    "COURSE_NOW is an override date, not the real calendar date. Treat it as the current date and time for ALL time-relative reasoning about ontology data",
    '(for example "now", "today", "the last 7 days", "overdue", "how long ago", "days until"). Never use the system clock or your own sense of the date for that.',
  ].join("\n");
}

// ---- events ----------------------------------------------------------------------------------------------------

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((c) => (c && typeof c === "object" && "text" in c ? String(c.text) : "")).join("");
  return JSON.stringify(content);
}

// ---- runAgent --------------------------------------------------------------------------------------------------

export async function runAgent({ identity, prompt, tools, options = {} }: RunAgentParams): Promise<RunAgentResult> {
  const toolNames = tools.map((t) => t.name);
  const duplicate = toolNames.find((name, i) => toolNames.indexOf(name) !== i);
  if (duplicate) throw new Error(`runAgent: tool "${duplicate}" is listed more than once`);
  const allowedTools = toolNames.map((name) => `mcp__${MCP_SERVER_NAME}__${name}`); // exactly the tools passed in, nothing more

  installCallerIdentityInterceptor(identity); // before anything below talks to the ontology server (buildSchemaBlock does)

  const viewer = await startViewer();
  if (viewer) console.error(`[agent] live view: ${viewer.url}`);
  const emit = (event: ViewerEvent) => {
    const safe = maskSecrets({ data: event }) as ViewerEvent; // nothing secret-looking reaches the page
    viewer?.emit(safe);
  };

  try {
    const { systemPrompt: agentInstructions, ...sdkOptions } = options;
    // Order: the ontology schema first, then the COURSE_NOW date block, then the agent's own instructions.
    const systemPrompt = [schemaSection(await buildSchemaBlock()), courseNowBlock(), agentInstructions].filter(Boolean).join("\n\n");
    const server = createSdkMcpServer({ name: MCP_SERVER_NAME, version: "1.0.0", tools });

    const { result, traceId } = await runTraced(
      { name: identity, input: prompt, tags: [identity], metadata: { identity } },
      async () => {
        let final = "";
        for await (const message of query({
          prompt,
          options: {
            model: DEFAULT_MODEL,
            maxTurns: 10,
            ...sdkOptions,
            systemPrompt,
            // Locked down, in layers: no built-in tools at all; Bash and Read named explicitly as well; only the tools passed to
            // runAgent (served by our own in-process server) are pre-approved; "dontAsk" turns everything not pre-approved into an outright denial instead of a prompt.
            // strictMcpConfig + empty settingSources keep other MCP servers and this machine's Claude settings out of the run.
            mcpServers: tools.length > 0 ? { [MCP_SERVER_NAME]: server } : {},
            strictMcpConfig: true,
            settingSources: [],
            tools: [],
            disallowedTools: ["Bash", "Read"],
            allowedTools,
            permissionMode: "dontAsk",
          },
        })) {
          if (message.type === "system" && message.subtype === "init") {
            emit({ type: "start", identity, model: message.model, tools: message.tools });
          } else if (message.type === "assistant") {
            for (const block of message.message.content) {
              if (block.type === "text" && block.text.trim()) emit({ type: "text", text: block.text });
              else if (block.type === "thinking" && block.thinking.trim()) emit({ type: "thinking", text: block.thinking });
              else if (block.type === "tool_use") emit({ type: "tool_use", id: block.id, name: block.name, input: block.input });
            }
          } else if (message.type === "user" && Array.isArray(message.message.content)) {
            for (const block of message.message.content) {
              if (block.type === "tool_result") {
                emit({ type: "tool_result", toolUseId: block.tool_use_id, isError: block.is_error === true, content: textOf(block.content) });
              }
            }
          } else if (message.type === "result") {
            const ok = message.subtype === "success";
            final = ok ? message.result : "";
            emit({
              type: "result",
              ok,
              text: ok ? message.result : `Ended with: ${message.subtype}`,
              turns: message.num_turns,
              durationMs: message.duration_ms,
              costUsd: message.total_cost_usd ?? null,
            });
            if (!ok) throw new Error(`Agent run ended without an answer (${message.subtype})`);
          }
        }
        return final;
      },
    );
    console.error(`[agent] trace id: ${traceId}`);
    return { result, traceId };
  } catch (err) {
    emit({ type: "error", message: err instanceof Error ? err.message : String(err) });
    throw err;
  } finally {
    await shutdownTracing(); // flush spans to Langfuse
    // Optional: keep the page up for a few seconds after the run so it can still be opened (default: close right away).
    await viewer?.close(Number(process.env.AGENT_UI_LINGER_SECONDS ?? 0) * 1000);
  }
}
